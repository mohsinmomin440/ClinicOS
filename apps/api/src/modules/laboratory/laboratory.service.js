import { prisma, nextTenantSequence } from '../../config/prisma.js';
import {
  NotFoundError,
  UnprocessableError,
  ForbiddenError,
  parsePagination,
} from '../../utils/errors.js';
import { evaluateLabFlag, ROLES } from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';
import { queueNotificationAndEvent, dispatchOutboxEvents } from '../../services/realtimeService.js';
import { generateLabReportPdf } from '../../services/pdfService.js';

export async function listLabTests(tenantId, query = {}) {
  return prisma.labTest.findMany({
    where: {
      tenantId,
      ...(query.activeOnly === 'true' ? { isActive: true } : {}),
      ...(query.category ? { category: query.category } : {}),
    },
    orderBy: [{ category: 'asc' }, { name: 'asc' }],
  });
}

export async function createLabTest(tenantId, data) {
  return prisma.labTest.create({ data: { tenantId, ...data } });
}

export async function updateLabTest(tenantId, id, data) {
  const existing = await prisma.labTest.findFirst({ where: { id, tenantId } });
  if (!existing) throw new NotFoundError('Lab test not found');
  return prisma.labTest.update({ where: { id }, data });
}

export async function listLabOrders(tenantId, actorUser, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const isPatientCaller = actorUser.roles.includes(ROLES.PATIENT) && actorUser.roles.length === 1;

  const where = {
    tenantId,
    ...(isPatientCaller ? { patientId: actorUser.patientId } : {}),
    ...(query.patientId && !isPatientCaller ? { patientId: query.patientId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(search
      ? {
          OR: [
            { orderNumber: { contains: search, mode: 'insensitive' } },
            { patient: { firstName: { contains: search, mode: 'insensitive' } } },
            { patient: { uhid: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.labOrder.findMany({
      where,
      skip,
      take: limit,
      orderBy: { orderedAt: 'desc' },
      include: {
        patient: { select: { id: true, uhid: true, firstName: true, lastName: true, gender: true } },
        doctor: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        items: {
          include: {
            labTest: true,
            result: true,
          },
        },
        samples: true,
        report: true,
      },
    }),
    prisma.labOrder.count({ where }),
  ]);

  const sanitized = isPatientCaller
    ? items.map((order) => ({
        ...order,
        items: order.items.map((item) => ({
          ...item,
          result: item.result?.isVerified ? item.result : null,
        })),
        report: order.status === 'VERIFIED' ? order.report : null,
      }))
    : items;

  return {
    items: sanitized,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function createLabOrder(tenantId, actorUser, data) {
  const doctorId = data.doctorId || actorUser.doctorId;
  if (!doctorId) {
    throw new ForbiddenError('Doctor profile required to create a laboratory order');
  }

  let outbox = null;
  const order = await prisma.$transaction(async (tx) => {
    const [patient, doctor, tests] = await Promise.all([
      tx.patient.findFirst({ where: { id: data.patientId, tenantId, deletedAt: null } }),
      tx.doctor.findFirst({ where: { id: doctorId, tenantId }, include: { user: true } }),
      tx.labTest.findMany({ where: { id: { in: data.testIds }, tenantId, isActive: true } }),
    ]);

    if (!patient) throw new NotFoundError('Patient not found');
    if (!doctor) throw new NotFoundError('Doctor not found');
    if (tests.length !== data.testIds.length) {
      throw new NotFoundError('One or more selected lab tests are invalid or inactive');
    }

    const seq = await nextTenantSequence(tx, tenantId, `LAB_${new Date().getFullYear()}`);
    const orderNumber = `LAB-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
    const sampleSeq = await nextTenantSequence(tx, tenantId, `SMP_${new Date().getFullYear()}`);
    const barcode = `SMP-${new Date().getFullYear()}-${String(sampleSeq).padStart(5, '0')}`;

    const created = await tx.labOrder.create({
      data: {
        tenantId,
        orderNumber,
        patientId: patient.id,
        doctorId: doctor.id,
        consultationId: data.consultationId || null,
        admissionId: data.admissionId || null,
        priority: data.priority || 'ROUTINE',
        status: 'ORDERED',
        clinicalNotes: data.clinicalNotes || null,
        items: {
          create: tests.map((t) => ({
            labTestId: t.id,
            testNameSnapshot: t.name,
            priceSnapshot: t.price,
            status: 'ORDERED',
          })),
        },
        samples: {
          create: [
            {
              tenantId,
              barcode,
              sampleType: [...new Set(tests.map((t) => t.sampleType))].join(', '),
              status: 'PENDING',
            },
          ],
        },
      },
      include: {
        patient: { select: { id: true, uhid: true, firstName: true, lastName: true } },
        items: { include: { labTest: true } },
        samples: true,
      },
    });

    // Automatically add lab charges to a pending invoice
    const subtotal = tests.reduce((acc, t) => acc + Number(t.price), 0);
    if (subtotal > 0) {
      const invSeq = await nextTenantSequence(tx, tenantId, `INV_${new Date().getFullYear()}`);
      const inv = await tx.invoice.create({
        data: {
          tenantId,
          invoiceNumber: `INV-${new Date().getFullYear()}-${String(invSeq).padStart(5, '0')}`,
          patientId: patient.id,
          admissionId: data.admissionId || null,
          issuedById: actorUser.id,
          subtotal,
          discountAmount: 0,
          taxAmount: 0,
          totalAmount: subtotal,
          paidAmount: 0,
          balanceDue: subtotal,
          paymentStatus: 'PENDING',
          items: {
            create: tests.map((t) => ({
              category: 'LABORATORY',
              description: `${t.name} (${orderNumber})`,
              quantity: 1,
              unitPrice: t.price,
              discountAmount: 0,
              taxRate: 0,
              taxAmount: 0,
              totalAmount: t.price,
              referenceType: 'LabOrder',
              referenceId: created.id,
            })),
          },
        },
      });
      await tx.labOrder.update({ where: { id: created.id }, data: { invoiceId: inv.id } });
    }

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      targetRoles: [ROLES.LAB_TECHNICIAN],
      title: 'New Laboratory Order',
      message: `${orderNumber} (${data.priority || 'ROUTINE'}) for ${patient.firstName} ${patient.lastName} — ${tests.map((t) => t.code).join(', ')}.`,
      type: data.priority === 'STAT' ? 'ALERT' : 'INFO',
      category: 'LABORATORY',
      entityType: 'LabOrder',
      entityId: created.id,
      eventName: 'lab:order_created',
      payload: { orderId: created.id, orderNumber, priority: created.priority },
    });
    outbox = evt.outbox;

    return created;
  });

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUser.id,
    action: 'LAB_ORDER_CREATED',
    module: 'LABORATORY',
    resourceType: 'LabOrder',
    resourceId: order.id,
    metadata: { orderNumber: order.orderNumber },
  });

  return order;
}

export async function collectSample(tenantId, actorUserId, orderId, notes) {
  let outbox = null;
  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.labOrder.findFirst({
      where: { id: orderId, tenantId },
      include: { samples: true, patient: true },
    });
    if (!order) throw new NotFoundError('Lab order not found');
    if (order.status === 'CANCELLED' || order.status === 'VERIFIED') {
      throw new UnprocessableError(`Cannot collect sample for order in status ${order.status}`);
    }

    await tx.labSample.updateMany({
      where: { orderId, tenantId },
      data: {
        status: 'COLLECTED',
        collectedById: actorUserId,
        collectedAt: new Date(),
        ...(notes ? { notes } : {}),
      },
    });

    await tx.labOrderItem.updateMany({
      where: { orderId },
      data: { status: 'PROCESSING', assignedTechId: actorUserId },
    });

    const updated = await tx.labOrder.update({
      where: { id: orderId },
      data: { status: 'COLLECTED' },
      include: { samples: true, items: true },
    });

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      targetRoles: [ROLES.LAB_TECHNICIAN],
      title: 'Sample Collected',
      message: `Sample collected for ${order.orderNumber} (${order.patient.firstName} ${order.patient.lastName}).`,
      category: 'LABORATORY',
      entityType: 'LabOrder',
      entityId: orderId,
      eventName: 'lab:sample_collected',
      payload: { orderId, orderNumber: order.orderNumber },
    });
    outbox = evt.outbox;
    return updated;
  });

  await dispatchOutboxEvents(outbox);
  return result;
}

export async function enterLabResults(tenantId, actorUserId, orderId, resultsInput) {
  let outbox = null;
  const updatedOrder = await prisma.$transaction(async (tx) => {
    const order = await tx.labOrder.findFirst({
      where: { id: orderId, tenantId },
      include: {
        items: { include: { labTest: true, result: true } },
        doctor: { include: { user: true } },
        patient: true,
      },
    });
    if (!order) throw new NotFoundError('Lab order not found');
    if (order.status === 'VERIFIED' || order.status === 'CANCELLED') {
      throw new UnprocessableError(`Cannot enter results directly for order in status ${order.status}`);
    }

    for (const entry of resultsInput) {
      const orderItem = order.items.find((i) => i.id === entry.orderItemId);
      if (!orderItem) throw new NotFoundError(`Order item ${entry.orderItemId} not found in order`);

      const t = orderItem.labTest;
      const numericVal = entry.numericValue !== undefined && entry.numericValue !== null && entry.numericValue !== ''
        ? Number(entry.numericValue)
        : Number.isFinite(Number(entry.valueText))
          ? Number(entry.valueText)
          : null;

      const abnormalFlag = evaluateLabFlag(
        numericVal,
        t.refRangeMin,
        t.refRangeMax,
        t.criticalLow,
        t.criticalHigh
      );

      await tx.labResult.upsert({
        where: { orderItemId: orderItem.id },
        update: {
          enteredById: actorUserId,
          valueText: String(entry.valueText),
          numericValue: numericVal,
          unit: entry.unit || t.unit || null,
          referenceRange: t.refRangeText || (t.refRangeMin != null ? `${t.refRangeMin} - ${t.refRangeMax}` : null),
          abnormalFlag,
          technicianNotes: entry.technicianNotes || null,
          isVerified: false,
          verifiedById: null,
          verifiedAt: null,
        },
        create: {
          tenantId,
          orderItemId: orderItem.id,
          enteredById: actorUserId,
          valueText: String(entry.valueText),
          numericValue: numericVal,
          unit: entry.unit || t.unit || null,
          referenceRange: t.refRangeText || (t.refRangeMin != null ? `${t.refRangeMin} - ${t.refRangeMax}` : null),
          abnormalFlag,
          technicianNotes: entry.technicianNotes || null,
          isVerified: false,
        },
      });

      await tx.labOrderItem.update({
        where: { id: orderItem.id },
        data: { status: 'UNDER_REVIEW' },
      });
    }

    const updated = await tx.labOrder.update({
      where: { id: orderId },
      data: { status: 'UNDER_REVIEW' },
      include: { items: { include: { result: true } } },
    });

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      userIds: [order.doctor.userId],
      title: 'Lab Results Awaiting Verification',
      message: `${order.orderNumber} for ${order.patient.firstName} ${order.patient.lastName} is ready for reviewer verification.`,
      category: 'LABORATORY',
      entityType: 'LabOrder',
      entityId: orderId,
      eventName: 'lab:results_entered',
      payload: { orderId, orderNumber: order.orderNumber },
    });
    outbox = evt.outbox;

    return updated;
  });

  await dispatchOutboxEvents(outbox);
  return updatedOrder;
}

export async function verifyLabOrder(tenantId, actorUserId, orderId, summaryNotes) {
  let outbox = null;
  const verified = await prisma.$transaction(async (tx) => {
    const order = await tx.labOrder.findFirst({
      where: { id: orderId, tenantId },
      include: {
        items: { include: { result: true } },
        doctor: { include: { user: true } },
        patient: true,
      },
    });
    if (!order) throw new NotFoundError('Lab order not found');
    if (order.status === 'CANCELLED') throw new UnprocessableError('Cancelled order cannot be verified');
    if (order.items.some((i) => !i.result)) {
      throw new UnprocessableError('All ordered tests must have entered results before verification', 'MISSING_LAB_RESULTS');
    }

    const now = new Date();
    for (const item of order.items) {
      await tx.labResult.update({
        where: { id: item.result.id },
        data: { isVerified: true, verifiedById: actorUserId, verifiedAt: now },
      });
      await tx.labOrderItem.update({
        where: { id: item.id },
        data: { status: 'VERIFIED' },
      });
    }

    const seq = await nextTenantSequence(tx, tenantId, `RPT_${now.getFullYear()}`);
    const reportNumber = `RPT-${now.getFullYear()}-${String(seq).padStart(5, '0')}`;

    const report = await tx.labReport.upsert({
      where: { orderId },
      update: { verifiedById: actorUserId, verifiedAt: now, summaryNotes: summaryNotes || null, isPublished: true },
      create: {
        tenantId,
        orderId,
        reportNumber,
        verifiedById: actorUserId,
        verifiedAt: now,
        summaryNotes: summaryNotes || null,
        isPublished: true,
      },
    });

    const updatedOrder = await tx.labOrder.update({
      where: { id: orderId },
      data: { status: 'VERIFIED' },
      include: { items: { include: { result: true } }, report: true },
    });

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      userIds: [order.doctor.userId, order.patient.userId],
      title: 'Verified Lab Report Available',
      message: `${report.reportNumber} (${order.orderNumber}) for ${order.patient.firstName} ${order.patient.lastName} has been verified.`,
      type: 'SUCCESS',
      category: 'LABORATORY',
      entityType: 'LabReport',
      entityId: report.id,
      eventName: 'lab:report_verified',
      payload: { orderId, reportId: report.id, reportNumber: report.reportNumber, patientId: order.patientId },
    });
    outbox = evt.outbox;

    return updatedOrder;
  });

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'LAB_REPORT_VERIFIED',
    module: 'LABORATORY',
    resourceType: 'LabOrder',
    resourceId: orderId,
  });

  return verified;
}

export async function amendLabResult(tenantId, actorUserId, resultId, { reason, valueText, numericValue }) {
  const existing = await prisma.labResult.findFirst({
    where: { id: resultId, tenantId },
    include: { orderItem: { include: { labTest: true } } },
  });
  if (!existing) throw new NotFoundError('Lab result not found');

  const t = existing.orderItem.labTest;
  const num = numericValue !== undefined ? Number(numericValue) : Number(valueText);
  const abnormalFlag = evaluateLabFlag(
    Number.isFinite(num) ? num : null,
    t.refRangeMin,
    t.refRangeMax,
    t.criticalLow,
    t.criticalHigh
  );

  const updated = await prisma.$transaction(async (tx) => {
    await tx.labResultAmendment.create({
      data: {
        tenantId,
        labResultId: resultId,
        amendedById: actorUserId,
        reason,
        previousValue: existing.valueText,
        newValue: String(valueText),
      },
    });
    return tx.labResult.update({
      where: { id: resultId },
      data: {
        valueText: String(valueText),
        numericValue: Number.isFinite(num) ? num : null,
        abnormalFlag,
        verifiedById: actorUserId,
        verifiedAt: new Date(),
      },
    });
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'LAB_RESULT_AMENDED',
    module: 'LABORATORY',
    resourceType: 'LabResult',
    resourceId: resultId,
    metadata: { reason },
  });

  return updated;
}

export async function renderVerifiedLabReportPdf(tenantId, actorUser, orderId) {
  const order = await prisma.labOrder.findFirst({
    where: { id: orderId, tenantId },
    include: {
      patient: true,
      doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
      items: { include: { result: true } },
      report: true,
    },
  });
  if (!order) throw new NotFoundError('Lab order not found');
  if (actorUser.roles.includes(ROLES.PATIENT) && actorUser.roles.length === 1 && actorUser.patientId !== order.patientId) {
    throw new ForbiddenError('Cannot download another patient’s laboratory report');
  }
  if (order.status !== 'VERIFIED' || !order.report) {
    throw new UnprocessableError(
      'Unverified laboratory results cannot be exported as a final report',
      'REPORT_NOT_VERIFIED'
    );
  }
  const hospital = await prisma.tenant.findUnique({ where: { id: tenantId } });
  const pdfBuffer = await generateLabReportPdf({ hospital, order });
  return { order, pdfBuffer };
}

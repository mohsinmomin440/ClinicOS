import { prisma, nextTenantSequence } from '../../config/prisma.js';
import {
  NotFoundError,
  ConflictError,
  UnprocessableError,
  parsePagination,
} from '../../utils/errors.js';
import { ROLES, calculateInvoiceTotals } from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';
import { queueNotificationAndEvent, dispatchOutboxEvents } from '../../services/realtimeService.js';
import { generateDischargeSummaryPdf } from '../../services/pdfService.js';

export async function listWardsAndBeds(tenantId) {
  return prisma.ward.findMany({
    where: { tenantId, isActive: true },
    include: {
      department: { select: { id: true, name: true } },
      rooms: {
        where: { isActive: true },
        orderBy: { roomNumber: 'asc' },
        include: {
          beds: {
            orderBy: { bedNumber: 'asc' },
            include: {
              currentAdmissions: {
                where: { status: { not: 'DISCHARGED' } },
                include: {
                  patient: { select: { id: true, uhid: true, firstName: true, lastName: true } },
                  attendingDoctor: { include: { user: { select: { firstName: true, lastName: true } } } },
                },
              },
            },
          },
        },
      },
    },
    orderBy: { name: 'asc' },
  });
}

export async function createWard(tenantId, data) {
  return prisma.ward.create({ data: { tenantId, ...data } });
}

export async function createRoom(tenantId, data) {
  const ward = await prisma.ward.findFirst({ where: { id: data.wardId, tenantId } });
  if (!ward) throw new NotFoundError('Ward not found');
  return prisma.room.create({
    data: {
      tenantId,
      wardId: data.wardId,
      roomNumber: data.roomNumber,
      roomType: data.roomType,
      dailyRate: data.dailyRate ?? ward.dailyRate,
    },
  });
}

export async function createBed(tenantId, data) {
  const room = await prisma.room.findFirst({ where: { id: data.roomId, tenantId } });
  if (!room) throw new NotFoundError('Room not found');
  return prisma.bed.create({
    data: {
      tenantId,
      roomId: data.roomId,
      bedNumber: data.bedNumber,
      dailyRate: data.dailyRate ?? room.dailyRate,
      status: 'AVAILABLE',
      notes: data.notes || null,
    },
  });
}

export async function listAdmissions(tenantId, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const where = {
    tenantId,
    ...(query.status ? { status: query.status } : {}),
    ...(query.patientId ? { patientId: query.patientId } : {}),
    ...(search
      ? {
          OR: [
            { admissionNumber: { contains: search, mode: 'insensitive' } },
            { patient: { firstName: { contains: search, mode: 'insensitive' } } },
            { patient: { uhid: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.admission.findMany({
      where,
      skip,
      take: limit,
      orderBy: { admittedAt: 'desc' },
      include: {
        patient: { select: { id: true, uhid: true, firstName: true, lastName: true, phone: true, bloodGroup: true } },
        attendingDoctor: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        department: { select: { id: true, name: true } },
        currentBed: { include: { room: { include: { ward: true } } } },
      },
    }),
    prisma.admission.count({ where }),
  ]);

  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getAdmissionDetails(tenantId, id) {
  const admission = await prisma.admission.findFirst({
    where: { id, tenantId },
    include: {
      patient: {
        include: {
          prescriptions: {
            where: { status: { in: ['SIGNED', 'PARTIALLY_DISPENSED', 'DISPENSED'] } },
            include: { items: true },
          },
        },
      },
      attendingDoctor: { include: { user: { select: { id: true, firstName: true, lastName: true } }, department: true } },
      department: true,
      currentBed: { include: { room: { include: { ward: true } } } },
      bedAllocations: {
        include: { bed: { include: { room: { include: { ward: true } } } } },
        orderBy: { allocatedAt: 'desc' },
      },
      progressNotes: { orderBy: { recordedAt: 'desc' } },
      nursingNotes: { orderBy: { recordedAt: 'desc' } },
      vitals: { orderBy: { recordedAt: 'desc' }, take: 20 },
      marRecords: {
        include: { prescriptionItem: true },
        orderBy: { administeredAt: 'desc' },
      },
      invoices: { include: { items: true, payments: true } },
    },
  });
  if (!admission) throw new NotFoundError('Admission record not found');
  return admission;
}

export async function admitPatient(tenantId, actorUserId, data) {
  let outbox = null;

  const admission = await prisma.$transaction(
    async (tx) => {
      const [patient, doctor, bed] = await Promise.all([
        tx.patient.findFirst({ where: { id: data.patientId, tenantId, deletedAt: null } }),
        tx.doctor.findFirst({ where: { id: data.attendingDoctorId, tenantId }, include: { user: true } }),
        tx.bed.findFirst({ where: { id: data.bedId, tenantId }, include: { room: { include: { ward: true } } } }),
      ]);

      if (!patient) throw new NotFoundError('Patient not found');
      if (!doctor) throw new NotFoundError('Attending doctor not found');
      if (!bed) throw new NotFoundError('Bed not found');

      const existingActiveAdm = await tx.admission.findFirst({
        where: { tenantId, patientId: patient.id, status: { not: 'DISCHARGED' } },
      });
      if (existingActiveAdm) {
        throw new ConflictError(
          `Patient already has an active admission (${existingActiveAdm.admissionNumber})`,
          'PATIENT_ALREADY_ADMITTED'
        );
      }

      // Atomic bed lock: succeeds only if Bed is currently AVAILABLE
      const claimed = await tx.bed.updateMany({
        where: { id: bed.id, tenantId, status: 'AVAILABLE' },
        data: { status: 'OCCUPIED' },
      });
      if (claimed.count === 0) {
        throw new ConflictError(`Bed ${bed.bedNumber} is not available for allocation`, 'BED_NOT_AVAILABLE');
      }

      const year = new Date().getFullYear();
      const seq = await nextTenantSequence(tx, tenantId, `ADM_${year}`);
      const admissionNumber = `ADM-${year}-${String(seq).padStart(5, '0')}`;

      const created = await tx.admission.create({
        data: {
          tenantId,
          admissionNumber,
          patientId: patient.id,
          attendingDoctorId: doctor.id,
          departmentId: data.departmentId || doctor.departmentId,
          currentBedId: bed.id,
          admissionType: data.admissionType || 'ELECTIVE',
          admissionDiagnosis: data.admissionDiagnosis,
          status: 'ADMITTED',
        },
        include: {
          patient: { select: { id: true, uhid: true, firstName: true, lastName: true, userId: true } },
          attendingDoctor: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
          currentBed: { include: { room: { include: { ward: true } } } },
        },
      });

      await tx.bedAllocation.create({
        data: {
          tenantId,
          admissionId: created.id,
          bedId: bed.id,
          allocatedById: actorUserId,
        },
      });

      const evt = await queueNotificationAndEvent(tx, {
        tenantId,
        userIds: [doctor.userId],
        targetRoles: [ROLES.NURSE, ROLES.BILLING_STAFF],
        title: 'Patient Admitted to IPD',
        message: `${patient.firstName} ${patient.lastName} admitted (${admissionNumber}) to Bed ${bed.bedNumber} (${bed.room.ward.name}).`,
        category: 'IPD',
        entityType: 'Admission',
        entityId: created.id,
        eventName: 'bed:status_changed',
        payload: { admissionId: created.id, bedId: bed.id, status: 'OCCUPIED' },
      });
      outbox = evt.outbox;

      return created;
    },
    { isolationLevel: 'Serializable' }
  );

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'IPD_PATIENT_ADMITTED',
    module: 'IPD',
    resourceType: 'Admission',
    resourceId: admission.id,
    metadata: { admissionNumber: admission.admissionNumber, bedId: data.bedId },
  });

  return admission;
}

export async function transferBed(tenantId, actorUserId, admissionId, { targetBedId, reason }) {
  let outbox = null;
  const updated = await prisma.$transaction(
    async (tx) => {
      const admission = await tx.admission.findFirst({ where: { id: admissionId, tenantId } });
      if (!admission) throw new NotFoundError('Admission not found');
      if (admission.status === 'DISCHARGED') {
        throw new UnprocessableError('Cannot transfer bed for a discharged admission');
      }

      const claimed = await tx.bed.updateMany({
        where: { id: targetBedId, tenantId, status: 'AVAILABLE' },
        data: { status: 'OCCUPIED' },
      });
      if (claimed.count === 0) {
        throw new ConflictError('Target bed is not available', 'BED_NOT_AVAILABLE');
      }

      if (admission.currentBedId) {
        await tx.bedAllocation.updateMany({
          where: { admissionId, bedId: admission.currentBedId, releasedAt: null },
          data: { releasedAt: new Date(), releaseReason: reason || 'Bed transfer' },
        });
        await tx.bed.update({
          where: { id: admission.currentBedId },
          data: { status: 'CLEANING' },
        });
      }

      await tx.bedAllocation.create({
        data: {
          tenantId,
          admissionId,
          bedId: targetBedId,
          allocatedById: actorUserId,
        },
      });

      const res = await tx.admission.update({
        where: { id: admissionId },
        data: { currentBedId: targetBedId },
        include: { currentBed: { include: { room: { include: { ward: true } } } } },
      });

      const evt = await queueNotificationAndEvent(tx, {
        tenantId,
        targetRoles: [ROLES.NURSE, ROLES.RECEPTIONIST],
        title: 'IPD Bed Transfer Completed',
        message: `${admission.admissionNumber} transferred to bed ${res.currentBed.bedNumber}. Previous bed marked CLEANING.`,
        category: 'IPD',
        entityType: 'Admission',
        entityId: admissionId,
        eventName: 'bed:status_changed',
        payload: { admissionId, newBedId: targetBedId, oldBedId: admission.currentBedId },
      });
      outbox = evt.outbox;
      return res;
    },
    { isolationLevel: 'Serializable' }
  );

  await dispatchOutboxEvents(outbox);
  return updated;
}

export async function addProgressNote(tenantId, actorUserId, admissionId, note) {
  const adm = await prisma.admission.findFirst({ where: { id: admissionId, tenantId } });
  if (!adm) throw new NotFoundError('Admission not found');
  return prisma.progressNote.create({
    data: { tenantId, admissionId, authorId: actorUserId, note },
  });
}

export async function dischargePatient(tenantId, actorUserId, admissionId, { dischargeNotes, additionalCharges = [] }) {
  let outbox = null;
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const admission = await tx.admission.findFirst({
      where: { id: admissionId, tenantId },
      include: {
        patient: true,
        currentBed: { include: { room: { include: { ward: true } } } },
      },
    });
    if (!admission) throw new NotFoundError('Admission not found');
    if (admission.status === 'DISCHARGED') {
      throw new UnprocessableError('Patient is already discharged');
    }

    const stayDays = Math.max(1, Math.ceil((now.getTime() - new Date(admission.admittedAt).getTime()) / 86400000));
    const roomRate = Number(admission.currentBed?.dailyRate || 2000);

    const billItems = [
      {
        category: 'ROOM_CHARGES',
        description: `IPD Bed Stay (${admission.currentBed?.bedNumber || 'Ward'}) × ${stayDays} day(s)`,
        quantity: stayDays,
        unitPrice: roomRate,
        discountPercent: 0,
        taxRate: 0,
      },
      ...additionalCharges,
    ];

    const totals = calculateInvoiceTotals(billItems);
    const invSeq = await nextTenantSequence(tx, tenantId, `INV_${now.getFullYear()}`);
    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber: `INV-${now.getFullYear()}-${String(invSeq).padStart(5, '0')}`,
        patientId: admission.patientId,
        admissionId: admission.id,
        issuedById: actorUserId,
        subtotal: totals.subtotal,
        discountAmount: totals.discountAmount,
        taxAmount: totals.taxAmount,
        totalAmount: totals.totalAmount,
        paidAmount: 0,
        balanceDue: totals.totalAmount,
        paymentStatus: 'PENDING',
        notes: `IPD Discharge Billing (${admission.admissionNumber})`,
        items: {
          create: totals.items.map((i) => ({
            category: i.category || 'OTHER_SERVICES',
            description: i.description,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            discountAmount: i.discountAmount,
            taxRate: i.taxRate || 0,
            taxAmount: i.taxAmount,
            totalAmount: i.totalAmount,
            referenceType: 'Admission',
            referenceId: admission.id,
          })),
        },
      },
    });

    if (admission.currentBedId) {
      await tx.bedAllocation.updateMany({
        where: { admissionId, bedId: admission.currentBedId, releasedAt: null },
        data: { releasedAt: now, releaseReason: 'Patient Discharged' },
      });
      await tx.bed.update({
        where: { id: admission.currentBedId },
        data: { status: 'CLEANING' },
      });
    }

    const updatedAdm = await tx.admission.update({
      where: { id: admissionId },
      data: {
        status: 'DISCHARGED',
        dischargedAt: now,
        dischargedById: actorUserId,
        dischargeNotes: dischargeNotes || 'Stable at discharge.',
        dischargeSummaryJson: { stayDays, finalInvoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber },
      },
    });

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      userIds: [admission.patient.userId],
      targetRoles: [ROLES.NURSE, ROLES.BILLING_STAFF, ROLES.RECEPTIONIST],
      title: 'IPD Discharge Completed',
      message: `${admission.patient.firstName} ${admission.patient.lastName} discharged (${admission.admissionNumber}). Bed ${admission.currentBed?.bedNumber || ''} requires CLEANING before reuse.`,
      category: 'IPD',
      entityType: 'Admission',
      entityId: admissionId,
      eventName: 'bed:status_changed',
      payload: {
        admissionId,
        bedId: admission.currentBedId,
        status: 'CLEANING',
        invoiceId: invoice.id,
      },
    });
    outbox = evt.outbox;

    return { admission: updatedAdm, invoice };
  });

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'IPD_PATIENT_DISCHARGED',
    module: 'IPD',
    resourceType: 'Admission',
    resourceId: admissionId,
  });

  return result;
}

export async function completeBedCleaning(tenantId, actorUserId, bedId) {
  let outbox = null;
  const bed = await prisma.$transaction(async (tx) => {
    const existing = await tx.bed.findFirst({ where: { id: bedId, tenantId } });
    if (!existing) throw new NotFoundError('Bed not found');
    if (existing.status !== 'CLEANING' && existing.status !== 'MAINTENANCE') {
      throw new UnprocessableError(`Bed is currently ${existing.status}, not awaiting cleaning completion`);
    }

    const updated = await tx.bed.update({
      where: { id: bedId },
      data: { status: 'AVAILABLE' },
    });

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      targetRoles: [ROLES.RECEPTIONIST, ROLES.NURSE],
      title: 'Bed Ready for Allocation',
      message: `Bed ${updated.bedNumber} cleaning completed and marked AVAILABLE.`,
      category: 'IPD',
      entityType: 'Bed',
      entityId: bedId,
      eventName: 'bed:status_changed',
      payload: { bedId, status: 'AVAILABLE' },
    });
    outbox = evt.outbox;
    return updated;
  });

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'BED_CLEANING_COMPLETED',
    module: 'IPD',
    resourceType: 'Bed',
    resourceId: bedId,
  });

  return bed;
}

export async function renderDischargePdf(tenantId, admissionId) {
  const admission = await prisma.admission.findFirst({
    where: { id: admissionId, tenantId },
    include: {
      patient: true,
      attendingDoctor: { include: { user: { select: { firstName: true, lastName: true } } } },
    },
  });
  if (!admission) throw new NotFoundError('Admission not found');
  const hospital = await prisma.tenant.findUnique({ where: { id: tenantId } });
  const pdfBuffer = await generateDischargeSummaryPdf({ hospital, admission });
  return { admission, pdfBuffer };
}

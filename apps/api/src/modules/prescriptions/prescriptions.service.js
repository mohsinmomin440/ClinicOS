import { prisma, nextTenantSequence } from '../../config/prisma.js';
import {
  NotFoundError,
  ForbiddenError,
  UnprocessableError,
  parsePagination,
} from '../../utils/errors.js';
import { ROLES } from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';
import { queueNotificationAndEvent, dispatchOutboxEvents } from '../../services/realtimeService.js';
import { generatePrescriptionPdf } from '../../services/pdfService.js';

export async function listPrescriptions(tenantId, actorUser, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const isPatientCaller = actorUser.roles.includes(ROLES.PATIENT) && actorUser.roles.length === 1;

  const where = {
    tenantId,
    ...(isPatientCaller ? { patientId: actorUser.patientId } : {}),
    ...(query.patientId && !isPatientCaller ? { patientId: query.patientId } : {}),
    ...(query.doctorId ? { doctorId: query.doctorId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(search
      ? {
          OR: [
            { rxNumber: { contains: search, mode: 'insensitive' } },
            { patient: { firstName: { contains: search, mode: 'insensitive' } } },
            { patient: { uhid: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.prescription.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        patient: { select: { id: true, uhid: true, firstName: true, lastName: true, phone: true } },
        doctor: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        items: { include: { medicine: { select: { id: true, genericName: true, brandName: true, strength: true } } } },
        amendments: { orderBy: { amendedAt: 'desc' } },
      },
    }),
    prisma.prescription.count({ where }),
  ]);

  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getPrescriptionById(tenantId, actorUser, id) {
  const rx = await prisma.prescription.findFirst({
    where: { id, tenantId },
    include: {
      patient: true,
      doctor: { include: { user: { select: { id: true, firstName: true, lastName: true } }, department: true } },
      items: { include: { medicine: true } },
      amendments: { orderBy: { amendedAt: 'desc' } },
      dispensings: true,
    },
  });
  if (!rx) throw new NotFoundError('Prescription not found');
  if (actorUser.roles.includes(ROLES.PATIENT) && actorUser.roles.length === 1 && actorUser.patientId !== rx.patientId) {
    throw new ForbiddenError('Cannot access another patient’s prescription');
  }
  return rx;
}

export async function createPrescription(tenantId, actorUser, data) {
  const doctorId = data.doctorId || actorUser.doctorId;
  if (!doctorId) {
    throw new ForbiddenError('Only a registered doctor profile can issue a prescription');
  }

  let outbox = null;
  const rx = await prisma.$transaction(async (tx) => {
    const [patient, doctor] = await Promise.all([
      tx.patient.findFirst({ where: { id: data.patientId, tenantId, deletedAt: null } }),
      tx.doctor.findFirst({
        where: { id: doctorId, tenantId },
        include: { user: true },
      }),
    ]);
    if (!patient) throw new NotFoundError('Patient not found');
    if (!doctor) throw new NotFoundError('Doctor not found');

    const seq = await nextTenantSequence(tx, tenantId, `RX_${new Date().getFullYear()}`);
    const rxNumber = `RX-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
    const shouldSign = Boolean(data.signImmediately);

    const created = await tx.prescription.create({
      data: {
        tenantId,
        rxNumber,
        patientId: patient.id,
        doctorId: doctor.id,
        consultationId: data.consultationId || null,
        appointmentId: data.appointmentId || null,
        admissionId: data.admissionId || null,
        status: shouldSign ? 'SIGNED' : 'DRAFT',
        signedAt: shouldSign ? new Date() : null,
        signedById: shouldSign ? actorUser.id : null,
        notes: data.notes || null,
        items: {
          create: data.items.map((item) => ({
            medicineId: item.medicineId || null,
            medicineName: item.medicineName,
            dosage: item.dosage,
            frequency: item.frequency,
            durationDays: item.durationDays,
            route: item.route || 'ORAL',
            instructions: item.instructions || null,
            quantityPrescribed: item.quantityPrescribed,
            refillsAllowed: item.refillsAllowed ?? 0,
          })),
        },
      },
      include: {
        patient: { select: { id: true, uhid: true, firstName: true, lastName: true, userId: true } },
        doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
        items: true,
      },
    });

    if (shouldSign) {
      const evt = await queueNotificationAndEvent(tx, {
        tenantId,
        userIds: [patient.userId],
        targetRoles: [ROLES.PHARMACIST],
        title: 'New Signed Prescription Ready',
        message: `${rxNumber} for ${patient.firstName} ${patient.lastName} signed by Dr. ${doctor.user.firstName} ${doctor.user.lastName}.`,
        type: 'INFO',
        category: 'PHARMACY',
        entityType: 'Prescription',
        entityId: created.id,
        eventName: 'prescription:signed',
        payload: { prescriptionId: created.id, rxNumber, patientId: patient.id },
      });
      outbox = evt.outbox;
    }

    return created;
  });

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUser.id,
    action: rx.status === 'SIGNED' ? 'PRESCRIPTION_CREATED_AND_SIGNED' : 'PRESCRIPTION_DRAFT_CREATED',
    module: 'PRESCRIPTIONS',
    resourceType: 'Prescription',
    resourceId: rx.id,
    metadata: { rxNumber: rx.rxNumber },
  });

  return rx;
}

export async function signPrescription(tenantId, actorUser, id) {
  let outbox = null;
  const rx = await prisma.$transaction(async (tx) => {
    const existing = await tx.prescription.findFirst({
      where: { id, tenantId },
      include: { patient: true, doctor: { include: { user: true } } },
    });
    if (!existing) throw new NotFoundError('Prescription not found');
    if (existing.status !== 'DRAFT') {
      throw new UnprocessableError(`Prescription is already in status ${existing.status}`);
    }
    if (actorUser.doctorId && actorUser.doctorId !== existing.doctorId && !actorUser.roles.includes(ROLES.SUPER_ADMIN)) {
      throw new ForbiddenError('Only the prescribing doctor can sign this prescription');
    }

    const signed = await tx.prescription.update({
      where: { id },
      data: { status: 'SIGNED', signedAt: new Date(), signedById: actorUser.id },
      include: { items: true },
    });

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      userIds: [existing.patient.userId],
      targetRoles: [ROLES.PHARMACIST],
      title: 'Prescription Signed',
      message: `${existing.rxNumber} signed and dispatched to pharmacy queue.`,
      category: 'PHARMACY',
      entityType: 'Prescription',
      entityId: id,
      eventName: 'prescription:signed',
      payload: { prescriptionId: id, rxNumber: existing.rxNumber },
    });
    outbox = evt.outbox;
    return signed;
  });

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUser.id,
    action: 'PRESCRIPTION_SIGNED',
    module: 'PRESCRIPTIONS',
    resourceType: 'Prescription',
    resourceId: id,
  });

  return rx;
}

export async function amendPrescription(tenantId, actorUser, id, { reason, notes, items }) {
  const existing = await prisma.prescription.findFirst({
    where: { id, tenantId },
    include: { items: true },
  });
  if (!existing) throw new NotFoundError('Prescription not found');
  if (existing.status === 'DRAFT') {
    throw new UnprocessableError('Draft prescriptions should be edited directly before signing');
  }
  if (['DISPENSED', 'CANCELLED'].includes(existing.status)) {
    throw new UnprocessableError(`Cannot amend a prescription in status ${existing.status}`);
  }
  if (actorUser.doctorId && actorUser.doctorId !== existing.doctorId && !actorUser.roles.includes(ROLES.SUPER_ADMIN)) {
    throw new ForbiddenError('Only the prescribing doctor can amend a signed prescription');
  }

  const prevSnapshot = { notes: existing.notes, items: existing.items };

  const updated = await prisma.$transaction(async (tx) => {
    await tx.prescriptionAmendment.create({
      data: {
        tenantId,
        prescriptionId: id,
        amendedById: actorUser.id,
        reason,
        previousSnapshotJson: prevSnapshot,
        newSnapshotJson: { notes, items },
      },
    });

    if (Array.isArray(items) && items.length > 0) {
      await tx.prescriptionItem.deleteMany({ where: { prescriptionId: id, quantityDispensed: 0 } });
      for (const item of items) {
        await tx.prescriptionItem.create({
          data: {
            prescriptionId: id,
            medicineId: item.medicineId || null,
            medicineName: item.medicineName,
            dosage: item.dosage,
            frequency: item.frequency,
            durationDays: item.durationDays,
            route: item.route || 'ORAL',
            instructions: item.instructions || null,
            quantityPrescribed: item.quantityPrescribed,
            refillsAllowed: item.refillsAllowed ?? 0,
          },
        });
      }
    }

    return tx.prescription.update({
      where: { id },
      data: { ...(notes !== undefined ? { notes } : {}) },
      include: { items: true, amendments: true },
    });
  });

  await recordAuditLog({
    tenantId,
    userId: actorUser.id,
    action: 'PRESCRIPTION_AMENDED',
    module: 'PRESCRIPTIONS',
    resourceType: 'Prescription',
    resourceId: id,
    metadata: { reason },
  });

  return updated;
}

export async function renderPrescriptionPdf(tenantId, actorUser, id) {
  const rx = await getPrescriptionById(tenantId, actorUser, id);
  const hospital = await prisma.tenant.findUnique({ where: { id: tenantId } });
  const pdfBuffer = await generatePrescriptionPdf({ hospital, prescription: rx });
  return { rx, pdfBuffer };
}

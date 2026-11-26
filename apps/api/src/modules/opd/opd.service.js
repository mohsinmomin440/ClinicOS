import { prisma, nextTenantSequence } from '../../config/prisma.js';
import { NotFoundError, UnprocessableError, ForbiddenError } from '../../utils/errors.js';
import { calculateBMI, ROLES } from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';
import { queueNotificationAndEvent, dispatchOutboxEvents } from '../../services/realtimeService.js';

export async function listOpdVisits(tenantId, query) {
  return prisma.patientVisit.findMany({
    where: {
      tenantId,
      ...(query.doctorId ? { doctorId: query.doctorId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.patientId ? { patientId: query.patientId } : {}),
    },
    include: {
      patient: { select: { id: true, uhid: true, firstName: true, lastName: true, gender: true, dateOfBirth: true, bloodGroup: true, allergiesSummary: true } },
      doctor: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
      department: { select: { id: true, name: true } },
      queueToken: true,
      vitals: { orderBy: { recordedAt: 'desc' }, take: 1 },
      consultation: {
        include: {
          diagnoses: true,
          prescriptions: { select: { id: true, rxNumber: true, status: true } },
          labOrders: { select: { id: true, orderNumber: true, status: true } },
        },
      },
    },
    orderBy: { arrivedAt: 'desc' },
    take: 100,
  });
}

export async function createWalkInVisit(tenantId, actorUserId, data) {
  let outbox = null;
  const result = await prisma.$transaction(async (tx) => {
    const [patient, doctor] = await Promise.all([
      tx.patient.findFirst({ where: { id: data.patientId, tenantId, deletedAt: null } }),
      tx.doctor.findFirst({
        where: { id: data.doctorId, tenantId, isActive: true },
        include: { user: true },
      }),
    ]);
    if (!patient) throw new NotFoundError('Patient not found');
    if (!doctor) throw new NotFoundError('Doctor not found');

    const now = new Date();
    const dateKey = now.toISOString().slice(0, 10);
    const visitSeq = await nextTenantSequence(tx, tenantId, `VIS_${now.getFullYear()}`);
    const tokenSeq = await nextTenantSequence(tx, tenantId, `TOKEN_${doctor.id}_${dateKey}`);

    const visit = await tx.patientVisit.create({
      data: {
        tenantId,
        visitNo: `VIS-${now.getFullYear()}-${String(visitSeq).padStart(5, '0')}`,
        patientId: patient.id,
        doctorId: doctor.id,
        departmentId: doctor.departmentId,
        visitType: data.visitType || 'OPD',
        status: 'CHECKED_IN',
      },
    });

    const tokenCode = `OPD-${String(tokenSeq).padStart(3, '0')}`;
    const queueToken = await tx.queueToken.create({
      data: {
        tenantId,
        patientVisitId: visit.id,
        doctorId: doctor.id,
        departmentId: doctor.departmentId,
        tokenDate: new Date(dateKey),
        tokenNumber: tokenSeq,
        tokenCode,
        status: 'WAITING',
      },
    });

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      userIds: [doctor.userId],
      targetRoles: [ROLES.NURSE],
      title: 'Walk-in OPD Visit Checked In',
      message: `${patient.firstName} ${patient.lastName} assigned ${tokenCode} for Dr. ${doctor.user.firstName} ${doctor.user.lastName}.`,
      category: 'QUEUE',
      entityType: 'PatientVisit',
      entityId: visit.id,
      eventName: 'queue:updated',
      payload: { visitId: visit.id, doctorId: doctor.id, tokenCode },
    });
    outbox = evt.outbox;

    return { visit, queueToken };
  });

  await dispatchOutboxEvents(outbox);
  return result;
}

export async function recordVitals(tenantId, actorUserId, data) {
  const patient = await prisma.patient.findFirst({ where: { id: data.patientId, tenantId, deletedAt: null } });
  if (!patient) throw new NotFoundError('Patient not found');

  const bmiCalc = calculateBMI(data.weightKg, data.heightCm);

  const vital = await prisma.$transaction(async (tx) => {
    const v = await tx.vital.create({
      data: {
        tenantId,
        patientId: data.patientId,
        visitId: data.visitId || null,
        admissionId: data.admissionId || null,
        recordedById: actorUserId,
        systolicBp: data.systolicBp ?? null,
        diastolicBp: data.diastolicBp ?? null,
        heartRate: data.heartRate ?? null,
        temperatureC: data.temperatureC ?? null,
        respiratoryRate: data.respiratoryRate ?? null,
        spo2: data.spo2 ?? null,
        heightCm: data.heightCm ?? null,
        weightKg: data.weightKg ?? null,
        bmi: bmiCalc?.bmi ?? null,
        notes: data.notes || null,
      },
    });

    if (data.visitId) {
      await tx.patientVisit.updateMany({
        where: { id: data.visitId, tenantId, status: { in: ['REGISTERED', 'CHECKED_IN'] } },
        data: { status: 'VITALS_RECORDED' },
      });
    }
    return v;
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'VITALS_RECORDED',
    module: 'EMR',
    resourceType: 'Vital',
    resourceId: vital.id,
    metadata: { patientId: data.patientId },
  });

  return vital;
}

export async function getVisitWorkspace(tenantId, visitId) {
  const visit = await prisma.patientVisit.findFirst({
    where: { id: visitId, tenantId },
    include: {
      patient: {
        include: {
          vitals: { orderBy: { recordedAt: 'desc' }, take: 10 },
          prescriptions: {
            orderBy: { createdAt: 'desc' },
            take: 10,
            include: { items: true, doctor: { include: { user: { select: { firstName: true, lastName: true } } } } },
          },
          labOrders: {
            orderBy: { orderedAt: 'desc' },
            take: 10,
            include: { items: { include: { result: true } }, report: true },
          },
          consultations: {
            orderBy: { createdAt: 'desc' },
            take: 10,
            include: { diagnoses: true, doctor: { include: { user: { select: { firstName: true, lastName: true } } } } },
          },
        },
      },
      doctor: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
      department: true,
      queueToken: true,
      vitals: { orderBy: { recordedAt: 'desc' } },
      consultation: {
        include: {
          diagnoses: true,
          clinicalNotes: { orderBy: { createdAt: 'desc' } },
          amendments: { orderBy: { amendedAt: 'desc' } },
          prescriptions: { include: { items: true } },
          labOrders: { include: { items: { include: { result: true } }, report: true } },
        },
      },
    },
  });
  if (!visit) throw new NotFoundError('OPD visit not found');
  return visit;
}

export async function saveConsultation(tenantId, actorUser, visitId, data) {
  const visit = await prisma.patientVisit.findFirst({
    where: { id: visitId, tenantId },
    include: { consultation: true, doctor: true, appointment: true },
  });
  if (!visit) throw new NotFoundError('Visit not found');

  if (visit.consultation?.isFinalized) {
    throw new UnprocessableError(
      'Signed/finalized clinical consultation cannot be modified directly. Submit an amendment instead.',
      'IMMUTABLE_SIGNED_RECORD'
    );
  }

  let outbox = null;
  const consultation = await prisma.$transaction(async (tx) => {
    const saved = await tx.consultation.upsert({
      where: { visitId },
      update: {
        chiefComplaints: data.chiefComplaints,
        historyOfPresentIllness: data.historyOfPresentIllness ?? null,
        medicalHistorySummary: data.medicalHistorySummary ?? null,
        allergyNotes: data.allergyNotes ?? null,
        examinationFindings: data.examinationFindings ?? null,
        clinicalAssessment: data.clinicalAssessment ?? null,
        treatmentPlan: data.treatmentPlan ?? null,
        doctorNotes: data.doctorNotes ?? null,
        followUpDate: data.followUpDate ? new Date(data.followUpDate) : null,
        ...(data.finalize ? { isFinalized: true, finalizedAt: new Date() } : {}),
      },
      create: {
        tenantId,
        visitId,
        patientId: visit.patientId,
        doctorId: visit.doctorId,
        chiefComplaints: data.chiefComplaints,
        historyOfPresentIllness: data.historyOfPresentIllness ?? null,
        medicalHistorySummary: data.medicalHistorySummary ?? null,
        allergyNotes: data.allergyNotes ?? null,
        examinationFindings: data.examinationFindings ?? null,
        clinicalAssessment: data.clinicalAssessment ?? null,
        treatmentPlan: data.treatmentPlan ?? null,
        doctorNotes: data.doctorNotes ?? null,
        followUpDate: data.followUpDate ? new Date(data.followUpDate) : null,
        isFinalized: Boolean(data.finalize),
        finalizedAt: data.finalize ? new Date() : null,
      },
    });

    if (Array.isArray(data.diagnoses) && data.diagnoses.length > 0) {
      await tx.diagnosis.deleteMany({ where: { consultationId: saved.id } });
      for (const diag of data.diagnoses) {
        await tx.diagnosis.create({
          data: {
            tenantId,
            consultationId: saved.id,
            patientId: visit.patientId,
            icdCode: diag.icdCode || null,
            description: diag.description,
            diagnosisType: diag.diagnosisType || 'PRIMARY',
            diagnosedById: actorUser.id,
          },
        });
      }
    }

    const nextVisitStatus = data.finalize ? 'COMPLETED' : 'IN_CONSULTATION';
    await tx.patientVisit.update({
      where: { id: visitId },
      data: {
        status: nextVisitStatus,
        ...(data.finalize ? { completedAt: new Date() } : {}),
      },
    });

    if (visit.appointmentId) {
      await tx.appointment.update({
        where: { id: visit.appointmentId },
        data: {
          status: data.finalize ? 'COMPLETED' : 'IN_PROGRESS',
          ...(data.finalize ? { completedAt: new Date() } : { startedAt: visit.appointment?.startedAt || new Date() }),
        },
      });
    }

    await tx.queueToken.updateMany({
      where: { patientVisitId: visitId },
      data: {
        status: data.finalize ? 'COMPLETED' : 'IN_CONSULTATION',
        ...(data.finalize ? { completedAt: new Date() } : { calledAt: new Date() }),
      },
    });

    if (data.finalize) {
      // Automatically create consultation fee invoice if not already billed for appointment/visit
      const existingInv = visit.appointmentId
        ? await tx.invoice.findFirst({ where: { tenantId, appointmentId: visit.appointmentId } })
        : null;
      if (!existingInv) {
        const fee = Number(visit.doctor.consultationFee || 0);
        if (fee > 0) {
          const invSeq = await nextTenantSequence(tx, tenantId, `INV_${new Date().getFullYear()}`);
          await tx.invoice.create({
            data: {
              tenantId,
              invoiceNumber: `INV-${new Date().getFullYear()}-${String(invSeq).padStart(5, '0')}`,
              patientId: visit.patientId,
              appointmentId: visit.appointmentId || null,
              issuedById: actorUser.id,
              subtotal: fee,
              discountAmount: 0,
              taxAmount: 0,
              totalAmount: fee,
              paidAmount: 0,
              balanceDue: fee,
              paymentStatus: 'PENDING',
              items: {
                create: [
                  {
                    category: 'CONSULTATION',
                    description: `OPD Consultation (${visit.visitNo})`,
                    quantity: 1,
                    unitPrice: fee,
                    discountAmount: 0,
                    taxRate: 0,
                    taxAmount: 0,
                    totalAmount: fee,
                    referenceType: 'PatientVisit',
                    referenceId: visitId,
                  },
                ],
              },
            },
          });
        }
      }
    }

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      targetRoles: [ROLES.RECEPTIONIST, ROLES.BILLING_STAFF],
      title: data.finalize ? 'Consultation Completed' : 'Consultation In Progress',
      message: `Visit ${visit.visitNo} ${data.finalize ? 'completed and consultation bill generated' : 'started'}.`,
      category: 'OPD',
      entityType: 'Consultation',
      entityId: saved.id,
      eventName: 'consultation:updated',
      payload: { visitId, consultationId: saved.id, finalized: Boolean(data.finalize) },
    });
    outbox = evt.outbox;

    return saved;
  });

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUser.id,
    action: data.finalize ? 'CONSULTATION_FINALIZED' : 'CONSULTATION_SAVED',
    module: 'EMR',
    resourceType: 'Consultation',
    resourceId: consultation.id,
  });

  return consultation;
}

export async function amendConsultation(tenantId, actorUser, consultationId, { reason, changes }) {
  const existing = await prisma.consultation.findFirst({
    where: { id: consultationId, tenantId },
  });
  if (!existing) throw new NotFoundError('Consultation record not found');
  if (!existing.isFinalized) {
    throw new UnprocessableError('Draft consultations can be edited directly without creating an amendment');
  }
  if (actorUser.doctorId && actorUser.doctorId !== existing.doctorId && !actorUser.roles.includes(ROLES.SUPER_ADMIN)) {
    throw new ForbiddenError('Only the authoring doctor or Super Admin can amend this signed consultation');
  }

  const previousSnapshot = {
    chiefComplaints: existing.chiefComplaints,
    examinationFindings: existing.examinationFindings,
    clinicalAssessment: existing.clinicalAssessment,
    treatmentPlan: existing.treatmentPlan,
    doctorNotes: existing.doctorNotes,
  };

  const result = await prisma.$transaction(async (tx) => {
    const amendment = await tx.consultationAmendment.create({
      data: {
        tenantId,
        consultationId,
        amendedById: actorUser.id,
        reason,
        changesJson: changes,
        previousSnapshotJson: previousSnapshot,
      },
    });

    const updated = await tx.consultation.update({
      where: { id: consultationId },
      data: {
        ...(changes.examinationFindings !== undefined ? { examinationFindings: changes.examinationFindings } : {}),
        ...(changes.clinicalAssessment !== undefined ? { clinicalAssessment: changes.clinicalAssessment } : {}),
        ...(changes.treatmentPlan !== undefined ? { treatmentPlan: changes.treatmentPlan } : {}),
        ...(changes.doctorNotes !== undefined ? { doctorNotes: changes.doctorNotes } : {}),
      },
    });

    return { consultation: updated, amendment };
  });

  await recordAuditLog({
    tenantId,
    userId: actorUser.id,
    action: 'CONSULTATION_AMENDED',
    module: 'EMR',
    resourceType: 'Consultation',
    resourceId: consultationId,
    metadata: { reason },
  });

  return result;
}

import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, sendSuccess, NotFoundError, UnprocessableError } from '../../utils/errors.js';
import { PERMISSIONS } from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';

const router = Router();
router.use(authenticate);

router.get(
  '/assigned-patients',
  requirePermission(PERMISSIONS.NURSING_READ),
  asyncHandler(async (req, res) => {
    const admissions = await prisma.admission.findMany({
      where: { tenantId: req.tenantId, status: { not: 'DISCHARGED' } },
      include: {
        patient: {
          select: {
            id: true,
            uhid: true,
            firstName: true,
            lastName: true,
            bloodGroup: true,
            allergiesSummary: true,
            prescriptions: {
              where: { status: { in: ['SIGNED', 'PARTIALLY_DISPENSED', 'DISPENSED'] } },
              include: { items: true },
              orderBy: { signedAt: 'desc' },
              take: 5,
            },
          },
        },
        currentBed: { include: { room: { include: { ward: true } } } },
        attendingDoctor: { include: { user: { select: { firstName: true, lastName: true } } } },
        vitals: { orderBy: { recordedAt: 'desc' }, take: 3 },
        nursingNotes: { orderBy: { recordedAt: 'desc' }, take: 5 },
        marRecords: { include: { prescriptionItem: true }, orderBy: { administeredAt: 'desc' }, take: 10 },
      },
      orderBy: { admittedAt: 'desc' },
    });
    return sendSuccess(res, { message: 'Assigned IPD patients loaded', data: admissions });
  })
);

router.post(
  '/notes',
  requirePermission(PERMISSIONS.NURSING_WRITE),
  validate({
    body: z.object({
      admissionId: z.string().min(1),
      noteType: z.enum(['OBSERVATION', 'CARE_PLAN', 'HANDOVER', 'ESCALATION']),
      content: z.string().min(2).max(2000),
      isEscalated: z.boolean().optional(),
      shiftName: z.string().max(40).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const admission = await prisma.admission.findFirst({
      where: { id: req.body.admissionId, tenantId: req.tenantId },
    });
    if (!admission) throw new NotFoundError('Admission not found');

    const note = await prisma.nursingNote.create({
      data: {
        tenantId: req.tenantId,
        admissionId: admission.id,
        patientId: admission.patientId,
        nurseId: req.user.id,
        noteType: req.body.noteType,
        content: req.body.content,
        isEscalated: Boolean(req.body.isEscalated || req.body.noteType === 'ESCALATION'),
        shiftName: req.body.shiftName || 'DAY',
      },
    });
    return sendSuccess(res, { statusCode: 201, message: 'Nursing note recorded', data: note });
  })
);

router.post(
  '/mar',
  requirePermission(PERMISSIONS.NURSING_MAR_ADMINISTER),
  validate({
    body: z.object({
      admissionId: z.string().min(1),
      prescriptionItemId: z.string().min(1),
      doseGiven: z.string().min(1).max(80),
      route: z.string().min(1).max(40),
      status: z.enum(['GIVEN', 'HELD', 'REFUSED', 'MISSED']).default('GIVEN'),
      notes: z.string().max(400).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const admission = await prisma.admission.findFirst({
      where: { id: req.body.admissionId, tenantId: req.tenantId },
    });
    if (!admission) throw new NotFoundError('Admission not found');

    const rxItem = await prisma.prescriptionItem.findUnique({
      where: { id: req.body.prescriptionItemId },
      include: { prescription: true },
    });
    if (!rxItem || rxItem.prescription.tenantId !== req.tenantId || rxItem.prescription.patientId !== admission.patientId) {
      throw new NotFoundError('Authorized medication order item not found for this patient');
    }
    if (!['SIGNED', 'PARTIALLY_DISPENSED', 'DISPENSED'].includes(rxItem.prescription.status)) {
      throw new UnprocessableError(
        'Cannot administer medication from an unsigned or cancelled prescription',
        'UNSIGNED_MEDICATION_ORDER'
      );
    }

    const mar = await prisma.medicationAdministration.create({
      data: {
        tenantId: req.tenantId,
        admissionId: admission.id,
        patientId: admission.patientId,
        prescriptionItemId: rxItem.id,
        administeredById: req.user.id,
        doseGiven: req.body.doseGiven,
        route: req.body.route,
        status: req.body.status,
        notes: req.body.notes || null,
      },
      include: { prescriptionItem: true },
    });

    await recordAuditLog({
      tenantId: req.tenantId,
      userId: req.user.id,
      action: 'MEDICATION_ADMINISTERED',
      module: 'NURSING',
      resourceType: 'MedicationAdministration',
      resourceId: mar.id,
      metadata: { admissionId: admission.id, status: mar.status },
    });

    return sendSuccess(res, { statusCode: 201, message: 'Medication administration recorded', data: mar });
  })
);

export default router;

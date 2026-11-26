import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireAnyPermission, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '@clinicos/shared';
import * as controller from './prescriptions.controller.js';

const router = Router();
router.use(authenticate);

const itemSchema = z.object({
  medicineId: z.string().optional().nullable(),
  medicineName: z.string().min(2).max(160),
  dosage: z.string().min(1).max(80),
  frequency: z.string().min(1).max(100),
  durationDays: z.coerce.number().int().min(1).max(365),
  route: z.string().max(40).optional(),
  instructions: z.string().max(300).optional(),
  quantityPrescribed: z.coerce.number().int().min(1).max(1000),
  refillsAllowed: z.coerce.number().int().min(0).max(12).optional(),
});

router.get(
  '/',
  requireAnyPermission([PERMISSIONS.PRESCRIPTIONS_READ, PERMISSIONS.PORTAL_ACCESS]),
  controller.list
);
router.get(
  '/:id',
  requireAnyPermission([PERMISSIONS.PRESCRIPTIONS_READ, PERMISSIONS.PORTAL_ACCESS]),
  controller.getById
);
router.get(
  '/:id/pdf',
  requireAnyPermission([PERMISSIONS.PRESCRIPTIONS_READ, PERMISSIONS.PORTAL_ACCESS]),
  controller.downloadPdf
);

router.post(
  '/',
  requirePermission(PERMISSIONS.PRESCRIPTIONS_CREATE),
  validate({
    body: z.object({
      patientId: z.string().min(1),
      doctorId: z.string().optional(),
      consultationId: z.string().optional(),
      appointmentId: z.string().optional(),
      admissionId: z.string().optional(),
      notes: z.string().max(500).optional(),
      signImmediately: z.boolean().optional(),
      items: z.array(itemSchema).min(1),
    }),
  }),
  controller.create
);

router.post('/:id/sign', requirePermission(PERMISSIONS.PRESCRIPTIONS_SIGN), controller.sign);

router.post(
  '/:id/amend',
  requirePermission(PERMISSIONS.PRESCRIPTIONS_AMEND),
  validate({
    body: z.object({
      reason: z.string().min(5).max(500),
      notes: z.string().max(500).optional(),
      items: z.array(itemSchema).optional(),
    }),
  }),
  controller.amend
);

export default router;

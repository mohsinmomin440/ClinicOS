import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '@clinicos/shared';
import * as controller from './ipd.controller.js';

const router = Router();
router.use(authenticate);

router.get('/wards', requirePermission(PERMISSIONS.IPD_READ), controller.wardsAndBeds);
router.post(
  '/wards',
  requirePermission(PERMISSIONS.BEDS_MANAGE),
  validate({
    body: z.object({
      code: z.string().min(2).max(20),
      name: z.string().min(2).max(120),
      wardType: z.string().min(2).max(40),
      departmentId: z.string().optional(),
      floor: z.string().max(40).optional(),
      dailyRate: z.coerce.number().nonnegative(),
    }),
  }),
  controller.createWard
);

router.post(
  '/rooms',
  requirePermission(PERMISSIONS.BEDS_MANAGE),
  validate({
    body: z.object({
      wardId: z.string().min(1),
      roomNumber: z.string().min(1).max(30),
      roomType: z.string().min(2).max(50),
      dailyRate: z.coerce.number().nonnegative().optional(),
    }),
  }),
  controller.createRoom
);

router.post(
  '/beds',
  requirePermission(PERMISSIONS.BEDS_MANAGE),
  validate({
    body: z.object({
      roomId: z.string().min(1),
      bedNumber: z.string().min(1).max(30),
      dailyRate: z.coerce.number().nonnegative().optional(),
      notes: z.string().max(250).optional(),
    }),
  }),
  controller.createBed
);

router.post('/beds/:bedId/cleaning-complete', requirePermission(PERMISSIONS.BEDS_CLEAN_COMPLETE), controller.completeCleaning);

router.get('/admissions', requirePermission(PERMISSIONS.IPD_READ), controller.listAdmissions);
router.get('/admissions/:id', requirePermission(PERMISSIONS.IPD_READ), controller.getAdmission);
router.get('/admissions/:id/discharge-pdf', requirePermission(PERMISSIONS.IPD_READ), controller.dischargePdf);

router.post(
  '/admissions',
  requirePermission(PERMISSIONS.IPD_ADMIT),
  validate({
    body: z.object({
      patientId: z.string().min(1),
      attendingDoctorId: z.string().min(1),
      departmentId: z.string().optional(),
      bedId: z.string().min(1),
      admissionType: z.enum(['ELECTIVE', 'EMERGENCY', 'MATERNITY', 'DAY_CARE']).optional(),
      admissionDiagnosis: z.string().min(3).max(500),
    }),
  }),
  controller.admit
);

router.post(
  '/admissions/:id/transfer-bed',
  requirePermission(PERMISSIONS.IPD_ADMIT),
  validate({
    body: z.object({
      targetBedId: z.string().min(1),
      reason: z.string().max(300).optional(),
    }),
  }),
  controller.transferBed
);

router.post(
  '/admissions/:id/progress-notes',
  requirePermission(PERMISSIONS.EMR_WRITE),
  validate({ body: z.object({ note: z.string().min(2).max(2000) }) }),
  controller.addProgressNote
);

router.post(
  '/admissions/:id/discharge',
  requirePermission(PERMISSIONS.IPD_DISCHARGE),
  validate({
    body: z.object({
      dischargeNotes: z.string().max(3000).optional(),
      additionalCharges: z
        .array(
          z.object({
            category: z.string().optional(),
            description: z.string().min(2),
            quantity: z.coerce.number().int().positive(),
            unitPrice: z.coerce.number().nonnegative(),
          })
        )
        .optional(),
    }),
  }),
  controller.discharge
);

export default router;

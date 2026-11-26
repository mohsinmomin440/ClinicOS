import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS, BLOOD_GROUPS, GENDERS } from '@clinicos/shared';
import * as controller from './patients.controller.js';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

router.use(authenticate);

router.get('/duplicate-check', requirePermission(PERMISSIONS.PATIENTS_READ), controller.checkDuplicates);
router.get('/', requirePermission(PERMISSIONS.PATIENTS_READ), controller.list);

router.post(
  '/',
  requirePermission(PERMISSIONS.PATIENTS_CREATE),
  validate({
    body: z.object({
      firstName: z.string().min(1).max(80),
      lastName: z.string().min(1).max(80),
      dateOfBirth: z.string(),
      gender: z.enum(GENDERS),
      phone: z.string().min(6).max(25),
      email: z.string().email().optional().or(z.literal('')),
      address: z.string().max(300).optional(),
      city: z.string().max(80).optional(),
      state: z.string().max(80).optional(),
      pincode: z.string().max(15).optional(),
      emergencyContactName: z.string().max(100).optional(),
      emergencyContactRelation: z.string().max(50).optional(),
      emergencyContactPhone: z.string().max(25).optional(),
      bloodGroup: z.enum(BLOOD_GROUPS).optional(),
      allergiesSummary: z.string().max(500).optional(),
      medicalHistorySummary: z.string().max(1000).optional(),
      consentPurpose: z.string().optional(),
      confirmDuplicateProceed: z.boolean().optional(),
      createPortalAccount: z.boolean().optional(),
      portalPassword: z.string().min(8).max(128).optional().or(z.literal('')),
    }),
  }),
  controller.register
);

router.post(
  '/merge',
  requirePermission(PERMISSIONS.PATIENTS_MERGE),
  validate({
    body: z.object({
      sourcePatientId: z.string().min(1),
      targetPatientId: z.string().min(1),
      reason: z.string().min(3).max(300),
    }),
  }),
  controller.merge
);

router.get('/:id', requirePermission(PERMISSIONS.PATIENTS_READ), controller.getById);
router.patch('/:id', requirePermission(PERMISSIONS.PATIENTS_UPDATE), controller.update);

router.post(
  '/:id/documents',
  requirePermission(PERMISSIONS.PATIENTS_DOCUMENTS_UPLOAD),
  upload.single('file'),
  controller.uploadDocument
);

router.get(
  '/documents/:documentId/download',
  requirePermission(PERMISSIONS.PATIENTS_DOCUMENTS_READ),
  controller.downloadDocument
);

export default router;

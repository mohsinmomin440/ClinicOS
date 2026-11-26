import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '@clinicos/shared';
import * as controller from './opd.controller.js';

const router = Router();
router.use(authenticate);

router.get('/visits', requirePermission(PERMISSIONS.OPD_VIEW), controller.listVisits);
router.post(
  '/visits',
  requirePermission(PERMISSIONS.APPOINTMENTS_CHECKIN),
  validate({
    body: z.object({
      patientId: z.string().min(1),
      doctorId: z.string().min(1),
      visitType: z.enum(['OPD', 'EMERGENCY', 'FOLLOW_UP']).optional(),
    }),
  }),
  controller.createWalkIn
);

router.get('/visits/:visitId/workspace', requirePermission(PERMISSIONS.EMR_READ), controller.getWorkspace);

router.post(
  '/vitals',
  requirePermission(PERMISSIONS.VITALS_RECORD),
  validate({
    body: z.object({
      patientId: z.string().min(1),
      visitId: z.string().optional(),
      admissionId: z.string().optional(),
      systolicBp: z.coerce.number().int().min(40).max(300).optional(),
      diastolicBp: z.coerce.number().int().min(20).max(200).optional(),
      heartRate: z.coerce.number().int().min(20).max(260).optional(),
      temperatureC: z.coerce.number().min(30).max(45).optional(),
      respiratoryRate: z.coerce.number().int().min(5).max(80).optional(),
      spo2: z.coerce.number().int().min(40).max(100).optional(),
      heightCm: z.coerce.number().positive().max(260).optional(),
      weightKg: z.coerce.number().positive().max(400).optional(),
      notes: z.string().max(500).optional(),
    }),
  }),
  controller.recordVitals
);

router.put(
  '/visits/:visitId/consultation',
  requirePermission(PERMISSIONS.EMR_WRITE),
  validate({
    body: z.object({
      chiefComplaints: z.string().min(2).max(2000),
      historyOfPresentIllness: z.string().max(3000).optional(),
      medicalHistorySummary: z.string().max(2000).optional(),
      allergyNotes: z.string().max(1000).optional(),
      examinationFindings: z.string().max(3000).optional(),
      clinicalAssessment: z.string().max(2000).optional(),
      treatmentPlan: z.string().max(2000).optional(),
      doctorNotes: z.string().max(2000).optional(),
      followUpDate: z.string().optional().nullable(),
      finalize: z.boolean().optional(),
      diagnoses: z
        .array(
          z.object({
            icdCode: z.string().max(20).optional(),
            description: z.string().min(2).max(300),
            diagnosisType: z.enum(['PRIMARY', 'SECONDARY', 'PROVISIONAL']).optional(),
          })
        )
        .optional(),
    }),
  }),
  controller.saveConsultation
);

router.post(
  '/consultations/:consultationId/amend',
  requirePermission(PERMISSIONS.EMR_AMEND),
  validate({
    body: z.object({
      reason: z.string().min(5).max(500),
      changes: z.object({
        examinationFindings: z.string().optional(),
        clinicalAssessment: z.string().optional(),
        treatmentPlan: z.string().optional(),
        doctorNotes: z.string().optional(),
      }),
    }),
  }),
  controller.amendConsultation
);

export default router;

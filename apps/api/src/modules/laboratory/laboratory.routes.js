import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireAnyPermission, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '@clinicos/shared';
import * as controller from './laboratory.controller.js';

const router = Router();
router.use(authenticate);

router.get('/tests', requirePermission(PERMISSIONS.LAB_CATALOG_READ), controller.listTests);
router.post(
  '/tests',
  requirePermission(PERMISSIONS.LAB_CATALOG_MANAGE),
  validate({
    body: z.object({
      code: z.string().min(2).max(20),
      name: z.string().min(2).max(160),
      category: z.string().min(2).max(80),
      sampleType: z.string().min(2).max(80),
      unit: z.string().max(30).optional(),
      refRangeMin: z.coerce.number().optional().nullable(),
      refRangeMax: z.coerce.number().optional().nullable(),
      refRangeText: z.string().max(160).optional(),
      criticalLow: z.coerce.number().optional().nullable(),
      criticalHigh: z.coerce.number().optional().nullable(),
      price: z.coerce.number().nonnegative(),
      turnaroundHours: z.coerce.number().int().positive().optional(),
    }),
  }),
  controller.createTest
);
router.patch('/tests/:id', requirePermission(PERMISSIONS.LAB_CATALOG_MANAGE), controller.updateTest);

router.get(
  '/orders',
  requireAnyPermission([PERMISSIONS.LAB_ORDER_READ, PERMISSIONS.PORTAL_ACCESS]),
  controller.listOrders
);
router.post(
  '/orders',
  requirePermission(PERMISSIONS.LAB_ORDER_CREATE),
  validate({
    body: z.object({
      patientId: z.string().min(1),
      doctorId: z.string().optional(),
      consultationId: z.string().optional(),
      admissionId: z.string().optional(),
      priority: z.enum(['ROUTINE', 'URGENT', 'STAT']).optional(),
      clinicalNotes: z.string().max(500).optional(),
      testIds: z.array(z.string().min(1)).min(1),
    }),
  }),
  controller.createOrder
);

router.post(
  '/orders/:id/collect-sample',
  requirePermission(PERMISSIONS.LAB_SAMPLE_COLLECT),
  validate({ body: z.object({ notes: z.string().max(300).optional() }) }),
  controller.collectSample
);

router.post(
  '/orders/:id/results',
  requirePermission(PERMISSIONS.LAB_RESULT_ENTER),
  validate({
    body: z.object({
      results: z
        .array(
          z.object({
            orderItemId: z.string().min(1),
            valueText: z.string().min(1).max(200),
            numericValue: z.coerce.number().optional().nullable(),
            unit: z.string().max(30).optional(),
            technicianNotes: z.string().max(400).optional(),
          })
        )
        .min(1),
    }),
  }),
  controller.enterResults
);

router.post(
  '/orders/:id/verify',
  requirePermission(PERMISSIONS.LAB_RESULT_VERIFY),
  validate({ body: z.object({ summaryNotes: z.string().max(1000).optional() }) }),
  controller.verifyOrder
);

router.post(
  '/results/:resultId/amend',
  requirePermission(PERMISSIONS.LAB_REPORT_AMEND),
  validate({
    body: z.object({
      reason: z.string().min(4).max(400),
      valueText: z.string().min(1).max(200),
      numericValue: z.coerce.number().optional().nullable(),
    }),
  }),
  controller.amendResult
);

router.get(
  '/orders/:id/report/pdf',
  requireAnyPermission([PERMISSIONS.LAB_ORDER_READ, PERMISSIONS.PORTAL_ACCESS]),
  controller.downloadReportPdf
);

export default router;

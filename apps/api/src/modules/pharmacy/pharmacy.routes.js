import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '@clinicos/shared';
import * as controller from './pharmacy.controller.js';

const router = Router();
router.use(authenticate);

router.get('/medicines', requirePermission(PERMISSIONS.PHARMACY_CATALOG_READ), controller.listMedicines);
router.post(
  '/medicines',
  requirePermission(PERMISSIONS.PHARMACY_CATALOG_MANAGE),
  validate({
    body: z.object({
      code: z.string().min(2).max(30),
      genericName: z.string().min(2).max(160),
      brandName: z.string().min(2).max(160),
      manufacturer: z.string().max(120).optional(),
      dosageForm: z.string().min(2).max(50),
      strength: z.string().min(1).max(60),
      category: z.string().max(80).optional(),
      reorderLevel: z.coerce.number().int().min(0).optional(),
      gstPercent: z.coerce.number().min(0).max(28).optional(),
    }),
  }),
  controller.createMedicine
);

router.post(
  '/medicines/:id/batches',
  requirePermission(PERMISSIONS.PHARMACY_CATALOG_MANAGE),
  validate({
    body: z.object({
      supplierId: z.string().optional(),
      batchNumber: z.string().min(1).max(60),
      expiryDate: z.string(),
      purchasePrice: z.coerce.number().nonnegative(),
      sellingPrice: z.coerce.number().nonnegative(),
      quantityReceived: z.coerce.number().int().positive(),
    }),
  }),
  controller.addBatch
);

router.get('/alerts', requirePermission(PERMISSIONS.PHARMACY_CATALOG_READ), controller.alerts);
router.get('/queue', requirePermission(PERMISSIONS.PHARMACY_DISPENSE), controller.queue);

router.post(
  '/dispense',
  requirePermission(PERMISSIONS.PHARMACY_DISPENSE),
  validate({
    body: z.object({
      prescriptionId: z.string().min(1),
      notes: z.string().max(400).optional(),
      items: z
        .array(
          z.object({
            prescriptionItemId: z.string().min(1),
            batchId: z.string().min(1),
            quantity: z.coerce.number().int().positive(),
          })
        )
        .min(1),
    }),
  }),
  controller.dispense
);

router.post(
  '/batches/:batchId/adjust',
  requirePermission(PERMISSIONS.PHARMACY_STOCK_ADJUST),
  validate({
    body: z.object({
      quantityChange: z.coerce.number().int().refine((n) => n !== 0, 'Change cannot be zero'),
      reason: z.string().min(3).max(300),
    }),
  }),
  controller.adjustStock
);

export default router;

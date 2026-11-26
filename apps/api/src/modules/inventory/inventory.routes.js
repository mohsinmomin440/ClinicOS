import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '@clinicos/shared';
import * as controller from './inventory.controller.js';

const router = Router();
router.use(authenticate);

router.get('/items', requirePermission(PERMISSIONS.INVENTORY_READ), controller.listItems);
router.post(
  '/items',
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  validate({
    body: z.object({
      sku: z.string().min(2).max(40),
      name: z.string().min(2).max(160),
      categoryId: z.string().optional(),
      unit: z.string().max(30).optional(),
      quantityOnHand: z.coerce.number().int().min(0).optional(),
      reorderLevel: z.coerce.number().int().min(0).optional(),
      unitCost: z.coerce.number().nonnegative().optional(),
      expiryDate: z.string().optional(),
      location: z.string().max(120).optional(),
    }),
  }),
  controller.createItem
);

router.post(
  '/items/:id/adjust',
  requirePermission(PERMISSIONS.INVENTORY_MANAGE),
  validate({
    body: z.object({
      quantityChange: z.coerce.number().int().refine((n) => n !== 0),
      movementType: z.enum(['RECEIPT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'TRANSFER', 'CONSUMPTION', 'RETURN']).optional(),
      reason: z.string().min(3).max(300),
    }),
  }),
  controller.adjustItem
);

router.get('/suppliers', requirePermission(PERMISSIONS.INVENTORY_READ), controller.listSuppliers);
router.post(
  '/suppliers',
  requirePermission(PERMISSIONS.PURCHASE_ORDER_MANAGE),
  validate({
    body: z.object({
      code: z.string().min(2).max(30),
      name: z.string().min(2).max(160),
      contactPerson: z.string().max(100).optional(),
      phone: z.string().max(25).optional(),
      email: z.string().email().optional(),
      address: z.string().max(300).optional(),
      gstin: z.string().max(30).optional(),
    }),
  }),
  controller.createSupplier
);

router.get('/purchase-orders', requirePermission(PERMISSIONS.INVENTORY_READ), controller.listPurchaseOrders);
router.post(
  '/purchase-orders',
  requirePermission(PERMISSIONS.PURCHASE_ORDER_MANAGE),
  validate({
    body: z.object({
      supplierId: z.string().min(1),
      expectedDate: z.string().optional(),
      notes: z.string().max(400).optional(),
      items: z
        .array(
          z.object({
            medicineId: z.string().optional(),
            inventoryItemId: z.string().optional(),
            itemName: z.string().min(2).max(160),
            quantityOrdered: z.coerce.number().int().positive(),
            unitCost: z.coerce.number().nonnegative(),
            sellingPrice: z.coerce.number().nonnegative().optional(),
            batchNumber: z.string().optional(),
            expiryDate: z.string().optional(),
          })
        )
        .min(1),
    }),
  }),
  controller.createPurchaseOrder
);
router.post('/purchase-orders/:id/receive', requirePermission(PERMISSIONS.PURCHASE_ORDER_MANAGE), controller.receivePurchaseOrder);

router.get('/movements', requirePermission(PERMISSIONS.INVENTORY_READ), controller.listMovements);

export default router;

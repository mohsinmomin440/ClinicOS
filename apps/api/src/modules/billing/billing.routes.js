import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireAnyPermission, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS, CHARGE_CATEGORIES, PAYMENT_METHODS } from '@clinicos/shared';
import * as controller from './billing.controller.js';

const router = Router();

// Public webhook endpoint authenticated via Razorpay HMAC signature
router.post('/webhooks/razorpay', controller.razorpayWebhook);

router.use(authenticate);

router.get(
  '/invoices',
  requireAnyPermission([PERMISSIONS.BILLING_READ, PERMISSIONS.PORTAL_ACCESS]),
  controller.listInvoices
);
router.get(
  '/invoices/:id',
  requireAnyPermission([PERMISSIONS.BILLING_READ, PERMISSIONS.PORTAL_ACCESS]),
  controller.getInvoice
);
router.get(
  '/invoices/:id/pdf',
  requireAnyPermission([PERMISSIONS.BILLING_READ, PERMISSIONS.PORTAL_ACCESS]),
  controller.downloadPdf
);

router.post(
  '/invoices',
  requirePermission(PERMISSIONS.BILLING_CREATE),
  validate({
    body: z.object({
      patientId: z.string().min(1),
      appointmentId: z.string().optional(),
      admissionId: z.string().optional(),
      discountAmount: z.coerce.number().min(0).optional(),
      notes: z.string().max(400).optional(),
      dueDate: z.string().optional(),
      items: z
        .array(
          z.object({
            category: z.enum(CHARGE_CATEGORIES),
            serviceId: z.string().optional(),
            description: z.string().min(2).max(200),
            quantity: z.coerce.number().int().positive(),
            unitPrice: z.coerce.number().nonnegative(),
            discountPercent: z.coerce.number().min(0).max(100).optional(),
            discountAmount: z.coerce.number().min(0).optional(),
            taxRate: z.coerce.number().min(0).max(28).optional(),
          })
        )
        .min(1),
    }),
  }),
  controller.createInvoice
);

router.post(
  '/invoices/:id/payments',
  requirePermission(PERMISSIONS.BILLING_PAYMENT_RECORD),
  validate({
    body: z.object({
      amount: z.coerce.number().positive(),
      method: z.enum(PAYMENT_METHODS),
      transactionRef: z.string().max(120).optional(),
      idempotencyKey: z.string().max(120).optional(),
      notes: z.string().max(300).optional(),
    }),
  }),
  controller.recordPayment
);

router.post(
  '/invoices/:id/razorpay-order',
  requireAnyPermission([PERMISSIONS.BILLING_PAYMENT_RECORD, PERMISSIONS.PORTAL_ACCESS]),
  controller.createRazorpayOrder
);

router.post(
  '/invoices/:id/razorpay-verify',
  requireAnyPermission([PERMISSIONS.BILLING_PAYMENT_RECORD, PERMISSIONS.PORTAL_ACCESS]),
  validate({
    body: z.object({
      amount: z.coerce.number().positive(),
      razorpayOrderId: z.string().min(1),
      razorpayPaymentId: z.string().min(1),
      razorpaySignature: z.string().min(1),
    }),
  }),
  controller.verifyRazorpay
);

router.post(
  '/invoices/:id/refunds',
  requirePermission(PERMISSIONS.BILLING_REFUND),
  validate({
    body: z.object({
      paymentId: z.string().min(1),
      amount: z.coerce.number().positive(),
      reason: z.string().min(3).max(300),
    }),
  }),
  controller.refund
);

export default router;

import { Router } from 'express';
import { z } from 'zod';
import { prisma, nextTenantSequence } from '../../config/prisma.js';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, sendSuccess, NotFoundError } from '../../utils/errors.js';
import { PERMISSIONS, INSURANCE_CLAIM_STATUSES } from '@clinicos/shared';

const router = Router();
router.use(authenticate);

router.get(
  '/providers',
  requirePermission(PERMISSIONS.INSURANCE_READ),
  asyncHandler(async (req, res) => {
    const data = await prisma.insuranceProvider.findMany({
      where: { tenantId: req.tenantId },
      orderBy: { name: 'asc' },
    });
    return sendSuccess(res, { message: 'Insurance providers loaded', data });
  })
);

router.post(
  '/providers',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE),
  validate({
    body: z.object({
      code: z.string().min(2).max(30),
      name: z.string().min(2).max(160),
      contactPerson: z.string().max(100).optional(),
      phone: z.string().max(25).optional(),
      email: z.string().email().optional(),
      address: z.string().max(300).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const data = await prisma.insuranceProvider.create({
      data: { tenantId: req.tenantId, ...req.body },
    });
    return sendSuccess(res, { statusCode: 201, message: 'Insurance provider created', data });
  })
);

router.get(
  '/policies',
  requirePermission(PERMISSIONS.INSURANCE_READ),
  asyncHandler(async (req, res) => {
    const data = await prisma.insurancePolicy.findMany({
      where: { tenantId: req.tenantId, ...(req.query.patientId ? { patientId: req.query.patientId } : {}) },
      include: {
        provider: true,
        patient: { select: { id: true, uhid: true, firstName: true, lastName: true } },
      },
      orderBy: { validTo: 'desc' },
    });
    return sendSuccess(res, { message: 'Insurance policies loaded', data });
  })
);

router.post(
  '/policies',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE),
  validate({
    body: z.object({
      patientId: z.string().min(1),
      providerId: z.string().min(1),
      policyNumber: z.string().min(3).max(60),
      groupNumber: z.string().max(60).optional(),
      coverageLimit: z.coerce.number().positive(),
      coPayPercent: z.coerce.number().min(0).max(100).optional(),
      validFrom: z.string(),
      validTo: z.string(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const data = await prisma.insurancePolicy.create({
      data: {
        tenantId: req.tenantId,
        patientId: req.body.patientId,
        providerId: req.body.providerId,
        policyNumber: req.body.policyNumber,
        groupNumber: req.body.groupNumber || null,
        coverageLimit: req.body.coverageLimit,
        coPayPercent: req.body.coPayPercent ?? 0,
        validFrom: new Date(req.body.validFrom),
        validTo: new Date(req.body.validTo),
      },
      include: { provider: true },
    });
    return sendSuccess(res, { statusCode: 201, message: 'Insurance policy added', data });
  })
);

router.get(
  '/claims',
  requirePermission(PERMISSIONS.INSURANCE_READ),
  asyncHandler(async (req, res) => {
    const data = await prisma.insuranceClaim.findMany({
      where: { tenantId: req.tenantId },
      include: {
        patient: { select: { id: true, uhid: true, firstName: true, lastName: true } },
        policy: { include: { provider: true } },
        invoice: { select: { id: true, invoiceNumber: true, totalAmount: true, balanceDue: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, { message: 'Insurance claims loaded', data });
  })
);

router.post(
  '/claims',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE),
  validate({
    body: z.object({
      policyId: z.string().min(1),
      invoiceId: z.string().min(1),
      claimedAmount: z.coerce.number().positive(),
      notes: z.string().max(500).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const [policy, invoice] = await Promise.all([
      prisma.insurancePolicy.findFirst({ where: { id: req.body.policyId, tenantId: req.tenantId } }),
      prisma.invoice.findFirst({ where: { id: req.body.invoiceId, tenantId: req.tenantId } }),
    ]);
    if (!policy) throw new NotFoundError('Insurance policy not found');
    if (!invoice) throw new NotFoundError('Invoice not found');

    const claim = await prisma.$transaction(async (tx) => {
      const seq = await nextTenantSequence(tx, req.tenantId, `CLM_${new Date().getFullYear()}`);
      return tx.insuranceClaim.create({
        data: {
          tenantId: req.tenantId,
          claimNumber: `CLM-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`,
          policyId: policy.id,
          invoiceId: invoice.id,
          patientId: invoice.patientId,
          claimedAmount: req.body.claimedAmount,
          patientResponsibility: Math.max(0, Number(invoice.totalAmount) - Number(req.body.claimedAmount)),
          status: 'DRAFT',
          notes: req.body.notes || null,
        },
        include: { policy: { include: { provider: true } }, invoice: true },
      });
    });

    return sendSuccess(res, { statusCode: 201, message: 'Insurance claim created', data: claim });
  })
);

router.patch(
  '/claims/:id/status',
  requirePermission(PERMISSIONS.INSURANCE_MANAGE),
  validate({
    body: z.object({
      status: z.enum(INSURANCE_CLAIM_STATUSES),
      approvedAmount: z.coerce.number().min(0).optional(),
      rejectedAmount: z.coerce.number().min(0).optional(),
      notes: z.string().max(500).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const existing = await prisma.insuranceClaim.findFirst({
      where: { id: req.params.id, tenantId: req.tenantId },
      include: { invoice: true },
    });
    if (!existing) throw new NotFoundError('Insurance claim not found');

    const approved = req.body.approvedAmount ?? Number(existing.approvedAmount);
    const rejected = req.body.rejectedAmount ?? Number(existing.rejectedAmount);
    const patientResponsibility = Math.max(0, Number(existing.invoice.totalAmount) - Number(approved));

    const updated = await prisma.insuranceClaim.update({
      where: { id: existing.id },
      data: {
        status: req.body.status,
        approvedAmount: approved,
        rejectedAmount: rejected,
        patientResponsibility,
        ...(req.body.notes ? { notes: req.body.notes } : {}),
        ...(req.body.status === 'SUBMITTED' ? { submittedAt: new Date() } : {}),
        ...(req.body.status === 'SETTLED' ? { settledAt: new Date() } : {}),
      },
    });
    return sendSuccess(res, { message: 'Insurance claim status updated', data: updated });
  })
);

export default router;

import { prisma, nextTenantSequence } from '../../config/prisma.js';
import {
  NotFoundError,
  UnprocessableError,
  ForbiddenError,
  ValidationError,
  parsePagination,
} from '../../utils/errors.js';
import {
  calculateInvoiceTotals,
  calculateInvoicePaymentSummary,
  toPaise,
  ROLES,
} from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';
import { queueNotificationAndEvent, dispatchOutboxEvents } from '../../services/realtimeService.js';
import {
  createRazorpayOrder,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from '../../services/integrationsService.js';
import { generateInvoicePdf } from '../../services/pdfService.js';

export async function listInvoices(tenantId, actorUser, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const isPatientCaller = actorUser.roles.includes(ROLES.PATIENT) && actorUser.roles.length === 1;

  const where = {
    tenantId,
    ...(isPatientCaller ? { patientId: actorUser.patientId } : {}),
    ...(query.patientId && !isPatientCaller ? { patientId: query.patientId } : {}),
    ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
    ...(search
      ? {
          OR: [
            { invoiceNumber: { contains: search, mode: 'insensitive' } },
            { patient: { firstName: { contains: search, mode: 'insensitive' } } },
            { patient: { uhid: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.invoice.findMany({
      where,
      skip,
      take: limit,
      orderBy: { issuedAt: 'desc' },
      include: {
        patient: { select: { id: true, uhid: true, firstName: true, lastName: true, phone: true } },
        items: true,
        payments: { orderBy: { paidAt: 'desc' } },
        refunds: true,
      },
    }),
    prisma.invoice.count({ where }),
  ]);

  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getInvoiceById(tenantId, actorUser, id) {
  const inv = await prisma.invoice.findFirst({
    where: { id, tenantId },
    include: {
      patient: true,
      items: true,
      payments: { orderBy: { paidAt: 'desc' } },
      refunds: { orderBy: { createdAt: 'desc' } },
      claims: { include: { policy: { include: { provider: true } } } },
    },
  });
  if (!inv) throw new NotFoundError('Invoice not found');
  if (actorUser.roles.includes(ROLES.PATIENT) && actorUser.roles.length === 1 && actorUser.patientId !== inv.patientId) {
    throw new ForbiddenError('Cannot access another patient’s invoice');
  }
  return inv;
}

export async function createInvoice(tenantId, actorUserId, data) {
  const patient = await prisma.patient.findFirst({ where: { id: data.patientId, tenantId, deletedAt: null } });
  if (!patient) throw new NotFoundError('Patient not found');

  const computed = calculateInvoiceTotals(data.items, data.discountAmount || 0);
  const now = new Date();

  const invoice = await prisma.$transaction(async (tx) => {
    const seq = await nextTenantSequence(tx, tenantId, `INV_${now.getFullYear()}`);
    const invoiceNumber = `INV-${now.getFullYear()}-${String(seq).padStart(5, '0')}`;

    return tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber,
        patientId: patient.id,
        appointmentId: data.appointmentId || null,
        admissionId: data.admissionId || null,
        issuedById: actorUserId,
        subtotal: computed.subtotal,
        discountAmount: computed.discountAmount,
        taxAmount: computed.taxAmount,
        totalAmount: computed.totalAmount,
        paidAmount: 0,
        balanceDue: computed.totalAmount,
        paymentStatus: 'PENDING',
        notes: data.notes || null,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        items: {
          create: computed.items.map((i) => ({
            category: i.category || 'OTHER_SERVICES',
            serviceId: i.serviceId || null,
            description: i.description,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            discountAmount: i.discountAmount,
            taxRate: i.taxRate || 0,
            taxAmount: i.taxAmount,
            totalAmount: i.totalAmount,
          })),
        },
      },
      include: { items: true, patient: true },
    });
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'INVOICE_CREATED',
    module: 'BILLING',
    resourceType: 'Invoice',
    resourceId: invoice.id,
    metadata: { invoiceNumber: invoice.invoiceNumber, totalAmount: Number(invoice.totalAmount) },
  });

  return invoice;
}

export async function recordVerifiedPayment(
  tenantId,
  actorUserId,
  invoiceId,
  { amount, method, transactionRef = null, razorpayOrderId = null, razorpayPaymentId = null, idempotencyKey = null, notes = null }
) {
  if (Number(amount) <= 0) {
    throw new ValidationError('Payment amount must be greater than zero');
  }

  let outbox = null;
  const result = await prisma.$transaction(
    async (tx) => {
      if (idempotencyKey) {
        const existingPay = await tx.payment.findUnique({ where: { idempotencyKey } });
        if (existingPay) {
          const currentInv = await tx.invoice.findUnique({
            where: { id: existingPay.invoiceId },
            include: { payments: true, refunds: true },
          });
          return { payment: existingPay, invoice: currentInv, deduplicated: true };
        }
      }

      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, tenantId },
        include: { payments: true, refunds: true, patient: true },
      });
      if (!invoice) throw new NotFoundError('Invoice not found');

      if (toPaise(amount) > toPaise(invoice.balanceDue)) {
        throw new UnprocessableError(
          `Payment amount (INR ${amount}) exceeds outstanding invoice balance (INR ${Number(invoice.balanceDue)})`,
          'OVERPAYMENT_REJECTED'
        );
      }

      const seq = await nextTenantSequence(tx, tenantId, `REC_${new Date().getFullYear()}`);
      const receiptNumber = `REC-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;

      const payment = await tx.payment.create({
        data: {
          tenantId,
          receiptNumber,
          invoiceId: invoice.id,
          patientId: invoice.patientId,
          amount,
          method,
          status: 'CAPTURED',
          transactionRef,
          razorpayOrderId,
          razorpayPaymentId,
          idempotencyKey,
          recordedById: actorUserId,
          notes,
        },
      });

      const updatedSummary = calculateInvoicePaymentSummary(
        invoice.totalAmount,
        [...invoice.payments, payment],
        invoice.refunds
      );

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paidAmount: updatedSummary.paidAmount,
          balanceDue: updatedSummary.balanceDue,
          paymentStatus: updatedSummary.paymentStatus,
        },
        include: { payments: true, refunds: true, items: true },
      });

      const evt = await queueNotificationAndEvent(tx, {
        tenantId,
        userIds: [invoice.patient.userId],
        targetRoles: [ROLES.BILLING_STAFF, ROLES.HOSPITAL_ADMIN],
        title: 'Payment Received',
        message: `Receipt ${receiptNumber}: INR ${Number(amount).toFixed(2)} received for ${invoice.invoiceNumber}. Status: ${updatedSummary.paymentStatus}.`,
        type: 'SUCCESS',
        category: 'BILLING',
        entityType: 'Invoice',
        entityId: invoice.id,
        eventName: 'payment:received',
        payload: {
          invoiceId: invoice.id,
          paymentId: payment.id,
          receiptNumber,
          paymentStatus: updatedSummary.paymentStatus,
        },
      });
      outbox = evt.outbox;

      return { payment, invoice: updatedInvoice, deduplicated: false };
    },
    { isolationLevel: 'Serializable' }
  );

  if (outbox) await dispatchOutboxEvents(outbox);

  if (!result.deduplicated) {
    await recordAuditLog({
      tenantId,
      userId: actorUserId,
      action: 'PAYMENT_RECORDED',
      module: 'BILLING',
      resourceType: 'Payment',
      resourceId: result.payment.id,
      metadata: { invoiceId, amount, method, receiptNumber: result.payment.receiptNumber },
    });
  }

  return result;
}

export async function initiateRazorpayCheckout(tenantId, actorUser, invoiceId) {
  const invoice = await getInvoiceById(tenantId, actorUser, invoiceId);
  if (Number(invoice.balanceDue) <= 0) {
    throw new UnprocessableError('Invoice has no remaining balance due');
  }
  const amountPaise = toPaise(invoice.balanceDue);
  return createRazorpayOrder({
    amountPaise,
    receipt: invoice.invoiceNumber,
    notes: { tenantId, invoiceId: invoice.id },
  });
}

export async function verifyAndCaptureRazorpayPayment(tenantId, actorUserId, data) {
  const valid = verifyRazorpayPaymentSignature({
    orderId: data.razorpayOrderId,
    paymentId: data.razorpayPaymentId,
    signature: data.razorpaySignature,
  });
  if (!valid) {
    throw new UnprocessableError('Razorpay payment signature verification failed', 'INVALID_PAYMENT_SIGNATURE');
  }

  return recordVerifiedPayment(tenantId, actorUserId, data.invoiceId, {
    amount: data.amount,
    method: 'ONLINE',
    transactionRef: data.razorpayPaymentId,
    razorpayOrderId: data.razorpayOrderId,
    razorpayPaymentId: data.razorpayPaymentId,
    idempotencyKey: `rzp_pay_${data.razorpayPaymentId}`,
    notes: 'Verified Razorpay checkout',
  });
}

export async function processRazorpayWebhook({ rawBody, signature, payload }) {
  const valid = verifyRazorpayWebhookSignature({ rawBody, signature });
  if (!valid) {
    throw new UnprocessableError('Invalid Razorpay webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
  }

  const eventType = payload?.event;
  if (eventType !== 'payment.captured') {
    return { ignored: true, event: eventType };
  }

  const entity = payload?.payload?.payment?.entity;
  const tenantId = entity?.notes?.tenantId;
  const invoiceId = entity?.notes?.invoiceId;
  const paymentId = entity?.id;
  const orderId = entity?.order_id;
  const amount = Number(entity?.amount || 0) / 100;

  if (!tenantId || !invoiceId || !paymentId || amount <= 0) {
    throw new ValidationError('Webhook payment payload missing required invoice metadata');
  }

  return recordVerifiedPayment(tenantId, null, invoiceId, {
    amount,
    method: 'ONLINE',
    transactionRef: paymentId,
    razorpayOrderId: orderId,
    razorpayPaymentId: paymentId,
    idempotencyKey: `rzp_wh_${paymentId}`,
    notes: 'Captured via verified Razorpay webhook',
  });
}

export async function processRefund(tenantId, actorUserId, invoiceId, { paymentId, amount, reason }) {
  const result = await prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, tenantId },
      include: { payments: true, refunds: true },
    });
    if (!invoice) throw new NotFoundError('Invoice not found');

    const payment = invoice.payments.find((p) => p.id === paymentId);
    if (!payment) throw new NotFoundError('Payment record not found on this invoice');

    const alreadyRefundedOnInv = invoice.refunds.reduce((acc, r) => acc + toPaise(r.amount), 0);
    const totalCaptured = invoice.payments.reduce((acc, p) => acc + toPaise(p.amount), 0);
    if (toPaise(amount) <= 0 || toPaise(amount) > totalCaptured - alreadyRefundedOnInv) {
      throw new UnprocessableError('Refund amount exceeds refundable captured payments', 'INVALID_REFUND_AMOUNT');
    }

    const seq = await nextTenantSequence(tx, tenantId, `CN_${new Date().getFullYear()}`);
    const creditNoteNumber = `CN-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;

    const refund = await tx.refund.create({
      data: {
        tenantId,
        creditNoteNumber,
        invoiceId,
        paymentId,
        amount,
        reason,
        status: 'PROCESSED',
        processedById: actorUserId,
      },
    });

    const summary = calculateInvoicePaymentSummary(
      invoice.totalAmount,
      invoice.payments,
      [...invoice.refunds, refund]
    );

    const updatedInvoice = await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        paidAmount: summary.paidAmount,
        balanceDue: summary.balanceDue,
        paymentStatus: summary.paymentStatus,
      },
      include: { payments: true, refunds: true },
    });

    return { refund, invoice: updatedInvoice };
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'REFUND_PROCESSED',
    module: 'BILLING',
    resourceType: 'Refund',
    resourceId: result.refund.id,
    metadata: { invoiceId, amount, creditNoteNumber: result.refund.creditNoteNumber },
  });

  return result;
}

export async function renderInvoicePdf(tenantId, actorUser, invoiceId) {
  const invoice = await getInvoiceById(tenantId, actorUser, invoiceId);
  const hospital = await prisma.tenant.findUnique({ where: { id: tenantId } });
  const pdfBuffer = await generateInvoicePdf({ hospital, invoice });
  return { invoice, pdfBuffer };
}

import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './billing.service.js';

export const listInvoices = asyncHandler(async (req, res) => {
  const result = await service.listInvoices(req.tenantId, req.user, req.query);
  return sendSuccess(res, { message: 'Invoices loaded', data: result.items, meta: result.meta });
});

export const getInvoice = asyncHandler(async (req, res) => {
  const data = await service.getInvoiceById(req.tenantId, req.user, req.params.id);
  return sendSuccess(res, { message: 'Invoice details loaded', data });
});

export const createInvoice = asyncHandler(async (req, res) => {
  const data = await service.createInvoice(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Invoice generated', data });
});

export const recordPayment = asyncHandler(async (req, res) => {
  const data = await service.recordVerifiedPayment(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Payment recorded successfully', data });
});

export const createRazorpayOrder = asyncHandler(async (req, res) => {
  const data = await service.initiateRazorpayCheckout(req.tenantId, req.user, req.params.id);
  return sendSuccess(res, { message: 'Razorpay checkout status', data });
});

export const verifyRazorpay = asyncHandler(async (req, res) => {
  const data = await service.verifyAndCaptureRazorpayPayment(req.tenantId, req.user.id, {
    ...req.body,
    invoiceId: req.params.id,
  });
  return sendSuccess(res, { statusCode: 201, message: 'Online payment verified and recorded', data });
});

export const razorpayWebhook = asyncHandler(async (req, res) => {
  const rawBody = req.rawBody || JSON.stringify(req.body);
  const signature = req.headers['x-razorpay-signature'];
  const data = await service.processRazorpayWebhook({ rawBody, signature, payload: req.body });
  return sendSuccess(res, { message: 'Webhook processed', data });
});

export const refund = asyncHandler(async (req, res) => {
  const data = await service.processRefund(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Refund processed and credit note issued', data });
});

export const downloadPdf = asyncHandler(async (req, res) => {
  const { invoice, pdfBuffer } = await service.renderInvoicePdf(req.tenantId, req.user, req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${invoice.invoiceNumber}.pdf"`);
  return res.send(pdfBuffer);
});

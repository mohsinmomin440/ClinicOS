import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './laboratory.service.js';

export const listTests = asyncHandler(async (req, res) => {
  const data = await service.listLabTests(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Lab test catalog loaded', data });
});

export const createTest = asyncHandler(async (req, res) => {
  const data = await service.createLabTest(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Lab test created', data });
});

export const updateTest = asyncHandler(async (req, res) => {
  const data = await service.updateLabTest(req.tenantId, req.params.id, req.body);
  return sendSuccess(res, { message: 'Lab test updated', data });
});

export const listOrders = asyncHandler(async (req, res) => {
  const result = await service.listLabOrders(req.tenantId, req.user, req.query);
  return sendSuccess(res, { message: 'Lab orders loaded', data: result.items, meta: result.meta });
});

export const createOrder = asyncHandler(async (req, res) => {
  const data = await service.createLabOrder(req.tenantId, req.user, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Laboratory order created', data });
});

export const collectSample = asyncHandler(async (req, res) => {
  const data = await service.collectSample(req.tenantId, req.user.id, req.params.id, req.body.notes);
  return sendSuccess(res, { message: 'Sample collected', data });
});

export const enterResults = asyncHandler(async (req, res) => {
  const data = await service.enterLabResults(req.tenantId, req.user.id, req.params.id, req.body.results);
  return sendSuccess(res, { message: 'Results submitted for verification', data });
});

export const verifyOrder = asyncHandler(async (req, res) => {
  const data = await service.verifyLabOrder(req.tenantId, req.user.id, req.params.id, req.body.summaryNotes);
  return sendSuccess(res, { message: 'Laboratory report verified and published', data });
});

export const amendResult = asyncHandler(async (req, res) => {
  const data = await service.amendLabResult(req.tenantId, req.user.id, req.params.resultId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Lab result amendment recorded', data });
});

export const downloadReportPdf = asyncHandler(async (req, res) => {
  const { order, pdfBuffer } = await service.renderVerifiedLabReportPdf(req.tenantId, req.user, req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${order.report.reportNumber}.pdf"`);
  return res.send(pdfBuffer);
});

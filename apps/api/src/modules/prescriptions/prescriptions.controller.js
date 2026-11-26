import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './prescriptions.service.js';

export const list = asyncHandler(async (req, res) => {
  const result = await service.listPrescriptions(req.tenantId, req.user, req.query);
  return sendSuccess(res, { message: 'Prescriptions loaded', data: result.items, meta: result.meta });
});

export const getById = asyncHandler(async (req, res) => {
  const data = await service.getPrescriptionById(req.tenantId, req.user, req.params.id);
  return sendSuccess(res, { message: 'Prescription loaded', data });
});

export const create = asyncHandler(async (req, res) => {
  const data = await service.createPrescription(req.tenantId, req.user, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Prescription saved', data });
});

export const sign = asyncHandler(async (req, res) => {
  const data = await service.signPrescription(req.tenantId, req.user, req.params.id);
  return sendSuccess(res, { message: 'Prescription digitally signed', data });
});

export const amend = asyncHandler(async (req, res) => {
  const data = await service.amendPrescription(req.tenantId, req.user, req.params.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Prescription amendment recorded', data });
});

export const downloadPdf = asyncHandler(async (req, res) => {
  const { rx, pdfBuffer } = await service.renderPrescriptionPdf(req.tenantId, req.user, req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${rx.rxNumber}.pdf"`);
  return res.send(pdfBuffer);
});

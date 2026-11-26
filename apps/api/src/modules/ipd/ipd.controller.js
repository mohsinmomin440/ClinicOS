import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './ipd.service.js';

export const wardsAndBeds = asyncHandler(async (req, res) => {
  const data = await service.listWardsAndBeds(req.tenantId);
  return sendSuccess(res, { message: 'Wards and beds loaded', data });
});

export const createWard = asyncHandler(async (req, res) => {
  const data = await service.createWard(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Ward created', data });
});

export const createRoom = asyncHandler(async (req, res) => {
  const data = await service.createRoom(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Room created', data });
});

export const createBed = asyncHandler(async (req, res) => {
  const data = await service.createBed(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Bed created', data });
});

export const listAdmissions = asyncHandler(async (req, res) => {
  const result = await service.listAdmissions(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Admissions loaded', data: result.items, meta: result.meta });
});

export const getAdmission = asyncHandler(async (req, res) => {
  const data = await service.getAdmissionDetails(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Admission details loaded', data });
});

export const admit = asyncHandler(async (req, res) => {
  const data = await service.admitPatient(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Patient admitted and bed allocated', data });
});

export const transferBed = asyncHandler(async (req, res) => {
  const data = await service.transferBed(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Bed transfer completed', data });
});

export const addProgressNote = asyncHandler(async (req, res) => {
  const data = await service.addProgressNote(req.tenantId, req.user.id, req.params.id, req.body.note);
  return sendSuccess(res, { statusCode: 201, message: 'Progress note added', data });
});

export const discharge = asyncHandler(async (req, res) => {
  const data = await service.dischargePatient(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Patient discharged and bed marked CLEANING', data });
});

export const completeCleaning = asyncHandler(async (req, res) => {
  const data = await service.completeBedCleaning(req.tenantId, req.user.id, req.params.bedId);
  return sendSuccess(res, { message: 'Bed cleaning completed; bed is AVAILABLE', data });
});

export const dischargePdf = asyncHandler(async (req, res) => {
  const { admission, pdfBuffer } = await service.renderDischargePdf(req.tenantId, req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${admission.admissionNumber}-discharge.pdf"`);
  return res.send(pdfBuffer);
});

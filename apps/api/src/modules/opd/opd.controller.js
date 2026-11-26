import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './opd.service.js';

export const listVisits = asyncHandler(async (req, res) => {
  const data = await service.listOpdVisits(req.tenantId, req.query);
  return sendSuccess(res, { message: 'OPD visits loaded', data });
});

export const createWalkIn = asyncHandler(async (req, res) => {
  const data = await service.createWalkInVisit(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Walk-in visit registered and token issued', data });
});

export const recordVitals = asyncHandler(async (req, res) => {
  const data = await service.recordVitals(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Vitals recorded successfully', data });
});

export const getWorkspace = asyncHandler(async (req, res) => {
  const data = await service.getVisitWorkspace(req.tenantId, req.params.visitId);
  return sendSuccess(res, { message: 'OPD consultation workspace loaded', data });
});

export const saveConsultation = asyncHandler(async (req, res) => {
  const data = await service.saveConsultation(req.tenantId, req.user, req.params.visitId, req.body);
  return sendSuccess(res, { message: req.body.finalize ? 'Consultation finalized' : 'Consultation draft saved', data });
});

export const amendConsultation = asyncHandler(async (req, res) => {
  const data = await service.amendConsultation(req.tenantId, req.user, req.params.consultationId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Consultation amendment recorded', data });
});

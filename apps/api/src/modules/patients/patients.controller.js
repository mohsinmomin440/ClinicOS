import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { extractRequestContext } from '../../services/auditService.js';
import * as service from './patients.service.js';

export const checkDuplicates = asyncHandler(async (req, res) => {
  const data = await service.findDuplicateCandidates(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Duplicate match check completed', data });
});

export const list = asyncHandler(async (req, res) => {
  const result = await service.listPatients(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Patients retrieved', data: result.items, meta: result.meta });
});

export const register = asyncHandler(async (req, res) => {
  const data = await service.registerPatient(
    req.tenantId,
    req.user.id,
    req.body,
    extractRequestContext(req)
  );
  return sendSuccess(res, { statusCode: 201, message: 'Patient registered successfully', data });
});

export const getById = asyncHandler(async (req, res) => {
  const data = await service.getPatientProfile(req.tenantId, req.user, req.params.id);
  return sendSuccess(res, { message: 'Patient profile retrieved', data });
});

export const update = asyncHandler(async (req, res) => {
  const data = await service.updatePatient(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Patient updated successfully', data });
});

export const merge = asyncHandler(async (req, res) => {
  const data = await service.mergePatientRecords(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { message: 'Patient records merged successfully', data });
});

export const uploadDocument = asyncHandler(async (req, res) => {
  const data = await service.uploadPatientDocument(
    req.tenantId,
    req.user.id,
    req.params.id,
    req.file,
    req.body
  );
  return sendSuccess(res, { statusCode: 201, message: 'Document uploaded securely', data });
});

export const downloadDocument = asyncHandler(async (req, res) => {
  const { doc, stream } = await service.downloadPatientDocument(
    req.tenantId,
    req.user,
    req.params.documentId
  );
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(doc.originalName)}"`);
  stream.pipe(res);
});

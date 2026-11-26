import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './doctors.service.js';

export const list = asyncHandler(async (req, res) => {
  const result = await service.listDoctors(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Doctors retrieved', data: result.items, meta: result.meta });
});

export const getById = asyncHandler(async (req, res) => {
  const data = await service.getDoctorById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Doctor profile loaded', data });
});

export const create = asyncHandler(async (req, res) => {
  const data = await service.createDoctor(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Doctor profile created', data });
});

export const update = asyncHandler(async (req, res) => {
  const data = await service.updateDoctor(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Doctor profile updated', data });
});

export const replaceSchedule = asyncHandler(async (req, res) => {
  const data = await service.replaceDoctorSchedule(req.tenantId, req.params.id, req.body.schedules);
  return sendSuccess(res, { message: 'Doctor weekly schedule updated', data });
});

export const addLeave = asyncHandler(async (req, res) => {
  const data = await service.addDoctorLeave(req.tenantId, req.params.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Doctor leave recorded', data });
});

export const availableSlots = asyncHandler(async (req, res) => {
  const data = await service.getDoctorAvailableSlots(req.tenantId, req.params.id, req.query.date);
  return sendSuccess(res, { message: 'Doctor available slots calculated', data });
});

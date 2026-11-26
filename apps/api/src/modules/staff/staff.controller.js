import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './staff.service.js';

export const list = asyncHandler(async (req, res) => {
  const result = await service.listStaff(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Staff directory loaded', data: result.items, meta: result.meta });
});

export const create = asyncHandler(async (req, res) => {
  const data = await service.createStaff(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Staff profile created', data });
});

export const update = asyncHandler(async (req, res) => {
  const data = await service.updateStaff(req.tenantId, req.params.id, req.body);
  return sendSuccess(res, { message: 'Staff profile updated', data });
});

export const listShifts = asyncHandler(async (req, res) => {
  const data = await service.listShifts(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Shifts loaded', data });
});

export const createShift = asyncHandler(async (req, res) => {
  const data = await service.createShift(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Shift scheduled', data });
});

export const listAttendance = asyncHandler(async (req, res) => {
  const data = await service.listAttendance(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Attendance records loaded', data });
});

export const recordAttendance = asyncHandler(async (req, res) => {
  const data = await service.recordAttendance(req.tenantId, req.body);
  return sendSuccess(res, { message: 'Attendance recorded', data });
});

export const listLeaves = asyncHandler(async (req, res) => {
  const data = await service.listLeaves(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Leave requests loaded', data });
});

export const createLeave = asyncHandler(async (req, res) => {
  const data = await service.createLeave(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Leave request submitted', data });
});

export const reviewLeave = asyncHandler(async (req, res) => {
  const data = await service.reviewLeave(req.tenantId, req.user.id, req.params.id, req.body.status);
  return sendSuccess(res, { message: `Leave ${req.body.status.toLowerCase()}`, data });
});

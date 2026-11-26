import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './appointments.service.js';

export const list = asyncHandler(async (req, res) => {
  const result = await service.listAppointments(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Appointments loaded', data: result.items, meta: result.meta });
});

export const getById = asyncHandler(async (req, res) => {
  const data = await service.getAppointmentById(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Appointment details loaded', data });
});

export const book = asyncHandler(async (req, res) => {
  const data = await service.bookAppointment(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Appointment booked successfully', data });
});

export const reschedule = asyncHandler(async (req, res) => {
  const data = await service.rescheduleAppointment(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Appointment rescheduled successfully', data });
});

export const checkIn = asyncHandler(async (req, res) => {
  const data = await service.checkInAppointment(req.tenantId, req.user.id, req.params.id);
  return sendSuccess(res, { message: 'Patient checked in and queue token issued', data });
});

export const updateStatus = asyncHandler(async (req, res) => {
  const data = await service.updateAppointmentStatus(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Appointment status updated', data });
});

export const queue = asyncHandler(async (req, res) => {
  const data = await service.getWaitingQueue(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Waiting queue loaded', data });
});

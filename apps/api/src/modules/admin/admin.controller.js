import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './admin.service.js';

export const getSettings = asyncHandler(async (req, res) => {
  const data = await service.getHospitalSettings(req.tenantId);
  return sendSuccess(res, { message: 'Hospital settings loaded', data });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const data = await service.updateHospitalSettings(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { message: 'Hospital settings updated', data });
});

export const listUsers = asyncHandler(async (req, res) => {
  const result = await service.listUsers(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Users retrieved', data: result.items, meta: result.meta });
});

export const createUser = asyncHandler(async (req, res) => {
  const data = await service.createUserAccount(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'User created', data });
});

export const updateUser = asyncHandler(async (req, res) => {
  const data = await service.updateUserAccount(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { message: 'User updated', data });
});

export const listRoles = asyncHandler(async (req, res) => {
  const data = await service.listRolesAndPermissions(req.tenantId);
  return sendSuccess(res, { message: 'Roles and permissions loaded', data });
});

export const updateRolePermissions = asyncHandler(async (req, res) => {
  const data = await service.updateRolePermissions(
    req.tenantId,
    req.user.id,
    req.params.id,
    req.body.permissions
  );
  return sendSuccess(res, { message: 'Role permissions updated', data });
});

export const listDepartments = asyncHandler(async (req, res) => {
  const data = await service.listDepartments(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Departments loaded', data });
});

export const createDepartment = asyncHandler(async (req, res) => {
  const data = await service.createDepartment(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Department created', data });
});

export const updateDepartment = asyncHandler(async (req, res) => {
  const data = await service.updateDepartment(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Department updated', data });
});

export const listServices = asyncHandler(async (req, res) => {
  const data = await service.listServices(req.tenantId);
  return sendSuccess(res, { message: 'Services loaded', data });
});

export const createService = asyncHandler(async (req, res) => {
  const data = await service.createService(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Service created', data });
});

export const updateService = asyncHandler(async (req, res) => {
  const data = await service.updateService(req.tenantId, req.params.id, req.body);
  return sendSuccess(res, { message: 'Service updated', data });
});

export const listHolidays = asyncHandler(async (req, res) => {
  const data = await service.listHolidays(req.tenantId);
  return sendSuccess(res, { message: 'Holidays loaded', data });
});

export const createHoliday = asyncHandler(async (req, res) => {
  const data = await service.createHoliday(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Holiday added', data });
});

export const deleteHoliday = asyncHandler(async (req, res) => {
  await service.deleteHoliday(req.tenantId, req.params.id);
  return sendSuccess(res, { message: 'Holiday removed' });
});

export const listAuditLogs = asyncHandler(async (req, res) => {
  const result = await service.listAuditLogs(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Audit logs loaded', data: result.items, meta: result.meta });
});

import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS, ALL_ROLES, CHARGE_CATEGORIES } from '@clinicos/shared';
import * as controller from './admin.controller.js';

const router = Router();
router.use(authenticate);

router.get('/settings', requirePermission(PERMISSIONS.DASHBOARD_VIEW), controller.getSettings);
router.put(
  '/settings',
  requirePermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validate({
    body: z.object({
      hospitalName: z.string().min(2).max(160).optional(),
      address: z.string().max(400).optional(),
      phone: z.string().max(30).optional(),
      email: z.string().email().optional(),
      isOperational: z.boolean().optional(),
      uhidPrefix: z.string().min(2).max(8).optional(),
      defaultSlotMinutes: z.coerce.number().int().min(5).max(120).optional(),
      appointmentCancelHours: z.coerce.number().int().min(0).max(72).optional(),
      gstNumber: z.string().max(30).optional(),
      defaultTaxRate: z.coerce.number().min(0).max(28).optional(),
      invoiceTerms: z.string().max(500).optional(),
    }),
  }),
  controller.updateSettings
);

router.get('/users', requirePermission(PERMISSIONS.ADMIN_USERS_MANAGE), controller.listUsers);
router.post(
  '/users',
  requirePermission(PERMISSIONS.ADMIN_USERS_MANAGE),
  validate({
    body: z.object({
      email: z.string().email(),
      password: z.string().min(8).max(128),
      firstName: z.string().min(1).max(80),
      lastName: z.string().min(1).max(80),
      phone: z.string().max(25).optional(),
      roleNames: z.array(z.enum(ALL_ROLES)).min(1),
    }),
  }),
  controller.createUser
);
router.patch(
  '/users/:id',
  requirePermission(PERMISSIONS.ADMIN_USERS_MANAGE),
  validate({
    body: z.object({
      firstName: z.string().min(1).max(80).optional(),
      lastName: z.string().min(1).max(80).optional(),
      phone: z.string().max(25).nullable().optional(),
      isActive: z.boolean().optional(),
      roleNames: z.array(z.enum(ALL_ROLES)).min(1).optional(),
    }),
  }),
  controller.updateUser
);

router.get('/roles', requirePermission(PERMISSIONS.ADMIN_USERS_MANAGE), controller.listRoles);
router.put(
  '/roles/:id/permissions',
  requirePermission(PERMISSIONS.ADMIN_ROLES_MANAGE),
  validate({
    body: z.object({
      permissions: z.array(z.string()),
    }),
  }),
  controller.updateRolePermissions
);

router.get('/departments', controller.listDepartments);
router.post(
  '/departments',
  requirePermission(PERMISSIONS.ADMIN_DEPARTMENTS_MANAGE),
  validate({
    body: z.object({
      code: z.string().min(2).max(20),
      name: z.string().min(2).max(100),
      description: z.string().max(300).optional(),
      floor: z.string().max(40).optional(),
      phoneExt: z.string().max(20).optional(),
      isClinical: z.boolean().optional(),
    }),
  }),
  controller.createDepartment
);
router.patch(
  '/departments/:id',
  requirePermission(PERMISSIONS.ADMIN_DEPARTMENTS_MANAGE),
  controller.updateDepartment
);

router.get('/services', controller.listServices);
router.post(
  '/services',
  requirePermission(PERMISSIONS.ADMIN_SERVICES_MANAGE),
  validate({
    body: z.object({
      code: z.string().min(2).max(20),
      name: z.string().min(2).max(120),
      category: z.enum(CHARGE_CATEGORIES),
      departmentId: z.string().optional(),
      unitPrice: z.coerce.number().nonnegative(),
      taxRate: z.coerce.number().min(0).max(28).optional(),
    }),
  }),
  controller.createService
);
router.patch(
  '/services/:id',
  requirePermission(PERMISSIONS.ADMIN_SERVICES_MANAGE),
  controller.updateService
);

router.get('/holidays', controller.listHolidays);
router.post(
  '/holidays',
  requirePermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  validate({
    body: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      name: z.string().min(2).max(120),
      description: z.string().max(250).optional(),
      isFullDay: z.boolean().optional(),
    }),
  }),
  controller.createHoliday
);
router.delete(
  '/holidays/:id',
  requirePermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE),
  controller.deleteHoliday
);

router.get('/audit-logs', requirePermission(PERMISSIONS.ADMIN_AUDIT_READ), controller.listAuditLogs);

export default router;

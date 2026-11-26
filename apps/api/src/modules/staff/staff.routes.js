import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '@clinicos/shared';
import * as controller from './staff.controller.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.STAFF_READ), controller.list);
router.post(
  '/',
  requirePermission(PERMISSIONS.STAFF_MANAGE),
  validate({
    body: z.object({
      fullName: z.string().min(2).max(120),
      jobTitle: z.string().min(2).max(100),
      departmentId: z.string().optional(),
      employmentType: z.string().optional(),
      phone: z.string().max(25).optional(),
      email: z.string().email().optional(),
      emergencyPhone: z.string().max(25).optional(),
      address: z.string().max(300).optional(),
    }),
  }),
  controller.create
);
router.patch('/:id', requirePermission(PERMISSIONS.STAFF_MANAGE), controller.update);

router.get('/shifts', requirePermission(PERMISSIONS.STAFF_READ), controller.listShifts);
router.post(
  '/shifts',
  requirePermission(PERMISSIONS.STAFF_MANAGE),
  validate({
    body: z.object({
      staffId: z.string().min(1),
      shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
      endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
      shiftType: z.enum(['MORNING', 'AFTERNOON', 'NIGHT', 'GENERAL']).optional(),
      notes: z.string().max(200).optional(),
    }),
  }),
  controller.createShift
);

router.get('/attendance', requirePermission(PERMISSIONS.STAFF_READ), controller.listAttendance);
router.post(
  '/attendance',
  requirePermission(PERMISSIONS.HR_ATTENDANCE_MANAGE),
  validate({
    body: z.object({
      staffId: z.string().min(1),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      status: z.enum(['PRESENT', 'ABSENT', 'HALF_DAY', 'ON_LEAVE']),
      checkInAt: z.string().optional(),
      checkOutAt: z.string().optional(),
      notes: z.string().max(200).optional(),
    }),
  }),
  controller.recordAttendance
);

router.get('/leaves', requirePermission(PERMISSIONS.STAFF_READ), controller.listLeaves);
router.post(
  '/leaves',
  requirePermission(PERMISSIONS.STAFF_READ),
  validate({
    body: z.object({
      staffId: z.string().min(1),
      leaveType: z.string().min(2).max(50),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      reason: z.string().min(2).max(300),
    }),
  }),
  controller.createLeave
);
router.patch(
  '/leaves/:id/review',
  requirePermission(PERMISSIONS.HR_LEAVE_APPROVE),
  validate({
    body: z.object({
      status: z.enum(['APPROVED', 'REJECTED']),
    }),
  }),
  controller.reviewLeave
);

export default router;

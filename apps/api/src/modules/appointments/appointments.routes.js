import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS, APPOINTMENT_STATUSES, APPOINTMENT_TYPES } from '@clinicos/shared';
import * as controller from './appointments.controller.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission(PERMISSIONS.APPOINTMENTS_READ), controller.list);
router.get('/queue', requirePermission(PERMISSIONS.APPOINTMENTS_READ), controller.queue);
router.get('/:id', requirePermission(PERMISSIONS.APPOINTMENTS_READ), controller.getById);

router.post(
  '/',
  requirePermission(PERMISSIONS.APPOINTMENTS_CREATE),
  validate({
    body: z.object({
      patientId: z.string().min(1),
      doctorId: z.string().min(1),
      departmentId: z.string().optional(),
      scheduledStart: z.string().min(1),
      scheduledEnd: z.string().optional(),
      durationMinutes: z.coerce.number().int().min(5).max(180).optional(),
      type: z.enum(APPOINTMENT_TYPES).optional(),
      reason: z.string().max(400).optional(),
    }),
  }),
  controller.book
);

router.patch(
  '/:id/reschedule',
  requirePermission(PERMISSIONS.APPOINTMENTS_UPDATE),
  validate({
    body: z.object({
      scheduledStart: z.string().min(1),
      scheduledEnd: z.string().optional(),
    }),
  }),
  controller.reschedule
);

router.post('/:id/check-in', requirePermission(PERMISSIONS.APPOINTMENTS_CHECKIN), controller.checkIn);

router.patch(
  '/:id/status',
  requirePermission(PERMISSIONS.APPOINTMENTS_UPDATE),
  validate({
    body: z.object({
      status: z.enum(APPOINTMENT_STATUSES),
      cancellationReason: z.string().max(300).optional(),
    }),
  }),
  controller.updateStatus
);

export default router;

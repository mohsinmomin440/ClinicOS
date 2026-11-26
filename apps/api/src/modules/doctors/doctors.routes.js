import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { PERMISSIONS } from '@clinicos/shared';
import * as controller from './doctors.controller.js';

const router = Router();
router.use(authenticate);

const scheduleItemSchema = z.object({
  dayOfWeek: z.coerce.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  slotDurationMinutes: z.coerce.number().int().min(5).max(120).optional(),
  isActive: z.boolean().optional(),
});

router.get('/', controller.list);
router.get('/:id', controller.getById);
router.get('/:id/available-slots', controller.availableSlots);

router.post(
  '/',
  requirePermission(PERMISSIONS.DOCTORS_MANAGE),
  validate({
    body: z.object({
      email: z.string().email(),
      password: z.string().min(8).optional(),
      firstName: z.string().min(1).max(80),
      lastName: z.string().min(1).max(80),
      departmentId: z.string().min(1),
      doctorCode: z.string().max(20).optional(),
      specialization: z.string().min(2).max(120),
      qualification: z.string().min(2).max(160),
      registrationNo: z.string().min(2).max(60),
      experienceYears: z.coerce.number().int().min(0).max(70).optional(),
      consultationFee: z.coerce.number().nonnegative(),
      followUpFee: z.coerce.number().nonnegative().optional(),
      appointmentDuration: z.coerce.number().int().min(5).max(120).optional(),
      phone: z.string().max(25).optional(),
      bio: z.string().max(500).optional(),
      schedules: z.array(scheduleItemSchema).optional(),
    }),
  }),
  controller.create
);

router.patch(
  '/:id',
  requirePermission(PERMISSIONS.DOCTORS_MANAGE),
  controller.update
);

router.put(
  '/:id/schedules',
  requirePermission(PERMISSIONS.DOCTORS_SCHEDULE_MANAGE),
  validate({
    body: z.object({ schedules: z.array(scheduleItemSchema) }),
  }),
  controller.replaceSchedule
);

router.post(
  '/:id/leaves',
  requirePermission(PERMISSIONS.DOCTORS_SCHEDULE_MANAGE),
  validate({
    body: z.object({
      startDate: z.string(),
      endDate: z.string(),
      reason: z.string().min(2).max(300),
    }),
  }),
  controller.addLeave
);

export default router;

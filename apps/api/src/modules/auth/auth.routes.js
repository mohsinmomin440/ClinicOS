import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/auth.js';
import * as controller from './auth.controller.js';

const router = Router();

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 500 : 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication attempts. Please try again later.',
    code: 'RATE_LIMIT_EXCEEDED',
  },
});

const loginSchema = {
  body: z.object({
    email: z.string().email(),
    password: z.string().min(6),
    tenantSlug: z.string().optional(),
  }),
};

const forgotSchema = {
  body: z.object({
    email: z.string().email(),
    tenantSlug: z.string().optional(),
  }),
};

const resetSchema = {
  body: z.object({
    token: z.string().min(10),
    newPassword: z.string().min(8).max(128),
  }),
};

const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(8).max(128),
  }),
};

const preferencesSchema = {
  body: z.object({
    themePreference: z.enum(['light', 'dark']).optional(),
    firstName: z.string().min(1).max(80).optional(),
    lastName: z.string().min(1).max(80).optional(),
    phone: z.string().max(25).nullable().optional(),
  }),
};

const setupSchema = {
  body: z.object({
    hospitalName: z.string().min(2).max(160),
    legalName: z.string().max(200).optional(),
    registrationNo: z.string().max(80).optional(),
    address: z.string().max(400).optional(),
    phone: z.string().max(30).optional(),
    email: z.string().email().optional().or(z.literal('')),
    uhidPrefix: z.string().min(2).max(8).optional(),
    gstNumber: z.string().max(30).optional(),
    adminFirstName: z.string().min(1).max(80),
    adminLastName: z.string().min(1).max(80),
    adminEmail: z.string().email(),
    adminPassword: z.string().min(8).max(128),
    includeStandardDepartments: z.boolean().optional(),
  }),
};

router.get('/setup-status', controller.setupStatus);
router.post('/setup', validate(setupSchema), controller.setupHospital);
router.post('/login', authRateLimiter, validate(loginSchema), controller.login);
router.post('/refresh', controller.refresh);
router.post('/logout', controller.logout);
router.post('/forgot-password', authRateLimiter, validate(forgotSchema), controller.forgotPassword);
router.post('/reset-password', authRateLimiter, validate(resetSchema), controller.resetPassword);

router.get('/me', authenticate, controller.me);
router.patch('/preferences', authenticate, validate(preferencesSchema), controller.updatePreferences);
router.post('/change-password', authenticate, validate(changePasswordSchema), controller.changePassword);
router.get('/sessions', authenticate, controller.sessions);
router.delete('/sessions/:id', authenticate, controller.revokeSession);

export default router;

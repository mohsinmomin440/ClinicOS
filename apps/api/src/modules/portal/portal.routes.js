import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma.js';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { asyncHandler, sendSuccess, ForbiddenError, NotFoundError } from '../../utils/errors.js';
import { PERMISSIONS, APPOINTMENT_TYPES } from '@clinicos/shared';
import * as apptService from '../appointments/appointments.service.js';

const router = Router();
router.use(authenticate, requirePermission(PERMISSIONS.PORTAL_ACCESS));

function assertSelfPatient(req) {
  if (!req.user.patientId) {
    throw new ForbiddenError('No patient record is linked to this portal account', 'PATIENT_PROFILE_UNLINKED');
  }
  return req.user.patientId;
}

router.get(
  '/summary',
  asyncHandler(async (req, res) => {
    const patientId = assertSelfPatient(req);
    const [patient, upcomingAppointments, prescriptionsCount, verifiedReportsCount, invoices] = await Promise.all([
      prisma.patient.findFirst({
        where: { id: patientId, tenantId: req.tenantId },
        include: { consents: { orderBy: { grantedAt: 'desc' } } },
      }),
      prisma.appointment.findMany({
        where: { tenantId: req.tenantId, patientId, scheduledStart: { gte: new Date() }, status: { not: 'CANCELLED' } },
        include: {
          doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
          department: { select: { name: true } },
        },
        orderBy: { scheduledStart: 'asc' },
        take: 5,
      }),
      prisma.prescription.count({ where: { tenantId: req.tenantId, patientId, status: { not: 'DRAFT' } } }),
      prisma.labOrder.count({ where: { tenantId: req.tenantId, patientId, status: 'VERIFIED' } }),
      prisma.invoice.findMany({
        where: { tenantId: req.tenantId, patientId },
        orderBy: { issuedAt: 'desc' },
        take: 10,
      }),
    ]);

    const outstandingBalance = invoices.reduce((acc, i) => acc + Number(i.balanceDue), 0);

    return sendSuccess(res, {
      message: 'Patient portal summary loaded',
      data: {
        patient,
        upcomingAppointments,
        prescriptionsCount,
        verifiedReportsCount,
        outstandingBalance,
      },
    });
  })
);

router.get(
  '/appointments',
  asyncHandler(async (req, res) => {
    const patientId = assertSelfPatient(req);
    const data = await prisma.appointment.findMany({
      where: { tenantId: req.tenantId, patientId },
      include: {
        doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
        department: { select: { name: true } },
        queueToken: true,
      },
      orderBy: { scheduledStart: 'desc' },
    });
    return sendSuccess(res, { message: 'My appointments loaded', data });
  })
);

router.post(
  '/appointments',
  validate({
    body: z.object({
      doctorId: z.string().min(1),
      scheduledStart: z.string().min(1),
      type: z.enum(APPOINTMENT_TYPES).optional(),
      reason: z.string().max(400).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const patientId = assertSelfPatient(req);
    const data = await apptService.bookAppointment(req.tenantId, req.user.id, {
      ...req.body,
      patientId,
      status: 'CONFIRMED',
    });
    return sendSuccess(res, { statusCode: 201, message: 'Appointment booked', data });
  })
);

router.post(
  '/appointments/:id/cancel',
  asyncHandler(async (req, res) => {
    const patientId = assertSelfPatient(req);
    const existing = await prisma.appointment.findFirst({
      where: { id: req.params.id, tenantId: req.tenantId, patientId },
    });
    if (!existing) throw new NotFoundError('Appointment not found');
    const data = await apptService.updateAppointmentStatus(req.tenantId, req.user.id, existing.id, {
      status: 'CANCELLED',
      cancellationReason: req.body?.reason || 'Cancelled by patient via portal',
    });
    return sendSuccess(res, { message: 'Appointment cancelled', data });
  })
);

router.get(
  '/prescriptions',
  asyncHandler(async (req, res) => {
    const patientId = assertSelfPatient(req);
    const data = await prisma.prescription.findMany({
      where: { tenantId: req.tenantId, patientId, status: { not: 'DRAFT' } },
      include: {
        doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
        items: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, { message: 'My prescriptions loaded', data });
  })
);

router.get(
  '/lab-reports',
  asyncHandler(async (req, res) => {
    const patientId = assertSelfPatient(req);
    // Strict security rule: Only VERIFIED reports & verified results are exposed to patients
    const data = await prisma.labOrder.findMany({
      where: { tenantId: req.tenantId, patientId, status: 'VERIFIED' },
      include: {
        doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
        items: { include: { result: true } },
        report: true,
      },
      orderBy: { orderedAt: 'desc' },
    });
    return sendSuccess(res, { message: 'Verified laboratory reports loaded', data });
  })
);

router.get(
  '/invoices',
  asyncHandler(async (req, res) => {
    const patientId = assertSelfPatient(req);
    const data = await prisma.invoice.findMany({
      where: { tenantId: req.tenantId, patientId },
      include: { items: true, payments: true, refunds: true },
      orderBy: { issuedAt: 'desc' },
    });
    return sendSuccess(res, { message: 'My invoices loaded', data });
  })
);

router.get(
  '/documents',
  asyncHandler(async (req, res) => {
    const patientId = assertSelfPatient(req);
    const data = await prisma.patientDocument.findMany({
      where: { tenantId: req.tenantId, patientId },
      select: {
        id: true,
        documentType: true,
        title: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, { message: 'My medical documents loaded', data });
  })
);

export default router;

import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { PERMISSIONS } from '@clinicos/shared';

const router = Router();
router.use(authenticate);

function getDayBounds(dateInput) {
  const d = dateInput ? new Date(dateInput) : new Date();
  const dateStr = Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
  return {
    dateStr,
    start: new Date(`${dateStr}T00:00:00.000`),
    end: new Date(`${dateStr}T23:59:59.999`),
  };
}

router.get(
  '/search',
  requirePermission(PERMISSIONS.DASHBOARD_VIEW),
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return sendSuccess(res, { message: 'Search results', data: { patients: [], doctors: [], appointments: [] } });
    }
    const [patients, doctors, appointments] = await Promise.all([
      prisma.patient.findMany({
        where: {
          tenantId: req.tenantId,
          deletedAt: null,
          OR: [
            { uhid: { contains: q, mode: 'insensitive' } },
            { firstName: { contains: q, mode: 'insensitive' } },
            { lastName: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, uhid: true, firstName: true, lastName: true, phone: true },
        take: 6,
      }),
      prisma.doctor.findMany({
        where: {
          tenantId: req.tenantId,
          OR: [
            { doctorCode: { contains: q, mode: 'insensitive' } },
            { specialization: { contains: q, mode: 'insensitive' } },
            { user: { firstName: { contains: q, mode: 'insensitive' } } },
            { user: { lastName: { contains: q, mode: 'insensitive' } } },
          ],
        },
        include: {
          user: { select: { firstName: true, lastName: true } },
          department: { select: { name: true } },
        },
        take: 6,
      }),
      prisma.appointment.findMany({
        where: {
          tenantId: req.tenantId,
          OR: [
            { appointmentNo: { contains: q, mode: 'insensitive' } },
            { patient: { firstName: { contains: q, mode: 'insensitive' } } },
          ],
        },
        include: {
          patient: { select: { firstName: true, lastName: true, uhid: true } },
        },
        take: 6,
      }),
    ]);

    return sendSuccess(res, {
      message: 'Global search completed',
      data: { patients, doctors, appointments },
    });
  })
);

router.get(
  '/overview',
  requirePermission(PERMISSIONS.DASHBOARD_VIEW),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId;
    const { start, end } = getDayBounds(req.query.date);
    const range = String(req.query.range || '1M');
    const daysMap = { '1W': 7, '1M': 30, '3M': 90, '1Y': 365 };
    const lookbackDays = daysMap[range] || 30;
    const rangeStart = new Date(Date.now() - lookbackDays * 86400000);
    const expirySoon = new Date(Date.now() + 30 * 86400000);

    const [
      tenant,
      totalPatients,
      todayAppointmentsCount,
      totalBeds,
      availableBeds,
      occupiedBeds,
      activeAdmissions,
      revenueAggregate,
      todayRevenueAgg,
      pendingInvoicesCount,
      pendingLabOrdersCount,
      expiringBatchesCount,
      upcomingAppointments,
      departments,
      trendAppointments,
      trendPatients,
    ] = await Promise.all([
      prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true, isOperational: true, address: true } }),
      prisma.patient.count({ where: { tenantId, deletedAt: null, mergedIntoId: null } }),
      prisma.appointment.count({
        where: { tenantId, scheduledStart: { gte: start, lte: end }, status: { not: 'CANCELLED' } },
      }),
      prisma.bed.count({ where: { tenantId } }),
      prisma.bed.count({ where: { tenantId, status: 'AVAILABLE' } }),
      prisma.bed.count({ where: { tenantId, status: 'OCCUPIED' } }),
      prisma.admission.count({ where: { tenantId, status: { not: 'DISCHARGED' } } }),
      prisma.payment.aggregate({
        where: { tenantId, status: 'CAPTURED' },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: { tenantId, status: 'CAPTURED', paidAt: { gte: start, lte: end } },
        _sum: { amount: true },
      }),
      prisma.invoice.count({ where: { tenantId, paymentStatus: { in: ['PENDING', 'PARTIALLY_PAID'] } } }),
      prisma.labOrder.count({ where: { tenantId, status: { notIn: ['VERIFIED', 'CANCELLED'] } } }),
      prisma.medicineBatch.count({
        where: { tenantId, isActive: true, quantityAvailable: { gt: 0 }, expiryDate: { lte: expirySoon } },
      }),
      prisma.appointment.findMany({
        where: { tenantId, scheduledStart: { gte: start }, status: { in: ['REQUESTED', 'CONFIRMED', 'CHECKED_IN', 'WAITING'] } },
        include: {
          patient: { select: { id: true, uhid: true, firstName: true, lastName: true } },
          doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
        },
        orderBy: { scheduledStart: 'asc' },
        take: 6,
      }),
      prisma.department.findMany({
        where: { tenantId, isActive: true },
        include: { _count: { select: { appointments: true, doctors: true } } },
        orderBy: { name: 'asc' },
      }),
      prisma.appointment.findMany({
        where: { tenantId, scheduledStart: { gte: rangeStart } },
        select: { scheduledStart: true },
        orderBy: { scheduledStart: 'asc' },
      }),
      prisma.patient.findMany({
        where: { tenantId, registeredAt: { gte: rangeStart } },
        select: { registeredAt: true },
      }),
    ]);

    // Build real bucketed Patient Analytics series from persisted appointments & registrations
    const buckets = new Map();
    const bucketStepDays = lookbackDays <= 7 ? 1 : lookbackDays <= 30 ? 3 : lookbackDays <= 90 ? 7 : 30;
    const nowMs = Date.now();
    for (let d = lookbackDays; d >= 0; d -= bucketStepDays) {
      const dt = new Date(nowMs - d * 86400000);
      const key = dt.toISOString().slice(0, 10);
      const label = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      buckets.set(key, { date: key, label, patients: 0, appointments: 0 });
    }

    const bucketKeys = Array.from(buckets.keys());
    const assignBucket = (dateVal, field) => {
      const iso = new Date(dateVal).toISOString().slice(0, 10);
      let targetKey = bucketKeys[0];
      for (const k of bucketKeys) {
        if (k <= iso) targetKey = k;
      }
      if (targetKey && buckets.has(targetKey)) {
        buckets.get(targetKey)[field] += 1;
      }
    };

    trendAppointments.forEach((a) => assignBucket(a.scheduledStart, 'appointments'));
    trendPatients.forEach((p) => assignBucket(p.registeredAt, 'patients'));

    const analyticsSeries = Array.from(buckets.values()).map((b) => ({
      ...b,
      totalEncounters: b.patients + b.appointments,
    }));

    return sendSuccess(res, {
      message: 'Dashboard overview loaded',
      data: {
        kpis: {
          totalPatients,
          todayAppointments: todayAppointmentsCount,
          availableBeds,
          totalBeds,
          occupiedBeds,
          activeAdmissions,
          totalRevenue: Number(revenueAggregate._sum.amount || 0),
          todayRevenue: Number(todayRevenueAgg._sum.amount || 0),
          pendingInvoices: pendingInvoicesCount,
          pendingLabOrders: pendingLabOrdersCount,
          pharmacyAlerts: expiringBatchesCount,
        },
        analyticsSeries,
        upcomingAppointments,
        departmentWorkload: departments.map((d) => ({
          id: d.id,
          name: d.name,
          appointments: d._count.appointments,
          doctors: d._count.doctors,
        })),
        hospitalOverview: {
          name: tenant?.name || 'City Care Multispeciality Hospital',
          address: tenant?.address || '',
          isOperational: tenant?.isOperational ?? true,
        },
      },
    });
  })
);

router.get(
  '/role/:roleKey',
  requirePermission(PERMISSIONS.DASHBOARD_VIEW),
  asyncHandler(async (req, res) => {
    const tenantId = req.tenantId;
    const { start, end } = getDayBounds(req.query.date);
    const key = req.params.roleKey.toLowerCase();

    if (key === 'doctor') {
      const doctorFilter = req.user.doctorId ? { doctorId: req.user.doctorId } : {};
      const [todayAppointments, waitingQueue, inProgress, completedToday, pendingVerificationLabs, upcomingFollowUps] =
        await Promise.all([
          prisma.appointment.count({ where: { tenantId, ...doctorFilter, scheduledStart: { gte: start, lte: end } } }),
          prisma.queueToken.findMany({
            where: { tenantId, ...doctorFilter, status: 'WAITING' },
            include: { patientVisit: { include: { patient: true } }, appointment: { include: { patient: true } } },
            orderBy: { tokenNumber: 'asc' },
          }),
          prisma.patientVisit.findFirst({
            where: { tenantId, ...doctorFilter, status: 'IN_CONSULTATION' },
            include: { patient: true },
          }),
          prisma.appointment.count({
            where: { tenantId, ...doctorFilter, status: 'COMPLETED', completedAt: { gte: start, lte: end } },
          }),
          prisma.labOrder.count({
            where: { tenantId, ...doctorFilter, status: { in: ['RESULT_ENTERED', 'UNDER_REVIEW'] } },
          }),
          prisma.consultation.findMany({
            where: { tenantId, ...doctorFilter, followUpDate: { gte: start } },
            include: { patient: { select: { id: true, uhid: true, firstName: true, lastName: true } } },
            orderBy: { followUpDate: 'asc' },
            take: 10,
          }),
        ]);
      return sendSuccess(res, {
        message: 'Doctor dashboard loaded',
        data: { todayAppointments, waitingQueue, currentConsultation: inProgress, completedToday, pendingVerificationLabs, upcomingFollowUps },
      });
    }

    if (key === 'lab') {
      const [newOrders, pendingSamples, processingTests, awaitingVerification, verifiedReports] = await Promise.all([
        prisma.labOrder.count({ where: { tenantId, status: 'ORDERED' } }),
        prisma.labOrder.count({ where: { tenantId, status: { in: ['ORDERED', 'SAMPLE_PENDING'] } } }),
        prisma.labOrder.count({ where: { tenantId, status: { in: ['COLLECTED', 'PROCESSING'] } } }),
        prisma.labOrder.count({ where: { tenantId, status: { in: ['RESULT_ENTERED', 'UNDER_REVIEW'] } } }),
        prisma.labOrder.count({ where: { tenantId, status: 'VERIFIED' } }),
      ]);
      return sendSuccess(res, {
        message: 'Laboratory dashboard loaded',
        data: { newOrders, pendingSamples, processingTests, awaitingVerification, verifiedReports },
      });
    }

    if (key === 'pharmacy') {
      const soon = new Date(Date.now() + 45 * 86400000);
      const [pendingPrescriptions, expiringBatches, medicines, todaySales] = await Promise.all([
        prisma.prescription.count({ where: { tenantId, status: { in: ['SIGNED', 'PARTIALLY_DISPENSED'] } } }),
        prisma.medicineBatch.count({ where: { tenantId, isActive: true, quantityAvailable: { gt: 0 }, expiryDate: { lte: soon } } }),
        prisma.medicine.findMany({ where: { tenantId, isActive: true }, include: { batches: { where: { isActive: true } } } }),
        prisma.pharmacyDispensing.aggregate({ where: { tenantId, dispensedAt: { gte: start, lte: end } }, _sum: { totalAmount: true } }),
      ]);
      const lowStockCount = medicines.filter((m) => {
        const qty = m.batches.reduce((a, b) => a + b.quantityAvailable, 0);
        return qty <= m.reorderLevel;
      }).length;
      return sendSuccess(res, {
        message: 'Pharmacy dashboard loaded',
        data: { pendingPrescriptions, expiringBatches, lowStockCount, todaySales: Number(todaySales._sum.totalAmount || 0) },
      });
    }

    if (key === 'billing') {
      const [todayCollections, outstandingAgg, pendingCount, refundsCount] = await Promise.all([
        prisma.payment.aggregate({ where: { tenantId, status: 'CAPTURED', paidAt: { gte: start, lte: end } }, _sum: { amount: true } }),
        prisma.invoice.aggregate({ where: { tenantId, paymentStatus: { in: ['PENDING', 'PARTIALLY_PAID'] } }, _sum: { balanceDue: true } }),
        prisma.invoice.count({ where: { tenantId, paymentStatus: { in: ['PENDING', 'PARTIALLY_PAID'] } } }),
        prisma.refund.count({ where: { tenantId } }),
      ]);
      return sendSuccess(res, {
        message: 'Billing dashboard loaded',
        data: {
          todayCollections: Number(todayCollections._sum.amount || 0),
          outstandingTotal: Number(outstandingAgg._sum.balanceDue || 0),
          pendingInvoices: pendingCount,
          refundsCount,
        },
      });
    }

    // Reception / default operational view
    const [todayAppointments, waitingTokens, activeDoctors, recentPatients] = await Promise.all([
      prisma.appointment.count({ where: { tenantId, scheduledStart: { gte: start, lte: end } } }),
      prisma.queueToken.count({ where: { tenantId, status: 'WAITING' } }),
      prisma.doctor.count({ where: { tenantId, isActive: true } }),
      prisma.patient.count({ where: { tenantId, registeredAt: { gte: start, lte: end } } }),
    ]);
    return sendSuccess(res, {
      message: 'Reception dashboard loaded',
      data: { todayAppointments, waitingTokens, activeDoctors, todayRegistrations: recentPatients },
    });
  })
);

export default router;

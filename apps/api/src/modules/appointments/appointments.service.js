import { prisma, nextTenantSequence } from '../../config/prisma.js';
import {
  NotFoundError,
  ConflictError,
  ValidationError,
  UnprocessableError,
  parsePagination,
} from '../../utils/errors.js';
import { parseTimeToMinutes, ROLES } from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';
import { queueNotificationAndEvent, dispatchOutboxEvents } from '../../services/realtimeService.js';

function getLocalHHMM(date) {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

async function validateSlotAvailability(tx, { tenantId, doctorId, scheduledStart, scheduledEnd, excludeAppointmentId = null }) {
  if (scheduledEnd <= scheduledStart) {
    throw new ValidationError('Appointment end time must be after start time');
  }

  const dateOnlyStr = scheduledStart.toISOString().slice(0, 10);
  const holiday = await tx.hospitalHoliday.findFirst({
    where: { tenantId, date: new Date(dateOnlyStr), isFullDay: true },
  });
  if (holiday) {
    throw new UnprocessableError(
      `Hospital is closed on ${dateOnlyStr} (${holiday.name})`,
      'HOSPITAL_HOLIDAY_CONFLICT'
    );
  }

  const dayOfWeek = scheduledStart.getDay();
  const schedules = await tx.doctorSchedule.findMany({
    where: { tenantId, doctorId, dayOfWeek, isActive: true },
  });

  const reqStartMin = parseTimeToMinutes(getLocalHHMM(scheduledStart));
  const reqEndMin = parseTimeToMinutes(getLocalHHMM(scheduledEnd));

  const withinSchedule = schedules.some((s) => {
    const sStart = parseTimeToMinutes(s.startTime);
    const sEnd = parseTimeToMinutes(s.endTime);
    return reqStartMin >= sStart && reqEndMin <= sEnd;
  });

  if (!withinSchedule) {
    throw new ConflictError(
      'Selected appointment time is outside the doctor’s working hours',
      'OUTSIDE_DOCTOR_SCHEDULE'
    );
  }

  const overlappingLeave = await tx.doctorLeave.findFirst({
    where: {
      tenantId,
      doctorId,
      status: 'APPROVED',
      startDate: { lt: scheduledEnd },
      endDate: { gt: scheduledStart },
    },
  });
  if (overlappingLeave) {
    throw new ConflictError('Doctor is on approved leave during the selected slot', 'DOCTOR_ON_LEAVE');
  }

  const conflict = await tx.appointment.findFirst({
    where: {
      tenantId,
      doctorId,
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
      status: { notIn: ['CANCELLED', 'NO_SHOW'] },
      scheduledStart: { lt: scheduledEnd },
      scheduledEnd: { gt: scheduledStart },
    },
  });

  if (conflict) {
    throw new ConflictError(
      'Selected appointment slot is already booked',
      'APPOINTMENT_SLOT_CONFLICT'
    );
  }
}

export async function listAppointments(tenantId, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const where = {
    tenantId,
    ...(query.doctorId ? { doctorId: query.doctorId } : {}),
    ...(query.patientId ? { patientId: query.patientId } : {}),
    ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.date
      ? {
          scheduledStart: {
            gte: new Date(`${query.date}T00:00:00.000`),
            lte: new Date(`${query.date}T23:59:59.999`),
          },
        }
      : {}),
    ...(query.from && query.to
      ? {
          scheduledStart: {
            gte: new Date(query.from),
            lte: new Date(query.to),
          },
        }
      : {}),
    ...(search
      ? {
          OR: [
            { appointmentNo: { contains: search, mode: 'insensitive' } },
            { patient: { firstName: { contains: search, mode: 'insensitive' } } },
            { patient: { lastName: { contains: search, mode: 'insensitive' } } },
            { patient: { uhid: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.appointment.findMany({
      where,
      skip,
      take: limit,
      orderBy: { scheduledStart: 'asc' },
      include: {
        patient: { select: { id: true, uhid: true, firstName: true, lastName: true, phone: true } },
        doctor: {
          include: {
            user: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        department: { select: { id: true, name: true } },
        queueToken: true,
        visit: { select: { id: true, visitNo: true, status: true } },
      },
    }),
    prisma.appointment.count({ where }),
  ]);

  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getAppointmentById(tenantId, id) {
  const appt = await prisma.appointment.findFirst({
    where: { id, tenantId },
    include: {
      patient: true,
      doctor: { include: { user: { select: { id: true, firstName: true, lastName: true } }, department: true } },
      department: true,
      queueToken: true,
      visit: { include: { consultation: true, vitals: true } },
      prescriptions: true,
      invoices: true,
    },
  });
  if (!appt) throw new NotFoundError('Appointment not found');
  return appt;
}

export async function bookAppointment(tenantId, actorUserId, data) {
  const scheduledStart = new Date(data.scheduledStart);
  if (Number.isNaN(scheduledStart.getTime())) {
    throw new ValidationError('Invalid scheduledStart timestamp');
  }

  let outbox = null;
  const appointment = await prisma.$transaction(
    async (tx) => {
      const [patient, doctor] = await Promise.all([
        tx.patient.findFirst({ where: { id: data.patientId, tenantId, deletedAt: null } }),
        tx.doctor.findFirst({
          where: { id: data.doctorId, tenantId, isActive: true },
          include: { user: { select: { id: true, firstName: true, lastName: true } } },
        }),
      ]);

      if (!patient) throw new NotFoundError('Patient not found');
      if (!doctor) throw new NotFoundError('Active doctor not found');

      const durationMs = (data.durationMinutes || doctor.appointmentDuration || 15) * 60000;
      const scheduledEnd = data.scheduledEnd ? new Date(data.scheduledEnd) : new Date(scheduledStart.getTime() + durationMs);

      await validateSlotAvailability(tx, {
        tenantId,
        doctorId: doctor.id,
        scheduledStart,
        scheduledEnd,
      });

      const seq = await nextTenantSequence(tx, tenantId, `APT_${new Date().getFullYear()}`);
      const appointmentNo = `APT-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
      const fee = data.type === 'FOLLOW_UP' ? doctor.followUpFee : doctor.consultationFee;

      const created = await tx.appointment.create({
        data: {
          tenantId,
          appointmentNo,
          patientId: patient.id,
          doctorId: doctor.id,
          departmentId: data.departmentId || doctor.departmentId,
          bookedById: actorUserId,
          scheduledStart,
          scheduledEnd,
          type: data.type || 'CONSULTATION',
          status: data.status || 'CONFIRMED',
          consultationFee: fee,
          reason: data.reason || null,
        },
        include: {
          patient: { select: { id: true, uhid: true, firstName: true, lastName: true, userId: true } },
          doctor: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
          department: { select: { id: true, name: true } },
        },
      });

      const evt = await queueNotificationAndEvent(tx, {
        tenantId,
        userIds: [doctor.user.id, patient.userId],
        targetRoles: [ROLES.RECEPTIONIST],
        title: 'New Appointment Scheduled',
        message: `${patient.firstName} ${patient.lastName} booked with Dr. ${doctor.user.firstName} ${doctor.user.lastName} (${appointmentNo}).`,
        type: 'INFO',
        category: 'APPOINTMENT',
        entityType: 'Appointment',
        entityId: created.id,
        eventName: 'appointment:booked',
        payload: { appointmentId: created.id, appointmentNo, doctorId: doctor.id },
      });
      outbox = evt.outbox;

      return created;
    },
    { isolationLevel: 'Serializable' }
  );

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'APPOINTMENT_BOOKED',
    module: 'APPOINTMENTS',
    resourceType: 'Appointment',
    resourceId: appointment.id,
    metadata: { appointmentNo: appointment.appointmentNo },
  });

  return appointment;
}

export async function rescheduleAppointment(tenantId, actorUserId, id, { scheduledStart, scheduledEnd }) {
  const newStart = new Date(scheduledStart);
  let outbox = null;

  const updated = await prisma.$transaction(
    async (tx) => {
      const appt = await tx.appointment.findFirst({
        where: { id, tenantId },
        include: {
          patient: true,
          doctor: { include: { user: true } },
        },
      });
      if (!appt) throw new NotFoundError('Appointment not found');
      if (['COMPLETED', 'CANCELLED'].includes(appt.status)) {
        throw new UnprocessableError(`Cannot reschedule an appointment in status ${appt.status}`);
      }

      const durationMs = appt.doctor.appointmentDuration * 60000;
      const newEnd = scheduledEnd ? new Date(scheduledEnd) : new Date(newStart.getTime() + durationMs);

      await validateSlotAvailability(tx, {
        tenantId,
        doctorId: appt.doctorId,
        scheduledStart: newStart,
        scheduledEnd: newEnd,
        excludeAppointmentId: appt.id,
      });

      const res = await tx.appointment.update({
        where: { id },
        data: {
          scheduledStart: newStart,
          scheduledEnd: newEnd,
          status: 'CONFIRMED',
        },
      });

      const evt = await queueNotificationAndEvent(tx, {
        tenantId,
        userIds: [appt.doctor.userId, appt.patient.userId],
        title: 'Appointment Rescheduled',
        message: `${appt.appointmentNo} moved to ${newStart.toLocaleString('en-IN')}.`,
        category: 'APPOINTMENT',
        entityType: 'Appointment',
        entityId: id,
        eventName: 'appointment:rescheduled',
        payload: { appointmentId: id },
      });
      outbox = evt.outbox;
      return res;
    },
    { isolationLevel: 'Serializable' }
  );

  await dispatchOutboxEvents(outbox);
  return updated;
}

export async function checkInAppointment(tenantId, actorUserId, id) {
  let outbox = null;
  const result = await prisma.$transaction(async (tx) => {
    const appt = await tx.appointment.findFirst({
      where: { id, tenantId },
      include: {
        patient: true,
        doctor: { include: { user: true } },
      },
    });
    if (!appt) throw new NotFoundError('Appointment not found');
    if (!['REQUESTED', 'CONFIRMED'].includes(appt.status)) {
      throw new UnprocessableError(`Cannot check in appointment in status ${appt.status}`);
    }

    const today = new Date();
    const dateKey = today.toISOString().slice(0, 10);
    const tokenDate = new Date(dateKey);

    const tokenSeq = await nextTenantSequence(tx, tenantId, `TOKEN_${appt.doctorId}_${dateKey}`);
    const visitSeq = await nextTenantSequence(tx, tenantId, `VIS_${today.getFullYear()}`);
    const tokenCode = `OPD-${String(tokenSeq).padStart(3, '0')}`;
    const visitNo = `VIS-${today.getFullYear()}-${String(visitSeq).padStart(5, '0')}`;

    const updatedAppt = await tx.appointment.update({
      where: { id },
      data: {
        status: 'WAITING',
        checkedInAt: new Date(),
      },
    });

    const visit = await tx.patientVisit.create({
      data: {
        tenantId,
        visitNo,
        patientId: appt.patientId,
        doctorId: appt.doctorId,
        departmentId: appt.departmentId,
        appointmentId: appt.id,
        visitType: appt.type === 'FOLLOW_UP' ? 'FOLLOW_UP' : 'OPD',
        status: 'CHECKED_IN',
      },
    });

    const queueToken = await tx.queueToken.create({
      data: {
        tenantId,
        appointmentId: appt.id,
        patientVisitId: visit.id,
        doctorId: appt.doctorId,
        departmentId: appt.departmentId,
        tokenDate,
        tokenNumber: tokenSeq,
        tokenCode,
        status: 'WAITING',
      },
    });

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      userIds: [appt.doctor.userId],
      targetRoles: [ROLES.NURSE, ROLES.RECEPTIONIST],
      title: 'Patient Checked In',
      message: `${appt.patient.firstName} ${appt.patient.lastName} checked in (Token ${tokenCode}).`,
      type: 'INFO',
      category: 'QUEUE',
      entityType: 'QueueToken',
      entityId: queueToken.id,
      eventName: 'queue:updated',
      payload: { doctorId: appt.doctorId, tokenCode, appointmentId: appt.id, visitId: visit.id },
    });
    outbox = evt.outbox;

    return { appointment: updatedAppt, visit, queueToken };
  });

  await dispatchOutboxEvents(outbox);
  return result;
}

export async function updateAppointmentStatus(tenantId, actorUserId, id, { status, cancellationReason }) {
  let outbox = null;
  const updated = await prisma.$transaction(async (tx) => {
    const appt = await tx.appointment.findFirst({
      where: { id, tenantId },
      include: { patient: true, doctor: { include: { user: true } }, queueToken: true, visit: true },
    });
    if (!appt) throw new NotFoundError('Appointment not found');

    const updateData = {
      status,
      ...(status === 'CANCELLED' ? { cancellationReason: cancellationReason || 'Cancelled' } : {}),
      ...(status === 'IN_PROGRESS' && !appt.startedAt ? { startedAt: new Date() } : {}),
      ...(status === 'COMPLETED' ? { completedAt: new Date() } : {}),
    };

    const res = await tx.appointment.update({ where: { id }, data: updateData });

    if (appt.queueToken) {
      const qStatus =
        status === 'IN_PROGRESS'
          ? 'IN_CONSULTATION'
          : status === 'COMPLETED'
            ? 'COMPLETED'
            : status === 'CANCELLED' || status === 'NO_SHOW'
              ? 'SKIPPED'
              : null;
      if (qStatus) {
        await tx.queueToken.update({
          where: { id: appt.queueToken.id },
          data: {
            status: qStatus,
            ...(qStatus === 'IN_CONSULTATION' ? { calledAt: new Date() } : {}),
            ...(qStatus === 'COMPLETED' ? { completedAt: new Date() } : {}),
          },
        });
      }
    }

    if (appt.visit && status === 'IN_PROGRESS') {
      await tx.patientVisit.update({ where: { id: appt.visit.id }, data: { status: 'IN_CONSULTATION' } });
    } else if (appt.visit && status === 'COMPLETED') {
      await tx.patientVisit.update({
        where: { id: appt.visit.id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
    }

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      userIds: [appt.doctor.userId, appt.patient.userId],
      targetRoles: [ROLES.RECEPTIONIST],
      title: `Appointment ${status.replace('_', ' ')}`,
      message: `${appt.appointmentNo} (${appt.patient.firstName} ${appt.patient.lastName}) marked ${status}.`,
      category: 'APPOINTMENT',
      entityType: 'Appointment',
      entityId: id,
      eventName: 'appointment:status_changed',
      payload: { appointmentId: id, status, doctorId: appt.doctorId },
    });
    outbox = evt.outbox;
    return res;
  });

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: `APPOINTMENT_${status}`,
    module: 'APPOINTMENTS',
    resourceType: 'Appointment',
    resourceId: id,
  });

  return updated;
}

export async function getWaitingQueue(tenantId, query) {
  const dateStr = query.date || new Date().toISOString().slice(0, 10);
  return prisma.queueToken.findMany({
    where: {
      tenantId,
      tokenDate: new Date(dateStr),
      ...(query.doctorId ? { doctorId: query.doctorId } : {}),
      ...(query.status ? { status: query.status } : {}),
    },
    include: {
      appointment: {
        include: {
          patient: { select: { id: true, uhid: true, firstName: true, lastName: true, phone: true } },
        },
      },
      patientVisit: {
        include: {
          patient: { select: { id: true, uhid: true, firstName: true, lastName: true, phone: true } },
        },
      },
      doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
      department: { select: { id: true, name: true } },
    },
    orderBy: [{ tokenNumber: 'asc' }],
  });
}

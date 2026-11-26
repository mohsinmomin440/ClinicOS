import bcrypt from 'bcryptjs';
import { prisma, nextTenantSequence } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { NotFoundError, ConflictError, ValidationError } from '../../utils/errors.js';
import { parsePagination } from '../../utils/errors.js';
import { generateAvailableSlots, ROLES } from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';

export async function listDoctors(tenantId, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const where = {
    tenantId,
    ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    ...(query.activeOnly === 'true' ? { isActive: true } : {}),
    ...(search
      ? {
          OR: [
            { doctorCode: { contains: search, mode: 'insensitive' } },
            { specialization: { contains: search, mode: 'insensitive' } },
            { user: { firstName: { contains: search, mode: 'insensitive' } } },
            { user: { lastName: { contains: search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.doctor.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, avatarUrl: true, isActive: true } },
        department: { select: { id: true, code: true, name: true } },
        schedules: { orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] },
      },
    }),
    prisma.doctor.count({ where }),
  ]);

  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function getDoctorById(tenantId, id) {
  const doctor = await prisma.doctor.findFirst({
    where: { id, tenantId },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true, avatarUrl: true, isActive: true } },
      department: true,
      schedules: { orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }] },
      leaves: { orderBy: { startDate: 'desc' }, take: 20 },
      _count: { select: { appointments: true, consultations: true, prescriptions: true } },
    },
  });
  if (!doctor) throw new NotFoundError('Doctor profile not found');
  return doctor;
}

export async function createDoctor(tenantId, actorUserId, data) {
  const email = data.email.trim().toLowerCase();
  const existingEmail = await prisma.user.findUnique({ where: { tenantId_email: { tenantId, email } } });
  if (existingEmail) {
    throw new ConflictError('A user with this email already exists', 'EMAIL_EXISTS');
  }

  const dept = await prisma.department.findFirst({ where: { id: data.departmentId, tenantId } });
  if (!dept) throw new NotFoundError('Department not found');

  const doctorRole = await prisma.role.findUnique({ where: { tenantId_name: { tenantId, name: ROLES.DOCTOR } } });
  if (!doctorRole) throw new NotFoundError('DOCTOR role is not initialized');

  const passwordHash = await bcrypt.hash(data.password || 'Doctor@2026!', env.BCRYPT_ROUNDS);

  const created = await prisma.$transaction(async (tx) => {
    const seq = await nextTenantSequence(tx, tenantId, 'DOCTOR_CODE');
    const doctorCode = data.doctorCode || `DOC-${String(100 + seq)}`;

    const user = await tx.user.create({
      data: {
        tenantId,
        email,
        passwordHash,
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone || null,
        isActive: true,
      },
    });
    await tx.userRole.create({ data: { userId: user.id, roleId: doctorRole.id } });

    const doctor = await tx.doctor.create({
      data: {
        tenantId,
        userId: user.id,
        departmentId: data.departmentId,
        doctorCode,
        specialization: data.specialization,
        qualification: data.qualification,
        registrationNo: data.registrationNo,
        experienceYears: data.experienceYears ?? 1,
        consultationFee: data.consultationFee,
        followUpFee: data.followUpFee ?? 0,
        appointmentDuration: data.appointmentDuration ?? 15,
        phone: data.phone || null,
        bio: data.bio || null,
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
        department: true,
      },
    });

    const schedules = data.schedules?.length
      ? data.schedules
      : [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
          dayOfWeek,
          startTime: '09:00',
          endTime: '17:00',
          slotDurationMinutes: doctor.appointmentDuration,
          isActive: true,
        }));

    for (const s of schedules) {
      await tx.doctorSchedule.create({
        data: {
          tenantId,
          doctorId: doctor.id,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          slotDurationMinutes: s.slotDurationMinutes ?? doctor.appointmentDuration,
          isActive: s.isActive ?? true,
        },
      });
    }

    return doctor;
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'DOCTOR_CREATED',
    module: 'DOCTORS',
    resourceType: 'Doctor',
    resourceId: created.id,
  });

  return created;
}

export async function updateDoctor(tenantId, actorUserId, id, data) {
  const existing = await prisma.doctor.findFirst({ where: { id, tenantId } });
  if (!existing) throw new NotFoundError('Doctor not found');

  const updated = await prisma.$transaction(async (tx) => {
    if (data.firstName || data.lastName || data.phone !== undefined || data.isActive !== undefined) {
      await tx.user.update({
        where: { id: existing.userId },
        data: {
          ...(data.firstName ? { firstName: data.firstName } : {}),
          ...(data.lastName ? { lastName: data.lastName } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        },
      });
    }

    return tx.doctor.update({
      where: { id },
      data: {
        ...(data.departmentId ? { departmentId: data.departmentId } : {}),
        ...(data.specialization ? { specialization: data.specialization } : {}),
        ...(data.qualification ? { qualification: data.qualification } : {}),
        ...(data.registrationNo ? { registrationNo: data.registrationNo } : {}),
        ...(data.experienceYears !== undefined ? { experienceYears: data.experienceYears } : {}),
        ...(data.consultationFee !== undefined ? { consultationFee: data.consultationFee } : {}),
        ...(data.followUpFee !== undefined ? { followUpFee: data.followUpFee } : {}),
        ...(data.appointmentDuration !== undefined ? { appointmentDuration: data.appointmentDuration } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.bio !== undefined ? { bio: data.bio } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true, isActive: true } },
        department: true,
        schedules: true,
      },
    });
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'DOCTOR_UPDATED',
    module: 'DOCTORS',
    resourceType: 'Doctor',
    resourceId: id,
  });

  return updated;
}

export async function replaceDoctorSchedule(tenantId, doctorId, schedules) {
  const doctor = await prisma.doctor.findFirst({ where: { id: doctorId, tenantId } });
  if (!doctor) throw new NotFoundError('Doctor not found');

  return prisma.$transaction(async (tx) => {
    await tx.doctorSchedule.deleteMany({ where: { doctorId, tenantId } });
    for (const s of schedules) {
      await tx.doctorSchedule.create({
        data: {
          tenantId,
          doctorId,
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          slotDurationMinutes: s.slotDurationMinutes ?? doctor.appointmentDuration,
          isActive: s.isActive ?? true,
        },
      });
    }
    return tx.doctorSchedule.findMany({
      where: { doctorId, tenantId },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  });
}

export async function addDoctorLeave(tenantId, doctorId, data) {
  const doctor = await prisma.doctor.findFirst({ where: { id: doctorId, tenantId } });
  if (!doctor) throw new NotFoundError('Doctor not found');

  const startDate = new Date(data.startDate);
  const endDate = new Date(data.endDate);
  if (endDate <= startDate) {
    throw new ValidationError('Leave end date must be after start date');
  }

  return prisma.doctorLeave.create({
    data: {
      tenantId,
      doctorId,
      startDate,
      endDate,
      reason: data.reason,
      status: 'APPROVED',
    },
  });
}

export async function getDoctorAvailableSlots(tenantId, doctorId, dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) {
    throw new ValidationError('date query parameter must be YYYY-MM-DD');
  }

  const doctor = await prisma.doctor.findFirst({ where: { id: doctorId, tenantId, isActive: true } });
  if (!doctor) throw new NotFoundError('Active doctor not found');

  const dayDate = new Date(`${dateStr}T00:00:00`);
  const dayStart = new Date(`${dateStr}T00:00:00.000`);
  const dayEnd = new Date(`${dateStr}T23:59:59.999`);
  const dayOfWeek = dayDate.getDay();

  const [holiday, schedules, leaves, existingAppointments] = await Promise.all([
    prisma.hospitalHoliday.findFirst({
      where: { tenantId, date: new Date(dateStr), isFullDay: true },
    }),
    prisma.doctorSchedule.findMany({
      where: { tenantId, doctorId, dayOfWeek, isActive: true },
    }),
    prisma.doctorLeave.findMany({
      where: {
        tenantId,
        doctorId,
        status: 'APPROVED',
        startDate: { lte: dayEnd },
        endDate: { gte: dayStart },
      },
    }),
    prisma.appointment.findMany({
      where: {
        tenantId,
        doctorId,
        scheduledStart: { gte: dayStart, lte: dayEnd },
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
      },
      select: { scheduledStart: true, scheduledEnd: true, status: true },
    }),
  ]);

  const slots = generateAvailableSlots({
    schedules,
    durationMinutes: doctor.appointmentDuration,
    existingAppointments,
    leaves,
    isHoliday: Boolean(holiday),
    dateStr,
  });

  return {
    doctorId,
    date: dateStr,
    isHoliday: Boolean(holiday),
    holidayName: holiday?.name || null,
    slots,
  };
}

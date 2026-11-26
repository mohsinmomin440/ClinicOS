import { prisma, nextTenantSequence } from '../../config/prisma.js';
import { NotFoundError, parsePagination } from '../../utils/errors.js';
import { recordAuditLog } from '../../services/auditService.js';

export async function listStaff(tenantId, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const where = {
    tenantId,
    ...(query.departmentId ? { departmentId: query.departmentId } : {}),
    ...(search
      ? {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' } },
            { employeeCode: { contains: search, mode: 'insensitive' } },
            { jobTitle: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.staff.findMany({
      where,
      skip,
      take: limit,
      orderBy: { fullName: 'asc' },
      include: {
        department: { select: { id: true, name: true, code: true } },
        user: { select: { id: true, email: true, isActive: true } },
      },
    }),
    prisma.staff.count({ where }),
  ]);

  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function createStaff(tenantId, actorUserId, data) {
  const created = await prisma.$transaction(async (tx) => {
    const seq = await nextTenantSequence(tx, tenantId, 'EMP_CODE');
    const employeeCode = data.employeeCode || `EMP-${String(300 + seq)}`;
    return tx.staff.create({
      data: {
        tenantId,
        employeeCode,
        fullName: data.fullName,
        jobTitle: data.jobTitle,
        departmentId: data.departmentId || null,
        employmentType: data.employmentType || 'FULL_TIME',
        phone: data.phone || null,
        email: data.email || null,
        emergencyPhone: data.emergencyPhone || null,
        address: data.address || null,
      },
      include: { department: true },
    });
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'STAFF_CREATED',
    module: 'STAFF',
    resourceType: 'Staff',
    resourceId: created.id,
  });

  return created;
}

export async function updateStaff(tenantId, id, data) {
  const existing = await prisma.staff.findFirst({ where: { id, tenantId } });
  if (!existing) throw new NotFoundError('Staff member not found');
  return prisma.staff.update({ where: { id }, data });
}

export async function listShifts(tenantId, query) {
  return prisma.staffShift.findMany({
    where: {
      tenantId,
      ...(query.staffId ? { staffId: query.staffId } : {}),
    },
    include: { staff: { select: { id: true, fullName: true, employeeCode: true, jobTitle: true } } },
    orderBy: [{ shiftDate: 'desc' }, { startTime: 'asc' }],
    take: 100,
  });
}

export async function createShift(tenantId, data) {
  const staff = await prisma.staff.findFirst({ where: { id: data.staffId, tenantId } });
  if (!staff) throw new NotFoundError('Staff member not found');
  return prisma.staffShift.create({
    data: {
      tenantId,
      staffId: data.staffId,
      shiftDate: new Date(data.shiftDate),
      startTime: data.startTime,
      endTime: data.endTime,
      shiftType: data.shiftType || 'MORNING',
      notes: data.notes || null,
    },
    include: { staff: { select: { id: true, fullName: true, employeeCode: true } } },
  });
}

export async function listAttendance(tenantId, query) {
  return prisma.staffAttendance.findMany({
    where: {
      tenantId,
      ...(query.staffId ? { staffId: query.staffId } : {}),
    },
    include: { staff: { select: { id: true, fullName: true, employeeCode: true, jobTitle: true } } },
    orderBy: { date: 'desc' },
    take: 100,
  });
}

export async function recordAttendance(tenantId, data) {
  const staff = await prisma.staff.findFirst({ where: { id: data.staffId, tenantId } });
  if (!staff) throw new NotFoundError('Staff member not found');
  const dateObj = new Date(data.date);
  return prisma.staffAttendance.upsert({
    where: { staffId_date: { staffId: data.staffId, date: dateObj } },
    update: {
      status: data.status || 'PRESENT',
      checkInAt: data.checkInAt ? new Date(data.checkInAt) : undefined,
      checkOutAt: data.checkOutAt ? new Date(data.checkOutAt) : undefined,
      notes: data.notes,
    },
    create: {
      tenantId,
      staffId: data.staffId,
      date: dateObj,
      status: data.status || 'PRESENT',
      checkInAt: data.checkInAt ? new Date(data.checkInAt) : new Date(),
      checkOutAt: data.checkOutAt ? new Date(data.checkOutAt) : null,
      notes: data.notes || null,
    },
  });
}

export async function listLeaves(tenantId, query) {
  return prisma.staffLeave.findMany({
    where: {
      tenantId,
      ...(query.status ? { status: query.status } : {}),
    },
    include: { staff: { select: { id: true, fullName: true, employeeCode: true, jobTitle: true } } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
}

export async function createLeave(tenantId, data) {
  const staff = await prisma.staff.findFirst({ where: { id: data.staffId, tenantId } });
  if (!staff) throw new NotFoundError('Staff member not found');
  return prisma.staffLeave.create({
    data: {
      tenantId,
      staffId: data.staffId,
      leaveType: data.leaveType,
      startDate: new Date(data.startDate),
      endDate: new Date(data.endDate),
      reason: data.reason,
      status: 'PENDING',
    },
  });
}

export async function reviewLeave(tenantId, actorUserId, id, status) {
  const leave = await prisma.staffLeave.findFirst({ where: { id, tenantId } });
  if (!leave) throw new NotFoundError('Leave request not found');
  return prisma.staffLeave.update({
    where: { id },
    data: {
      status,
      approvedById: actorUserId,
      reviewedAt: new Date(),
    },
  });
}

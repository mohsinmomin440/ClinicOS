import bcrypt from 'bcryptjs';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import { NotFoundError, ConflictError, ForbiddenError } from '../../utils/errors.js';
import { parsePagination } from '../../utils/errors.js';
import { recordAuditLog } from '../../services/auditService.js';
import { ROLES } from '@clinicos/shared';

export async function getHospitalSettings(tenantId) {
  const [tenant, settings] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId } }),
    prisma.hospitalSettings.findUnique({ where: { tenantId } }),
  ]);
  return { tenant, settings };
}

export async function updateHospitalSettings(tenantId, userId, body) {
  const { hospitalName, address, phone, email, isOperational, ...settingsData } = body;
  const result = await prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.update({
      where: { id: tenantId },
      data: {
        ...(hospitalName ? { name: hospitalName } : {}),
        ...(address !== undefined ? { address } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(email !== undefined ? { email } : {}),
        ...(isOperational !== undefined ? { isOperational } : {}),
      },
    });
    const settings = await tx.hospitalSettings.upsert({
      where: { tenantId },
      update: settingsData,
      create: { tenantId, ...settingsData },
    });
    return { tenant, settings };
  });

  await recordAuditLog({
    tenantId,
    userId,
    action: 'HOSPITAL_SETTINGS_UPDATED',
    module: 'ADMIN',
    resourceType: 'HospitalSettings',
    resourceId: result.settings.id,
    metadata: body,
  });

  return result;
}

export async function listUsers(tenantId, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const where = {
    tenantId,
    deletedAt: null,
    ...(search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        roles: { include: { role: { select: { id: true, name: true, displayName: true } } } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return {
    items: items.map((u) => ({
      ...u,
      roles: u.roles.map((r) => r.role),
    })),
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function createUserAccount(tenantId, actorUserId, data) {
  const email = data.email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { tenantId_email: { tenantId, email } },
  });
  if (existing) {
    throw new ConflictError('A user with this email already exists in the hospital', 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(data.password, env.BCRYPT_ROUNDS);
  const roles = await prisma.role.findMany({
    where: { tenantId, name: { in: data.roleNames } },
  });
  if (roles.length !== data.roleNames.length) {
    throw new NotFoundError('One or more specified roles do not exist', 'ROLE_NOT_FOUND');
  }

  const created = await prisma.$transaction(async (tx) => {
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
    for (const role of roles) {
      await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
    }
    return user;
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'USER_CREATED',
    module: 'ADMIN',
    resourceType: 'User',
    resourceId: created.id,
    metadata: { email, roles: data.roleNames },
  });

  return {
    id: created.id,
    email: created.email,
    firstName: created.firstName,
    lastName: created.lastName,
    phone: created.phone,
    isActive: created.isActive,
    roles: roles.map((r) => ({ id: r.id, name: r.name, displayName: r.displayName })),
  };
}

export async function updateUserAccount(tenantId, actorUserId, targetUserId, data) {
  const existing = await prisma.user.findFirst({
    where: { id: targetUserId, tenantId, deletedAt: null },
  });
  if (!existing) throw new NotFoundError('User not found');

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: targetUserId },
      data: {
        ...(data.firstName ? { firstName: data.firstName } : {}),
        ...(data.lastName ? { lastName: data.lastName } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
      },
    });
    if (data.isActive === false) {
      await tx.refreshToken.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    if (Array.isArray(data.roleNames)) {
      const roles = await tx.role.findMany({
        where: { tenantId, name: { in: data.roleNames } },
      });
      await tx.userRole.deleteMany({ where: { userId: targetUserId } });
      for (const role of roles) {
        await tx.userRole.create({ data: { userId: targetUserId, roleId: role.id } });
      }
    }
    return user;
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: data.roleNames ? 'USER_ROLES_UPDATED' : 'USER_UPDATED',
    module: 'ADMIN',
    resourceType: 'User',
    resourceId: targetUserId,
    metadata: { isActive: data.isActive, roleNames: data.roleNames },
  });

  return {
    id: updated.id,
    email: updated.email,
    firstName: updated.firstName,
    lastName: updated.lastName,
    isActive: updated.isActive,
  };
}

export async function listRolesAndPermissions(tenantId) {
  const [roles, permissions] = await Promise.all([
    prisma.role.findMany({
      where: { tenantId },
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
      orderBy: { name: 'asc' },
    }),
    prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { action: 'asc' }] }),
  ]);

  return {
    roles: roles.map((r) => ({
      id: r.id,
      name: r.name,
      displayName: r.displayName,
      description: r.description,
      isSystem: r.isSystem,
      userCount: r._count.users,
      permissions: r.permissions.map((rp) => rp.permission.code),
    })),
    permissions,
  };
}

export async function updateRolePermissions(tenantId, actorUserId, roleId, permissionCodes) {
  const role = await prisma.role.findFirst({ where: { id: roleId, tenantId } });
  if (!role) throw new NotFoundError('Role not found');
  if (role.name === ROLES.SUPER_ADMIN) {
    throw new ForbiddenError('Cannot strip permissions from SUPER_ADMIN', 'IMMUTABLE_SYSTEM_ROLE');
  }

  const perms = await prisma.permission.findMany({
    where: { code: { in: permissionCodes } },
  });

  await prisma.$transaction(async (tx) => {
    await tx.rolePermission.deleteMany({ where: { roleId } });
    for (const p of perms) {
      await tx.rolePermission.create({ data: { roleId, permissionId: p.id } });
    }
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'ROLE_PERMISSIONS_UPDATED',
    module: 'ADMIN',
    resourceType: 'Role',
    resourceId: roleId,
    metadata: { roleName: role.name, count: perms.length },
  });

  return { roleId, permissions: perms.map((p) => p.code) };
}

export async function listDepartments(tenantId, query = {}) {
  const onlyActive = query.activeOnly === 'true';
  return prisma.department.findMany({
    where: { tenantId, ...(onlyActive ? { isActive: true } : {}) },
    include: { _count: { select: { doctors: true, staff: true } } },
    orderBy: { name: 'asc' },
  });
}

export async function createDepartment(tenantId, actorUserId, data) {
  const dept = await prisma.department.create({
    data: { tenantId, ...data },
  });
  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'DEPARTMENT_CREATED',
    module: 'ADMIN',
    resourceType: 'Department',
    resourceId: dept.id,
  });
  return dept;
}

export async function updateDepartment(tenantId, actorUserId, id, data) {
  const existing = await prisma.department.findFirst({ where: { id, tenantId } });
  if (!existing) throw new NotFoundError('Department not found');
  const updated = await prisma.department.update({ where: { id }, data });
  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'DEPARTMENT_UPDATED',
    module: 'ADMIN',
    resourceType: 'Department',
    resourceId: id,
  });
  return updated;
}

export async function listServices(tenantId) {
  return prisma.service.findMany({
    where: { tenantId },
    include: { department: { select: { id: true, name: true } } },
    orderBy: { name: 'asc' },
  });
}

export async function createService(tenantId, data) {
  return prisma.service.create({ data: { tenantId, ...data } });
}

export async function updateService(tenantId, id, data) {
  const existing = await prisma.service.findFirst({ where: { id, tenantId } });
  if (!existing) throw new NotFoundError('Service not found');
  return prisma.service.update({ where: { id }, data });
}

export async function listHolidays(tenantId) {
  return prisma.hospitalHoliday.findMany({
    where: { tenantId },
    orderBy: { date: 'asc' },
  });
}

export async function createHoliday(tenantId, data) {
  return prisma.hospitalHoliday.create({
    data: {
      tenantId,
      date: new Date(data.date),
      name: data.name,
      description: data.description || null,
      isFullDay: data.isFullDay ?? true,
    },
  });
}

export async function deleteHoliday(tenantId, id) {
  const existing = await prisma.hospitalHoliday.findFirst({ where: { id, tenantId } });
  if (!existing) throw new NotFoundError('Holiday not found');
  await prisma.hospitalHoliday.delete({ where: { id } });
}

export async function listAuditLogs(tenantId, query) {
  const { page, limit, skip } = parsePagination(query);
  const where = {
    tenantId,
    ...(query.module ? { module: query.module } : {}),
    ...(query.userId ? { userId: query.userId } : {}),
    ...(query.action ? { action: { contains: query.action, mode: 'insensitive' } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);
  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

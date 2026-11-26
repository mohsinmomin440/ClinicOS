import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { UnauthorizedError, ForbiddenError } from '../utils/errors.js';
import { hasPermission, hasAnyPermission, ROLES } from '@clinicos/shared';

export async function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization;
    const queryToken = typeof req.query?.token === 'string' ? req.query.token : null;
    const rawToken = header?.startsWith('Bearer ') ? header.slice(7).trim() : queryToken;

    if (!rawToken) {
      throw new UnauthorizedError('Access token missing', 'TOKEN_MISSING');
    }

    const decoded = jwt.verify(rawToken, env.JWT_ACCESS_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
        doctorProfile: { select: { id: true, departmentId: true, doctorCode: true } },
        patientProfile: { select: { id: true, uhid: true } },
        staffProfile: { select: { id: true, departmentId: true, employeeCode: true } },
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedError('Account is inactive or no longer exists', 'USER_INACTIVE');
    }

    if (user.tenantId !== decoded.tenantId) {
      throw new ForbiddenError('Cross-tenant token mismatch', 'TENANT_MISMATCH');
    }

    const roleNames = user.roles.map((ur) => ur.role.name);
    const permissionSet = new Set();
    for (const ur of user.roles) {
      for (const rp of ur.role.permissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    req.user = {
      id: user.id,
      tenantId: user.tenantId,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      themePreference: user.themePreference,
      roles: roleNames,
      permissions: Array.from(permissionSet),
      doctorId: user.doctorProfile?.id || null,
      patientId: user.patientProfile?.id || null,
      staffId: user.staffProfile?.id || null,
      sessionId: decoded.sessionId || null,
    };
    req.tenantId = user.tenantId;

    next();
  } catch (err) {
    next(err);
  }
}

export function requirePermission(requiredPermission) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }
    if (!hasPermission(req.user.permissions, requiredPermission)) {
      return next(
        new ForbiddenError(
          `Missing required permission: ${Array.isArray(requiredPermission) ? requiredPermission.join(', ') : requiredPermission}`,
          'PERMISSION_DENIED'
        )
      );
    }
    return next();
  };
}

export function requireAnyPermission(permissions = []) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }
    if (!hasAnyPermission(req.user.permissions, permissions)) {
      return next(
        new ForbiddenError(
          `Missing any required permission: ${permissions.join(', ')}`,
          'PERMISSION_DENIED'
        )
      );
    }
    return next();
  };
}

export function requireRoles(allowedRoles = []) {
  return (req, _res, next) => {
    if (!req.user) return next(new UnauthorizedError());
    const matches = req.user.roles.some((r) => allowedRoles.includes(r));
    if (!matches) {
      return next(new ForbiddenError('Role is not authorized for this resource', 'ROLE_DENIED'));
    }
    return next();
  };
}

export function isStaffOrSelfPatient(req, targetPatientId) {
  if (!req.user) return false;
  if (req.user.roles.includes(ROLES.PATIENT) && req.user.roles.length === 1) {
    return req.user.patientId === targetPatientId;
  }
  return true;
}

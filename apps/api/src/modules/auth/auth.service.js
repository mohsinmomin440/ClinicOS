import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import {
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { recordAuditLog } from '../../services/auditService.js';
import { sendTransactionalEmail } from '../../services/integrationsService.js';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MINUTES = 15;

function hashToken(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function generateAccessToken(user, roles, sessionId) {
  return jwt.sign(
    {
      sub: user.id,
      tenantId: user.tenantId,
      roles,
      sessionId,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN }
  );
}

function formatUserPayload(user) {
  const roles = user.roles.map((ur) => ur.role.name);
  const permSet = new Set();
  for (const ur of user.roles) {
    for (const rp of ur.role.permissions) {
      permSet.add(rp.permission.code);
    }
  }
  return {
    id: user.id,
    tenantId: user.tenantId,
    tenantName: user.tenant?.name || null,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    themePreference: user.themePreference,
    roles,
    permissions: Array.from(permSet),
    doctorId: user.doctorProfile?.id || null,
    patientId: user.patientProfile?.id || null,
    staffId: user.staffProfile?.id || null,
  };
}

async function fetchUserWithAuthContext(where) {
  return prisma.user.findFirst({
    where: { ...where, deletedAt: null },
    include: {
      tenant: { select: { id: true, name: true, slug: true, isActive: true } },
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
      doctorProfile: { select: { id: true, doctorCode: true, specialization: true } },
      patientProfile: { select: { id: true, uhid: true } },
      staffProfile: { select: { id: true, employeeCode: true } },
    },
  });
}

export async function loginUser({ email, password, tenantSlug, ipAddress, userAgent }) {
  const normalizedEmail = email.trim().toLowerCase();
  const tenant = tenantSlug
    ? await prisma.tenant.findUnique({ where: { slug: tenantSlug } })
    : await prisma.tenant.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });

  if (!tenant || !tenant.isActive) {
    throw new UnauthorizedError('Hospital tenant not found or inactive', 'TENANT_UNAVAILABLE');
  }

  const user = await fetchUserWithAuthContext({
    tenantId: tenant.id,
    email: normalizedEmail,
  });

  if (!user) {
    await recordAuditLog({
      tenantId: tenant.id,
      action: 'LOGIN_FAILED_UNKNOWN_USER',
      module: 'AUTH',
      resourceType: 'User',
      ipAddress,
      userAgent,
      metadata: { email: normalizedEmail },
    });
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  if (!user.isActive) {
    throw new ForbiddenError('Account has been deactivated. Contact hospital administrator.', 'ACCOUNT_INACTIVE');
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new ForbiddenError(
      `Account temporarily locked due to repeated failed attempts. Try again after ${user.lockedUntil.toISOString()}`,
      'ACCOUNT_LOCKED'
    );
  }

  const passwordValid = await bcrypt.compare(password, user.passwordHash);
  if (!passwordValid) {
    const nextAttempts = user.failedLoginAttempts + 1;
    const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil: shouldLock ? new Date(Date.now() + LOCK_DURATION_MINUTES * 60000) : null,
      },
    });
    await recordAuditLog({
      tenantId: tenant.id,
      userId: user.id,
      action: shouldLock ? 'LOGIN_LOCKED' : 'LOGIN_FAILED',
      module: 'AUTH',
      resourceType: 'User',
      resourceId: user.id,
      ipAddress,
      userAgent,
      metadata: { attempts: nextAttempts },
    });
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  // Successful login: reset counters & issue rotating refresh token
  const rawRefreshToken = crypto.randomBytes(48).toString('hex');
  const familyId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 86400000);

  const [, sessionRecord] = await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    }),
    prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawRefreshToken),
        familyId,
        ipAddress,
        userAgent: userAgent?.slice(0, 255) || null,
        expiresAt,
      },
    }),
  ]);

  const userData = formatUserPayload(user);
  const accessToken = generateAccessToken(user, userData.roles, sessionRecord.id);

  await recordAuditLog({
    tenantId: tenant.id,
    userId: user.id,
    action: 'LOGIN_SUCCESS',
    module: 'AUTH',
    resourceType: 'User',
    resourceId: user.id,
    ipAddress,
    userAgent,
  });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    expiresAt,
    user: userData,
  };
}

export async function rotateRefreshToken({ rawRefreshToken, ipAddress, userAgent }) {
  if (!rawRefreshToken) {
    throw new UnauthorizedError('Refresh token missing', 'REFRESH_TOKEN_MISSING');
  }
  const tokenHash = hashToken(rawRefreshToken);
  const existing = await prisma.refreshToken.findUnique({
    where: { tokenHash },
  });

  if (!existing) {
    throw new UnauthorizedError('Invalid refresh token', 'REFRESH_TOKEN_INVALID');
  }

  // Reuse detection: if token was already revoked, revoke entire family!
  if (existing.revokedAt) {
    await prisma.refreshToken.updateMany({
      where: { familyId: existing.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new UnauthorizedError('Refresh token reuse detected. Session family revoked.', 'TOKEN_REUSE_DETECTED');
  }

  if (existing.expiresAt <= new Date()) {
    throw new UnauthorizedError('Refresh token expired', 'REFRESH_TOKEN_EXPIRED');
  }

  const user = await fetchUserWithAuthContext({ id: existing.userId });
  if (!user || !user.isActive) {
    throw new UnauthorizedError('User inactive or not found', 'USER_INACTIVE');
  }

  const newRawToken = crypto.randomBytes(48).toString('hex');
  const newExpiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 86400000);

  const [, newSession] = await prisma.$transaction([
    prisma.refreshToken.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    }),
    prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(newRawToken),
        familyId: existing.familyId,
        ipAddress,
        userAgent: userAgent?.slice(0, 255) || null,
        expiresAt: newExpiresAt,
      },
    }),
  ]);

  const userData = formatUserPayload(user);
  const accessToken = generateAccessToken(user, userData.roles, newSession.id);

  return {
    accessToken,
    refreshToken: newRawToken,
    expiresAt: newExpiresAt,
    user: userData,
  };
}

export async function logoutSession({ rawRefreshToken, userId, tenantId, ipAddress, userAgent }) {
  if (rawRefreshToken) {
    const tokenHash = hashToken(rawRefreshToken);
    const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (existing) {
      await prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }
  if (userId && tenantId) {
    await recordAuditLog({
      tenantId,
      userId,
      action: 'LOGOUT',
      module: 'AUTH',
      resourceType: 'User',
      resourceId: userId,
      ipAddress,
      userAgent,
    });
  }
}

export async function getCurrentUserProfile(userId) {
  const user = await fetchUserWithAuthContext({ id: userId });
  if (!user) throw new NotFoundError('User profile not found');
  return formatUserPayload(user);
}

export async function updateMyPreferences(userId, data) {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.themePreference ? { themePreference: data.themePreference } : {}),
      ...(data.firstName ? { firstName: data.firstName } : {}),
      ...(data.lastName ? { lastName: data.lastName } : {}),
      ...(data.phone !== undefined ? { phone: data.phone } : {}),
    },
  });
  return {
    id: updated.id,
    themePreference: updated.themePreference,
    firstName: updated.firstName,
    lastName: updated.lastName,
    phone: updated.phone,
  };
}

export async function changeMyPassword({ userId, tenantId, currentPassword, newPassword, ipAddress, userAgent }) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new NotFoundError('User not found');

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    throw new ValidationError('Current password is incorrect', null, 'INVALID_CURRENT_PASSWORD');
  }

  const newHash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    }),
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await recordAuditLog({
    tenantId,
    userId,
    action: 'PASSWORD_CHANGED',
    module: 'AUTH',
    resourceType: 'User',
    resourceId: userId,
    ipAddress,
    userAgent,
  });
}

export async function requestPasswordReset({ email, tenantSlug }) {
  const normalizedEmail = email.trim().toLowerCase();
  const tenant = tenantSlug
    ? await prisma.tenant.findUnique({ where: { slug: tenantSlug } })
    : await prisma.tenant.findFirst({ where: { isActive: true } });

  if (!tenant) {
    return {
      accepted: true,
      emailDelivery: { sent: false, status: 'NOT_CONFIGURED' },
    };
  }

  const user = await prisma.user.findFirst({
    where: { tenantId: tenant.id, email: normalizedEmail, isActive: true, deletedAt: null },
  });

  if (!user) {
    return {
      accepted: true,
      emailDelivery: { sent: false, status: 'SKIPPED' },
    };
  }

  const rawResetToken = crypto.randomBytes(32).toString('hex');
  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(rawResetToken),
      expiresAt: new Date(Date.now() + 30 * 60000),
    },
  });

  const resetUrl = `${env.CLIENT_URL}/reset-password?token=${rawResetToken}`;
  const emailDelivery = await sendTransactionalEmail({
    to: user.email,
    subject: 'ClinicOS Password Reset Request',
    text: `Reset your ClinicOS password using this link (valid for 30 minutes): ${resetUrl}`,
    html: `<p>Click the link below to reset your ClinicOS password (valid for 30 minutes):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`,
  });

  await recordAuditLog({
    tenantId: tenant.id,
    userId: user.id,
    action: 'PASSWORD_RESET_REQUESTED',
    module: 'AUTH',
    resourceType: 'User',
    resourceId: user.id,
    metadata: { emailStatus: emailDelivery.status },
  });

  return {
    accepted: true,
    emailDelivery,
    // Expose dev reset preview ONLY when SMTP is not configured in non-production
    ...(env.NODE_ENV !== 'production' && !emailDelivery.sent
      ? { devResetTokenPreview: rawResetToken }
      : {}),
  };
}

export async function resetPasswordWithToken({ token, newPassword }) {
  const tokenHash = hashToken(token);
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!record || record.usedAt || record.expiresAt <= new Date()) {
    throw new ValidationError('Invalid or expired password reset token', null, 'INVALID_RESET_TOKEN');
  }

  const newHash = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: newHash, failedLoginAttempts: 0, lockedUntil: null },
    }),
    prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await recordAuditLog({
    tenantId: record.user.tenantId,
    userId: record.userId,
    action: 'PASSWORD_RESET_COMPLETED',
    module: 'AUTH',
    resourceType: 'User',
    resourceId: record.userId,
  });
}

import { ALL_ROLES, PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, ROLES } from '@clinicos/shared';
import { ensureDatabaseConstraints } from '../../../prisma/ensureConstraints.js';

export async function getSetupStatus() {
  const [userCount, tenant] = await Promise.all([
    prisma.user.count({ where: { deletedAt: null } }),
    prisma.tenant.findFirst({ where: { isActive: true }, select: { id: true, name: true, slug: true } }),
  ]);
  return {
    needsSetup: userCount === 0,
    hospitalName: tenant?.name || null,
  };
}

export async function initializeHospitalSetup({
  hospitalName,
  legalName,
  registrationNo,
  address,
  phone,
  email,
  uhidPrefix = 'CLN',
  gstNumber,
  adminFirstName,
  adminLastName,
  adminEmail,
  adminPassword,
  includeStandardDepartments = true,
  ipAddress,
  userAgent,
}) {
  const existingUsers = await prisma.user.count({ where: { deletedAt: null } });
  if (existingUsers > 0) {
    throw new ForbiddenError(
      'Hospital setup is already completed. Please sign in with your administrator account.',
      'SETUP_ALREADY_COMPLETED'
    );
  }

  await ensureDatabaseConstraints(prisma);

  const normalizedAdminEmail = adminEmail.trim().toLowerCase();
  const slugBase = hospitalName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'hospital';

  const passwordHash = await bcrypt.hash(adminPassword, env.BCRYPT_ROUNDS);
  const rawRefreshToken = crypto.randomBytes(48).toString('hex');
  const familyId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_EXPIRES_DAYS * 86400000);

  const result = await prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({
      data: {
        slug: slugBase,
        name: hospitalName.trim(),
        legalName: legalName?.trim() || null,
        registrationNo: registrationNo?.trim() || null,
        address: address?.trim() || null,
        phone: phone?.trim() || null,
        email: email?.trim() || null,
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        isOperational: true,
        isActive: true,
      },
    });

    await tx.hospitalSettings.create({
      data: {
        tenantId: tenant.id,
        uhidPrefix: uhidPrefix.trim().toUpperCase(),
        defaultSlotMinutes: 15,
        appointmentCancelHours: 4,
        gstNumber: gstNumber?.trim() || null,
        defaultTaxRate: 0,
        dpdpRetentionDays: 2555,
        consentVersion: 'DPDP-2026-v1',
        workingHoursJson: { start: '08:00', end: '20:00', emergency24x7: true },
      },
    });

    const permissionRecords = {};
    for (const code of Object.values(PERMISSIONS)) {
      const [module, ...rest] = code.split(':');
      const action = rest.join(':');
      permissionRecords[code] = await tx.permission.upsert({
        where: { code },
        update: {},
        create: { code, module, action, description: `${module} ${action}` },
      });
    }

    let superAdminRole = null;
    for (const roleName of ALL_ROLES) {
      const role = await tx.role.create({
        data: {
          tenantId: tenant.id,
          name: roleName,
          displayName: roleName
            .split('_')
            .map((w) => w[0] + w.slice(1).toLowerCase())
            .join(' '),
          description: `System role ${roleName}`,
          isSystem: true,
        },
      });
      if (roleName === ROLES.SUPER_ADMIN) {
        superAdminRole = role;
      }
      const perms = DEFAULT_ROLE_PERMISSIONS[roleName] || [];
      for (const pCode of perms) {
        const pRec = permissionRecords[pCode];
        if (pRec) {
          await tx.rolePermission.create({ data: { roleId: role.id, permissionId: pRec.id } });
        }
      }
    }

    if (includeStandardDepartments) {
      const baseDepts = [
        { code: 'GEN_MED', name: 'General Medicine', floor: 'Ground Floor', isClinical: true },
        { code: 'LAB', name: 'Pathology & Laboratory', floor: 'Ground Floor', isClinical: true },
        { code: 'PHARM', name: 'Hospital Pharmacy', floor: 'Ground Floor', isClinical: false },
        { code: 'ADMIN', name: 'Administration & Reception', floor: 'Ground Floor', isClinical: false },
      ];
      for (const d of baseDepts) {
        await tx.department.create({ data: { tenantId: tenant.id, ...d } });
      }
    }

    const adminUser = await tx.user.create({
      data: {
        tenantId: tenant.id,
        email: normalizedAdminEmail,
        passwordHash,
        firstName: adminFirstName.trim(),
        lastName: adminLastName.trim(),
        phone: phone?.trim() || null,
        isActive: true,
        lastLoginAt: new Date(),
      },
    });

    await tx.userRole.create({
      data: { userId: adminUser.id, roleId: superAdminRole.id },
    });

    const sessionRecord = await tx.refreshToken.create({
      data: {
        userId: adminUser.id,
        tokenHash: hashToken(rawRefreshToken),
        familyId,
        ipAddress,
        userAgent: userAgent?.slice(0, 255) || null,
        expiresAt,
      },
    });

    return { tenant, adminUser, sessionRecord };
  });

  const fullUser = await fetchUserWithAuthContext({ id: result.adminUser.id });
  const userData = formatUserPayload(fullUser);
  const accessToken = generateAccessToken(fullUser, userData.roles, result.sessionRecord.id);

  await recordAuditLog({
    tenantId: result.tenant.id,
    userId: result.adminUser.id,
    action: 'HOSPITAL_INITIALIZED',
    module: 'ADMIN',
    resourceType: 'Tenant',
    resourceId: result.tenant.id,
    ipAddress,
    userAgent,
  });

  return {
    accessToken,
    refreshToken: rawRefreshToken,
    expiresAt,
    user: userData,
  };
}

export async function listUserSessions(userId) {
  return prisma.refreshToken.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      familyId: true,
      ipAddress: true,
      userAgent: true,
      expiresAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });
}

export async function revokeUserSession(userId, sessionId, tenantId) {
  const session = await prisma.refreshToken.findFirst({
    where: { id: sessionId, userId },
  });
  if (!session) throw new NotFoundError('Session not found');
  await prisma.refreshToken.updateMany({
    where: { familyId: session.familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await recordAuditLog({
    tenantId,
    userId,
    action: 'SESSION_REVOKED',
    module: 'AUTH',
    resourceType: 'RefreshToken',
    resourceId: sessionId,
  });
}

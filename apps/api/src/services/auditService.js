import { prisma } from '../config/prisma.js';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordHash',
  'newPassword',
  'currentPassword',
  'token',
  'accessToken',
  'refreshToken',
  'secret',
  'clinicalNotes',
  'doctorNotes',
  'chiefComplaints',
  'examinationFindings',
  'diagnosis',
]);

export function sanitizeMetadata(obj) {
  if (!obj || typeof obj !== 'object') return obj ?? null;
  if (Array.isArray(obj)) return obj.slice(0, 20).map(sanitizeMetadata);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k)) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object') {
      out[k] = sanitizeMetadata(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export async function recordAuditLog({
  tx = prisma,
  tenantId,
  userId = null,
  action,
  module,
  resourceType,
  resourceId = null,
  ipAddress = null,
  userAgent = null,
  metadata = null,
}) {
  if (!tenantId) return null;
  try {
    return await tx.auditLog.create({
      data: {
        tenantId,
        userId,
        action,
        module,
        resourceType,
        resourceId,
        ipAddress,
        userAgent,
        metadataJson: sanitizeMetadata(metadata),
      },
    });
  } catch (err) {
    console.error('[AuditLog] Failed to persist audit entry:', err.message);
    return null;
  }
}

export function extractRequestContext(req) {
  return {
    tenantId: req.user?.tenantId || req.tenantId || null,
    userId: req.user?.id || null,
    ipAddress: req.ip || req.headers?.['x-forwarded-for'] || null,
    userAgent: typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 255) : null,
  };
}

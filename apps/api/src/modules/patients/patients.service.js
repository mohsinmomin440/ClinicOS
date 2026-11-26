import bcrypt from 'bcryptjs';
import { prisma, nextTenantSequence } from '../../config/prisma.js';
import { env } from '../../config/env.js';
import {
  NotFoundError,
  ConflictError,
  ValidationError,
  ForbiddenError,
  parsePagination,
} from '../../utils/errors.js';
import { formatUHID, ROLES } from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';
import { storePrivateDocument, readPrivateDocumentStream } from '../../services/storageService.js';

export async function findDuplicateCandidates(tenantId, { phone, firstName, lastName }) {
  const conditions = [];
  if (phone && phone.trim().length >= 6) {
    const cleanDigits = phone.replace(/\D/g, '').slice(-8);
    if (cleanDigits.length >= 6) {
      conditions.push({ phone: { contains: cleanDigits } });
    }
  }
  if (firstName && lastName) {
    conditions.push({
      AND: [
        { firstName: { equals: firstName.trim(), mode: 'insensitive' } },
        { lastName: { equals: lastName.trim(), mode: 'insensitive' } },
      ],
    });
  }
  if (!conditions.length) return [];

  return prisma.patient.findMany({
    where: {
      tenantId,
      deletedAt: null,
      mergedIntoId: null,
      OR: conditions,
    },
    select: {
      id: true,
      uhid: true,
      firstName: true,
      lastName: true,
      phone: true,
      dateOfBirth: true,
      gender: true,
      registeredAt: true,
    },
    take: 10,
  });
}

export async function listPatients(tenantId, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const where = {
    tenantId,
    deletedAt: null,
    mergedIntoId: null,
    ...(query.status ? { status: query.status } : {}),
    ...(search
      ? {
          OR: [
            { uhid: { contains: search, mode: 'insensitive' } },
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.patient.findMany({
      where,
      skip,
      take: limit,
      orderBy: { registeredAt: 'desc' },
      include: {
        _count: { select: { appointments: true, visits: true, prescriptions: true, invoices: true } },
      },
    }),
    prisma.patient.count({ where }),
  ]);

  return {
    items,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function registerPatient(tenantId, actorUserId, data, ctx = {}) {
  if (!data.confirmDuplicateProceed) {
    const duplicates = await findDuplicateCandidates(tenantId, {
      phone: data.phone,
      firstName: data.firstName,
      lastName: data.lastName,
    });
    if (duplicates.length > 0) {
      throw new ConflictError(
        'Possible matching patient record(s) found. Confirm registration or select existing patient.',
        'POSSIBLE_DUPLICATE_PATIENT',
        { duplicates }
      );
    }
  }

  const year = new Date().getFullYear();
  const portalPasswordHash =
    data.createPortalAccount && data.email && data.portalPassword
      ? await bcrypt.hash(data.portalPassword, env.BCRYPT_ROUNDS)
      : null;

  const created = await prisma.$transaction(async (tx) => {
    const settings = await tx.hospitalSettings.findUnique({ where: { tenantId } });
    const prefix = settings?.uhidPrefix || 'CLN';
    const seq = await nextTenantSequence(tx, tenantId, `UHID_${year}`);
    const uhid = formatUHID(prefix, year, seq);

    let linkedUserId = null;
    if (portalPasswordHash && data.email) {
      const normalizedEmail = data.email.trim().toLowerCase();
      const existingUser = await tx.user.findUnique({
        where: { tenantId_email: { tenantId, email: normalizedEmail } },
      });
      if (existingUser) {
        throw new ConflictError('A user account with this email already exists', 'EMAIL_EXISTS');
      }
      const patientRole = await tx.role.findUnique({
        where: { tenantId_name: { tenantId, name: ROLES.PATIENT } },
      });
      if (patientRole) {
        const portalUser = await tx.user.create({
          data: {
            tenantId,
            email: normalizedEmail,
            passwordHash: portalPasswordHash,
            firstName: data.firstName.trim(),
            lastName: data.lastName.trim(),
            phone: data.phone.trim(),
            isActive: true,
          },
        });
        await tx.userRole.create({ data: { userId: portalUser.id, roleId: patientRole.id } });
        linkedUserId = portalUser.id;
      }
    }

    const patient = await tx.patient.create({
      data: {
        tenantId,
        userId: linkedUserId,
        uhid,
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        dateOfBirth: new Date(data.dateOfBirth),
        gender: data.gender,
        phone: data.phone.trim(),
        email: data.email ? data.email.trim().toLowerCase() : null,
        address: data.address || null,
        city: data.city || null,
        state: data.state || null,
        pincode: data.pincode || null,
        emergencyContactName: data.emergencyContactName || null,
        emergencyContactRelation: data.emergencyContactRelation || null,
        emergencyContactPhone: data.emergencyContactPhone || null,
        bloodGroup: data.bloodGroup || 'UNKNOWN',
        allergiesSummary: data.allergiesSummary || null,
        medicalHistorySummary: data.medicalHistorySummary || null,
      },
    });

    await tx.patientConsent.create({
      data: {
        tenantId,
        patientId: patient.id,
        purpose: data.consentPurpose || 'CLINICAL_TREATMENT_AND_DIAGNOSTICS',
        consentVersion: settings?.consentVersion || 'DPDP-2026-v1',
        grantedByUserId: actorUserId,
        notes: 'Consent captured during patient registration',
      },
    });

    return patient;
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'PATIENT_REGISTERED',
    module: 'PATIENTS',
    resourceType: 'Patient',
    resourceId: created.id,
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
    metadata: { uhid: created.uhid },
  });

  return created;
}

export async function getPatientProfile(tenantId, actorUser, id) {
  // Enforce patient-self isolation if caller is PATIENT role
  if (actorUser.roles.includes(ROLES.PATIENT) && actorUser.roles.length === 1) {
    if (actorUser.patientId !== id) {
      throw new ForbiddenError('Patients can only access their own profile', 'PATIENT_ACCESS_DENIED');
    }
  }

  const patient = await prisma.patient.findFirst({
    where: { id, tenantId, deletedAt: null },
    include: {
      consents: { orderBy: { grantedAt: 'desc' } },
      documents: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          documentType: true,
          title: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          storageProvider: true,
          isConfidential: true,
          createdAt: true,
        },
      },
      appointments: {
        orderBy: { scheduledStart: 'desc' },
        take: 25,
        include: {
          doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
          department: { select: { name: true } },
        },
      },
      visits: {
        orderBy: { arrivedAt: 'desc' },
        take: 25,
        include: {
          doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
          consultation: {
            include: { diagnoses: true },
          },
          vitals: { orderBy: { recordedAt: 'desc' }, take: 1 },
        },
      },
      vitals: { orderBy: { recordedAt: 'desc' }, take: 20 },
      prescriptions: {
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: {
          doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
          items: true,
        },
      },
      labOrders: {
        orderBy: { orderedAt: 'desc' },
        take: 20,
        include: {
          items: {
            include: {
              result: true,
            },
          },
          report: true,
        },
      },
      invoices: {
        orderBy: { issuedAt: 'desc' },
        take: 20,
        include: { payments: true },
      },
      admissions: {
        orderBy: { admittedAt: 'desc' },
        take: 10,
        include: {
          currentBed: { include: { room: { include: { ward: true } } } },
        },
      },
      policies: { include: { provider: true } },
    },
  });

  if (!patient) throw new NotFoundError('Patient not found');

  // Filter out unverified lab results from patient view
  const isPatientCaller = actorUser.roles.includes(ROLES.PATIENT) && actorUser.roles.length === 1;
  if (isPatientCaller) {
    patient.labOrders = patient.labOrders.map((order) => ({
      ...order,
      items: order.items.map((item) => ({
        ...item,
        result: item.result?.isVerified ? item.result : null,
      })),
    }));
  }

  await recordAuditLog({
    tenantId,
    userId: actorUser.id,
    action: 'PATIENT_RECORD_ACCESSED',
    module: 'PATIENTS',
    resourceType: 'Patient',
    resourceId: patient.id,
  });

  return patient;
}

export async function updatePatient(tenantId, actorUserId, id, data) {
  const existing = await prisma.patient.findFirst({ where: { id, tenantId, deletedAt: null } });
  if (!existing) throw new NotFoundError('Patient not found');

  const updated = await prisma.patient.update({
    where: { id },
    data: {
      ...(data.firstName ? { firstName: data.firstName.trim() } : {}),
      ...(data.lastName ? { lastName: data.lastName.trim() } : {}),
      ...(data.dateOfBirth ? { dateOfBirth: new Date(data.dateOfBirth) } : {}),
      ...(data.gender ? { gender: data.gender } : {}),
      ...(data.phone ? { phone: data.phone.trim() } : {}),
      ...(data.email !== undefined ? { email: data.email ? data.email.trim().toLowerCase() : null } : {}),
      ...(data.address !== undefined ? { address: data.address } : {}),
      ...(data.city !== undefined ? { city: data.city } : {}),
      ...(data.state !== undefined ? { state: data.state } : {}),
      ...(data.pincode !== undefined ? { pincode: data.pincode } : {}),
      ...(data.emergencyContactName !== undefined ? { emergencyContactName: data.emergencyContactName } : {}),
      ...(data.emergencyContactRelation !== undefined ? { emergencyContactRelation: data.emergencyContactRelation } : {}),
      ...(data.emergencyContactPhone !== undefined ? { emergencyContactPhone: data.emergencyContactPhone } : {}),
      ...(data.bloodGroup ? { bloodGroup: data.bloodGroup } : {}),
      ...(data.allergiesSummary !== undefined ? { allergiesSummary: data.allergiesSummary } : {}),
      ...(data.medicalHistorySummary !== undefined ? { medicalHistorySummary: data.medicalHistorySummary } : {}),
      ...(data.status ? { status: data.status } : {}),
    },
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'PATIENT_UPDATED',
    module: 'PATIENTS',
    resourceType: 'Patient',
    resourceId: id,
  });

  return updated;
}

export async function mergePatientRecords(tenantId, actorUserId, { sourcePatientId, targetPatientId, reason }) {
  if (sourcePatientId === targetPatientId) {
    throw new ValidationError('Source and target patients cannot be the same');
  }
  const [source, target] = await Promise.all([
    prisma.patient.findFirst({ where: { id: sourcePatientId, tenantId, deletedAt: null } }),
    prisma.patient.findFirst({ where: { id: targetPatientId, tenantId, deletedAt: null } }),
  ]);
  if (!source || !target) throw new NotFoundError('Source or target patient not found');

  await prisma.$transaction(async (tx) => {
    await tx.appointment.updateMany({ where: { patientId: source.id }, data: { patientId: target.id } });
    await tx.patientVisit.updateMany({ where: { patientId: source.id }, data: { patientId: target.id } });
    await tx.vital.updateMany({ where: { patientId: source.id }, data: { patientId: target.id } });
    await tx.consultation.updateMany({ where: { patientId: source.id }, data: { patientId: target.id } });
    await tx.prescription.updateMany({ where: { patientId: source.id }, data: { patientId: target.id } });
    await tx.labOrder.updateMany({ where: { patientId: source.id }, data: { patientId: target.id } });
    await tx.invoice.updateMany({ where: { patientId: source.id }, data: { patientId: target.id } });
    await tx.patientDocument.updateMany({ where: { patientId: source.id }, data: { patientId: target.id } });
    await tx.patient.update({
      where: { id: source.id },
      data: { mergedIntoId: target.id, status: 'INACTIVE' },
    });
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'PATIENT_RECORDS_MERGED',
    module: 'PATIENTS',
    resourceType: 'Patient',
    resourceId: target.id,
    metadata: { sourcePatientId, targetPatientId, reason },
  });

  return { mergedIntoId: target.id, targetUhid: target.uhid };
}

export async function uploadPatientDocument(tenantId, actorUserId, patientId, file, meta) {
  const patient = await prisma.patient.findFirst({ where: { id: patientId, tenantId, deletedAt: null } });
  if (!patient) throw new NotFoundError('Patient not found');

  const stored = await storePrivateDocument({ tenantId, patientId, file });
  const doc = await prisma.patientDocument.create({
    data: {
      tenantId,
      patientId,
      uploadedById: actorUserId,
      documentType: meta.documentType || 'OTHER',
      title: meta.title || file.originalname,
      originalName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      storageProvider: stored.storageProvider,
      storageKey: stored.storageKey,
      checksumSha256: stored.checksumSha256,
      isConfidential: true,
    },
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'PATIENT_DOCUMENT_UPLOADED',
    module: 'DOCUMENTS',
    resourceType: 'PatientDocument',
    resourceId: doc.id,
    metadata: { patientId, mimeType: doc.mimeType, sizeBytes: doc.sizeBytes },
  });

  return doc;
}

export async function downloadPatientDocument(tenantId, actorUser, documentId) {
  const doc = await prisma.patientDocument.findFirst({
    where: { id: documentId, tenantId },
  });
  if (!doc) throw new NotFoundError('Document not found');

  if (actorUser.roles.includes(ROLES.PATIENT) && actorUser.roles.length === 1) {
    if (actorUser.patientId !== doc.patientId) {
      throw new ForbiddenError('Cannot download another patient’s document', 'DOCUMENT_ACCESS_DENIED');
    }
  }

  const stream = await readPrivateDocumentStream({
    storageProvider: doc.storageProvider,
    storageKey: doc.storageKey,
  });

  await recordAuditLog({
    tenantId,
    userId: actorUser.id,
    action: 'PATIENT_DOCUMENT_DOWNLOADED',
    module: 'DOCUMENTS',
    resourceType: 'PatientDocument',
    resourceId: doc.id,
  });

  return { doc, stream };
}

import { prisma, nextTenantSequence } from '../../config/prisma.js';
import {
  NotFoundError,
  ConflictError,
  UnprocessableError,
  ValidationError,
  parsePagination,
} from '../../utils/errors.js';
import { toPaise, fromPaise, ROLES } from '@clinicos/shared';
import { recordAuditLog } from '../../services/auditService.js';
import { queueNotificationAndEvent, dispatchOutboxEvents } from '../../services/realtimeService.js';

export async function listMedicines(tenantId, query) {
  const { page, limit, skip, search } = parsePagination(query);
  const where = {
    tenantId,
    ...(search
      ? {
          OR: [
            { code: { contains: search, mode: 'insensitive' } },
            { genericName: { contains: search, mode: 'insensitive' } },
            { brandName: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.medicine.findMany({
      where,
      skip,
      take: limit,
      orderBy: { brandName: 'asc' },
      include: {
        batches: {
          where: { isActive: true },
          orderBy: { expiryDate: 'asc' },
          include: { supplier: { select: { id: true, name: true } } },
        },
      },
    }),
    prisma.medicine.count({ where }),
  ]);

  const enriched = items.map((m) => ({
    ...m,
    totalAvailableStock: m.batches
      .filter((b) => new Date(b.expiryDate) > new Date())
      .reduce((acc, b) => acc + b.quantityAvailable, 0),
  }));

  return {
    items: enriched,
    meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}

export async function createMedicine(tenantId, data) {
  return prisma.medicine.create({ data: { tenantId, ...data } });
}

export async function addMedicineBatch(tenantId, actorUserId, medicineId, data) {
  const medicine = await prisma.medicine.findFirst({ where: { id: medicineId, tenantId } });
  if (!medicine) throw new NotFoundError('Medicine not found');
  if (new Date(data.expiryDate) <= new Date()) {
    throw new ValidationError('Cannot receive already expired medicine batch');
  }

  return prisma.$transaction(async (tx) => {
    const batch = await tx.medicineBatch.create({
      data: {
        tenantId,
        medicineId,
        supplierId: data.supplierId || null,
        batchNumber: data.batchNumber,
        expiryDate: new Date(data.expiryDate),
        purchasePrice: data.purchasePrice,
        sellingPrice: data.sellingPrice,
        quantityReceived: data.quantityReceived,
        quantityAvailable: data.quantityReceived,
      },
    });

    await tx.stockMovement.create({
      data: {
        tenantId,
        itemType: 'MEDICINE_BATCH',
        medicineBatchId: batch.id,
        movementType: 'RECEIPT',
        quantityChange: data.quantityReceived,
        balanceAfter: data.quantityReceived,
        referenceType: 'ManualBatchEntry',
        referenceId: batch.id,
        reason: 'Batch stock received',
        performedById: actorUserId,
      },
    });

    return batch;
  });
}

export async function getPharmacyAlerts(tenantId) {
  const now = new Date();
  const nearExpiryThreshold = new Date(now.getTime() + 45 * 86400000);

  const [medicines, expiringBatches, expiredBatches] = await Promise.all([
    prisma.medicine.findMany({
      where: { tenantId, isActive: true },
      include: { batches: { where: { isActive: true } } },
    }),
    prisma.medicineBatch.findMany({
      where: {
        tenantId,
        isActive: true,
        quantityAvailable: { gt: 0 },
        expiryDate: { gt: now, lte: nearExpiryThreshold },
      },
      include: { medicine: { select: { id: true, brandName: true, genericName: true } } },
      orderBy: { expiryDate: 'asc' },
    }),
    prisma.medicineBatch.findMany({
      where: {
        tenantId,
        isActive: true,
        quantityAvailable: { gt: 0 },
        expiryDate: { lte: now },
      },
      include: { medicine: { select: { id: true, brandName: true, genericName: true } } },
    }),
  ]);

  const lowOrOutOfStock = [];
  for (const m of medicines) {
    const validStock = m.batches
      .filter((b) => new Date(b.expiryDate) > now)
      .reduce((acc, b) => acc + b.quantityAvailable, 0);
    if (validStock <= m.reorderLevel) {
      lowOrOutOfStock.push({
        medicineId: m.id,
        code: m.code,
        brandName: m.brandName,
        genericName: m.genericName,
        availableStock: validStock,
        reorderLevel: m.reorderLevel,
        severity: validStock === 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK',
      });
    }
  }

  return { lowOrOutOfStock, expiringBatches, expiredBatches };
}

export async function listDispensingQueue(tenantId) {
  return prisma.prescription.findMany({
    where: {
      tenantId,
      status: { in: ['SIGNED', 'PARTIALLY_DISPENSED'] },
    },
    include: {
      patient: { select: { id: true, uhid: true, firstName: true, lastName: true, phone: true } },
      doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
      items: {
        include: {
          medicine: {
            include: {
              batches: {
                where: { isActive: true, quantityAvailable: { gt: 0 } },
                orderBy: { expiryDate: 'asc' },
              },
            },
          },
        },
      },
    },
    orderBy: { signedAt: 'desc' },
  });
}

export async function dispensePrescription(tenantId, actorUserId, { prescriptionId, items, notes }) {
  let outbox = null;
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const rx = await tx.prescription.findFirst({
      where: { id: prescriptionId, tenantId },
      include: { items: true, patient: true },
    });
    if (!rx) throw new NotFoundError('Prescription not found');
    if (!['SIGNED', 'PARTIALLY_DISPENSED'].includes(rx.status)) {
      throw new UnprocessableError(
        `Prescription cannot be dispensed in status ${rx.status}. Must be SIGNED or PARTIALLY_DISPENSED.`,
        'INVALID_PRESCRIPTION_STATUS'
      );
    }

    const seq = await nextTenantSequence(tx, tenantId, `DSP_${now.getFullYear()}`);
    const dispenseNumber = `DSP-${now.getFullYear()}-${String(seq).padStart(5, '0')}`;

    let totalDispensePaise = 0;
    const dispensingLines = [];
    const invoiceLines = [];

    for (const reqItem of items) {
      const rxItem = rx.items.find((ri) => ri.id === reqItem.prescriptionItemId);
      if (!rxItem) {
        throw new NotFoundError(`Prescription item ${reqItem.prescriptionItemId} not found`);
      }

      const remaining = rxItem.quantityPrescribed - rxItem.quantityDispensed;
      if (reqItem.quantity > remaining) {
        throw new UnprocessableError(
          `Cannot dispense ${reqItem.quantity} for ${rxItem.medicineName}; only ${remaining} remaining.`,
          'DISPENSE_EXCEEDS_PRESCRIBED'
        );
      }

      const batch = await tx.medicineBatch.findFirst({
        where: { id: reqItem.batchId, tenantId, isActive: true },
        include: { medicine: true },
      });
      if (!batch) throw new NotFoundError('Selected medicine batch not found');

      if (new Date(batch.expiryDate) <= now) {
        throw new UnprocessableError(
          `Batch ${batch.batchNumber} (${batch.medicine.brandName}) is expired and blocked from dispensing`,
          'EXPIRED_BATCH_BLOCKED'
        );
      }

      // Atomic non-negative stock decrement
      const updatedBatchCount = await tx.medicineBatch.updateMany({
        where: {
          id: batch.id,
          tenantId,
          quantityAvailable: { gte: reqItem.quantity },
        },
        data: {
          quantityAvailable: { decrement: reqItem.quantity },
        },
      });

      if (updatedBatchCount.count === 0) {
        throw new ConflictError(
          `Insufficient stock in batch ${batch.batchNumber} for ${batch.medicine.brandName}`,
          'INSUFFICIENT_STOCK'
        );
      }

      const afterBatch = await tx.medicineBatch.findUnique({ where: { id: batch.id } });

      await tx.stockMovement.create({
        data: {
          tenantId,
          itemType: 'MEDICINE_BATCH',
          medicineBatchId: batch.id,
          movementType: 'DISPENSE',
          quantityChange: -reqItem.quantity,
          balanceAfter: afterBatch.quantityAvailable,
          referenceType: 'Prescription',
          referenceId: rx.id,
          reason: `Dispensed ${dispenseNumber} (${rx.rxNumber})`,
          performedById: actorUserId,
        },
      });

      await tx.prescriptionItem.update({
        where: { id: rxItem.id },
        data: { quantityDispensed: { increment: reqItem.quantity } },
      });

      const unitPaise = toPaise(batch.sellingPrice);
      const netPaise = unitPaise * reqItem.quantity;
      const gstPct = Number(batch.medicine.gstPercent || 0);
      const gstPaise = Math.round((netPaise * gstPct) / 100);
      const lineTotalPaise = netPaise + gstPaise;
      totalDispensePaise += lineTotalPaise;

      dispensingLines.push({
        prescriptionItemId: rxItem.id,
        medicineId: batch.medicineId,
        batchId: batch.id,
        quantityDispensed: reqItem.quantity,
        unitPrice: batch.sellingPrice,
        gstPercent: gstPct,
        gstAmount: fromPaise(gstPaise),
        totalAmount: fromPaise(lineTotalPaise),
      });

      invoiceLines.push({
        category: 'PHARMACY',
        description: `${batch.medicine.brandName} (${batch.batchNumber}) × ${reqItem.quantity}`,
        quantity: reqItem.quantity,
        unitPrice: batch.sellingPrice,
        discountAmount: 0,
        taxRate: gstPct,
        taxAmount: fromPaise(gstPaise),
        totalAmount: fromPaise(lineTotalPaise),
        referenceType: 'PharmacyDispensing',
      });
    }

    // Recompute prescription overall status
    const refreshedItems = await tx.prescriptionItem.findMany({ where: { prescriptionId: rx.id } });
    const allDone = refreshedItems.every((ri) => ri.quantityDispensed >= ri.quantityPrescribed);
    const anyDone = refreshedItems.some((ri) => ri.quantityDispensed > 0);
    const newRxStatus = allDone ? 'DISPENSED' : anyDone ? 'PARTIALLY_DISPENSED' : rx.status;

    await tx.prescription.update({
      where: { id: rx.id },
      data: { status: newRxStatus },
    });

    // Generate pharmacy invoice
    const subtotalVal = dispensingLines.reduce(
      (acc, l) => acc + Number(l.unitPrice) * l.quantityDispensed,
      0
    );
    const taxVal = dispensingLines.reduce((acc, l) => acc + Number(l.gstAmount), 0);
    const totalVal = fromPaise(totalDispensePaise);

    const invSeq = await nextTenantSequence(tx, tenantId, `INV_${now.getFullYear()}`);
    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        invoiceNumber: `INV-${now.getFullYear()}-${String(invSeq).padStart(5, '0')}`,
        patientId: rx.patientId,
        issuedById: actorUserId,
        subtotal: Number(subtotalVal.toFixed(2)),
        discountAmount: 0,
        taxAmount: Number(taxVal.toFixed(2)),
        totalAmount: totalVal,
        paidAmount: 0,
        balanceDue: totalVal,
        paymentStatus: 'PENDING',
        notes: `Pharmacy bill for ${rx.rxNumber} (${dispenseNumber})`,
        items: { create: invoiceLines },
      },
    });

    const dispensing = await tx.pharmacyDispensing.create({
      data: {
        tenantId,
        dispenseNumber,
        prescriptionId: rx.id,
        patientId: rx.patientId,
        pharmacistId: actorUserId,
        invoiceId: invoice.id,
        totalAmount: totalVal,
        notes: notes || null,
        items: { create: dispensingLines },
      },
      include: { items: true },
    });

    const evt = await queueNotificationAndEvent(tx, {
      tenantId,
      userIds: [rx.patient.userId],
      targetRoles: [ROLES.BILLING_STAFF, ROLES.INVENTORY_MANAGER],
      title: 'Medicines Dispensed & Billed',
      message: `${dispenseNumber} completed for ${rx.patient.firstName} ${rx.patient.lastName}. Invoice ${invoice.invoiceNumber} created.`,
      category: 'PHARMACY',
      entityType: 'PharmacyDispensing',
      entityId: dispensing.id,
      eventName: 'pharmacy:dispensed',
      payload: { dispensingId: dispensing.id, prescriptionId: rx.id, invoiceId: invoice.id },
    });
    outbox = evt.outbox;

    return { dispensing, invoice, prescriptionStatus: newRxStatus };
  });

  await dispatchOutboxEvents(outbox);

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'PHARMACY_DISPENSED',
    module: 'PHARMACY',
    resourceType: 'PharmacyDispensing',
    resourceId: result.dispensing.id,
    metadata: { dispenseNumber: result.dispensing.dispenseNumber },
  });

  return result;
}

export async function adjustBatchStock(tenantId, actorUserId, batchId, { quantityChange, reason }) {
  const result = await prisma.$transaction(async (tx) => {
    const batch = await tx.medicineBatch.findFirst({ where: { id: batchId, tenantId } });
    if (!batch) throw new NotFoundError('Medicine batch not found');

    if (quantityChange < 0) {
      const updated = await tx.medicineBatch.updateMany({
        where: { id: batchId, tenantId, quantityAvailable: { gte: Math.abs(quantityChange) } },
        data: { quantityAvailable: { decrement: Math.abs(quantityChange) } },
      });
      if (updated.count === 0) {
        throw new ConflictError('Stock adjustment would result in negative quantity', 'NEGATIVE_STOCK_PREVENTED');
      }
    } else {
      await tx.medicineBatch.update({
        where: { id: batchId },
        data: { quantityAvailable: { increment: quantityChange } },
      });
    }

    const refreshed = await tx.medicineBatch.findUnique({ where: { id: batchId } });
    await tx.stockMovement.create({
      data: {
        tenantId,
        itemType: 'MEDICINE_BATCH',
        medicineBatchId: batchId,
        movementType: quantityChange >= 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
        quantityChange,
        balanceAfter: refreshed.quantityAvailable,
        referenceType: 'ManualAdjustment',
        reason,
        performedById: actorUserId,
      },
    });
    return refreshed;
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'PHARMACY_STOCK_ADJUSTED',
    module: 'PHARMACY',
    resourceType: 'MedicineBatch',
    resourceId: batchId,
    metadata: { quantityChange, reason },
  });

  return result;
}

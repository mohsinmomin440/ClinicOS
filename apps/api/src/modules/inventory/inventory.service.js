import { prisma, nextTenantSequence } from '../../config/prisma.js';
import { NotFoundError, ConflictError, UnprocessableError } from '../../utils/errors.js';
import { recordAuditLog } from '../../services/auditService.js';

export async function listInventoryItems(tenantId) {
  return prisma.inventoryItem.findMany({
    where: { tenantId, isActive: true },
    include: { category: true },
    orderBy: { name: 'asc' },
  });
}

export async function createInventoryItem(tenantId, actorUserId, data) {
  const item = await prisma.$transaction(async (tx) => {
    const created = await tx.inventoryItem.create({
      data: {
        tenantId,
        categoryId: data.categoryId || null,
        sku: data.sku,
        name: data.name,
        unit: data.unit || 'UNITS',
        quantityOnHand: data.quantityOnHand ?? 0,
        reorderLevel: data.reorderLevel ?? 10,
        unitCost: data.unitCost ?? 0,
        expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
        location: data.location || null,
      },
    });
    if ((data.quantityOnHand ?? 0) > 0) {
      await tx.stockMovement.create({
        data: {
          tenantId,
          itemType: 'INVENTORY_ITEM',
          inventoryItemId: created.id,
          movementType: 'RECEIPT',
          quantityChange: data.quantityOnHand,
          balanceAfter: data.quantityOnHand,
          reason: 'Initial opening stock',
          performedById: actorUserId,
        },
      });
    }
    return created;
  });
  return item;
}

export async function adjustInventoryItem(tenantId, actorUserId, id, { quantityChange, movementType, reason }) {
  const updated = await prisma.$transaction(async (tx) => {
    const item = await tx.inventoryItem.findFirst({ where: { id, tenantId } });
    if (!item) throw new NotFoundError('Inventory item not found');

    if (quantityChange < 0) {
      const dec = await tx.inventoryItem.updateMany({
        where: { id, tenantId, quantityOnHand: { gte: Math.abs(quantityChange) } },
        data: { quantityOnHand: { decrement: Math.abs(quantityChange) } },
      });
      if (dec.count === 0) {
        throw new ConflictError('Insufficient inventory quantity', 'NEGATIVE_STOCK_PREVENTED');
      }
    } else {
      await tx.inventoryItem.update({
        where: { id },
        data: { quantityOnHand: { increment: quantityChange } },
      });
    }

    const after = await tx.inventoryItem.findUnique({ where: { id } });
    await tx.stockMovement.create({
      data: {
        tenantId,
        itemType: 'INVENTORY_ITEM',
        inventoryItemId: id,
        movementType: movementType || (quantityChange >= 0 ? 'ADJUSTMENT_IN' : 'CONSUMPTION'),
        quantityChange,
        balanceAfter: after.quantityOnHand,
        reason,
        performedById: actorUserId,
      },
    });
    return after;
  });

  await recordAuditLog({
    tenantId,
    userId: actorUserId,
    action: 'INVENTORY_STOCK_MOVEMENT',
    module: 'INVENTORY',
    resourceType: 'InventoryItem',
    resourceId: id,
    metadata: { quantityChange, reason },
  });

  return updated;
}

export async function listSuppliers(tenantId) {
  return prisma.supplier.findMany({ where: { tenantId }, orderBy: { name: 'asc' } });
}

export async function createSupplier(tenantId, data) {
  return prisma.supplier.create({ data: { tenantId, ...data } });
}

export async function listPurchaseOrders(tenantId) {
  return prisma.purchaseOrder.findMany({
    where: { tenantId },
    include: { supplier: true, items: true },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createPurchaseOrder(tenantId, actorUserId, data) {
  const supplier = await prisma.supplier.findFirst({ where: { id: data.supplierId, tenantId } });
  if (!supplier) throw new NotFoundError('Supplier not found');

  const totalAmount = data.items.reduce(
    (acc, item) => acc + Number(item.unitCost) * Number(item.quantityOrdered),
    0
  );

  return prisma.$transaction(async (tx) => {
    const seq = await nextTenantSequence(tx, tenantId, `PO_${new Date().getFullYear()}`);
    const poNumber = `PO-${new Date().getFullYear()}-${String(seq).padStart(5, '0')}`;
    return tx.purchaseOrder.create({
      data: {
        tenantId,
        poNumber,
        supplierId: data.supplierId,
        createdById: actorUserId,
        status: 'ORDERED',
        expectedDate: data.expectedDate ? new Date(data.expectedDate) : null,
        totalAmount: Number(totalAmount.toFixed(2)),
        notes: data.notes || null,
        items: {
          create: data.items.map((i) => ({
            medicineId: i.medicineId || null,
            inventoryItemId: i.inventoryItemId || null,
            itemName: i.itemName,
            quantityOrdered: i.quantityOrdered,
            unitCost: i.unitCost,
            sellingPrice: i.sellingPrice ?? null,
            batchNumber: i.batchNumber || null,
            expiryDate: i.expiryDate ? new Date(i.expiryDate) : null,
          })),
        },
      },
      include: { items: true, supplier: true },
    });
  });
}

export async function receivePurchaseOrder(tenantId, actorUserId, poId) {
  return prisma.$transaction(async (tx) => {
    const po = await tx.purchaseOrder.findFirst({
      where: { id: poId, tenantId },
      include: { items: true },
    });
    if (!po) throw new NotFoundError('Purchase order not found');
    if (po.status === 'RECEIVED' || po.status === 'CANCELLED') {
      throw new UnprocessableError(`Purchase order is already ${po.status}`);
    }

    for (const item of po.items) {
      const toReceive = item.quantityOrdered - item.quantityReceived;
      if (toReceive <= 0) continue;

      if (item.medicineId) {
        const batchNumber = item.batchNumber || `${po.poNumber}-${item.id.slice(-4)}`;
        const expiryDate = item.expiryDate || new Date(Date.now() + 365 * 86400000);
        const batch = await tx.medicineBatch.create({
          data: {
            tenantId,
            medicineId: item.medicineId,
            supplierId: po.supplierId,
            batchNumber,
            expiryDate,
            purchasePrice: item.unitCost,
            sellingPrice: item.sellingPrice || Number(item.unitCost) * 1.25,
            quantityReceived: toReceive,
            quantityAvailable: toReceive,
          },
        });
        await tx.stockMovement.create({
          data: {
            tenantId,
            itemType: 'MEDICINE_BATCH',
            medicineBatchId: batch.id,
            movementType: 'RECEIPT',
            quantityChange: toReceive,
            balanceAfter: toReceive,
            referenceType: 'PurchaseOrder',
            referenceId: po.id,
            reason: `GRN for ${po.poNumber}`,
            performedById: actorUserId,
          },
        });
      } else if (item.inventoryItemId) {
        const inv = await tx.inventoryItem.update({
          where: { id: item.inventoryItemId },
          data: { quantityOnHand: { increment: toReceive } },
        });
        await tx.stockMovement.create({
          data: {
            tenantId,
            itemType: 'INVENTORY_ITEM',
            inventoryItemId: inv.id,
            movementType: 'RECEIPT',
            quantityChange: toReceive,
            balanceAfter: inv.quantityOnHand,
            referenceType: 'PurchaseOrder',
            referenceId: po.id,
            reason: `GRN for ${po.poNumber}`,
            performedById: actorUserId,
          },
        });
      }

      await tx.purchaseOrderItem.update({
        where: { id: item.id },
        data: { quantityReceived: item.quantityOrdered },
      });
    }

    return tx.purchaseOrder.update({
      where: { id: poId },
      data: { status: 'RECEIVED' },
      include: { items: true, supplier: true },
    });
  });
}

export async function listStockMovements(tenantId) {
  return prisma.stockMovement.findMany({
    where: { tenantId },
    include: {
      medicineBatch: { include: { medicine: { select: { brandName: true, genericName: true } } } },
      inventoryItem: { select: { name: true, sku: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 150,
  });
}

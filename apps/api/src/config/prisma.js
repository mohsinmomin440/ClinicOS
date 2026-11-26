import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.__clinicosPrisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

globalForPrisma.__clinicosPrisma = prisma;

/**
 * Generates an atomic, gap-safe sequential counter per tenant + sequence key.
 */
export async function nextTenantSequence(tx, tenantId, key) {
  const existing = await tx.tenantSequence.findUnique({
    where: { tenantId_key: { tenantId, key } },
  });
  if (!existing) {
    try {
      const created = await tx.tenantSequence.create({
        data: { tenantId, key, currentValue: 1 },
      });
      return created.currentValue;
    } catch {
      // Concurrent first insert — fall through to atomic increment
    }
  }
  const updated = await tx.tenantSequence.update({
    where: { tenantId_key: { tenantId, key } },
    data: { currentValue: { increment: 1 } },
  });
  return updated.currentValue;
}

export async function checkDatabaseHealth() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'CONNECTED' };
  } catch (err) {
    return { status: 'DISCONNECTED', error: err.message };
  }
}

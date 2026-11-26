import { prisma } from '../src/config/prisma.js';

/**
 * Applies PostgreSQL database-level constraints that Prisma schema DSL does not express natively:
 * 1. Non-negative stock check constraints on MedicineBatch & InventoryItem
 * 2. Partial unique index preventing concurrent active BedAllocation for the same bed
 */
export async function ensureDatabaseConstraints(client = prisma) {
  await client.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_medicine_batch_non_negative'
      ) THEN
        ALTER TABLE "MedicineBatch"
          ADD CONSTRAINT chk_medicine_batch_non_negative CHECK ("quantityAvailable" >= 0);
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'chk_inventory_item_non_negative'
      ) THEN
        ALTER TABLE "InventoryItem"
          ADD CONSTRAINT chk_inventory_item_non_negative CHECK ("quantityOnHand" >= 0);
      END IF;
    END $$;
  `);

  await client.$executeRawUnsafe(`
    CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_bed_allocation
    ON "BedAllocation" ("bedId")
    WHERE "releasedAt" IS NULL;
  `);
}

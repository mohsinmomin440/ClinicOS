import { execSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, '..', '..');

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const s = new net.Socket();
    s.setTimeout(800);
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('timeout', () => {
      s.destroy();
      resolve(false);
    });
    s.once('error', () => resolve(false));
    s.connect(port, host);
  });
}

let pgInstance = null;

export async function setupTestDatabase() {
  process.env.NODE_ENV = 'test';
  process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars-long';
  process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars-long';
  process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_123';
  process.env.RAZORPAY_KEY_SECRET = 'test_rzp_secret_123';
  process.env.REDIS_URL = ''; // Tests focus on PostgreSQL integrity without needing Redis daemon

  const testPort = 5434;
  const testDbUrl = `postgresql://clinicos:clinicos_dev_pass@127.0.0.1:${testPort}/clinicos_test?schema=public`;

  const alreadyUp = await isPortOpen(testPort);
  if (!alreadyUp) {
    const testPgDir = path.join(apiRoot, '.test-pgdata');
    pgInstance = new EmbeddedPostgres({
      databaseDir: testPgDir,
      user: 'clinicos',
      password: 'clinicos_dev_pass',
      port: testPort,
      persistent: false,
    });
    await pgInstance.initialise();
    await pgInstance.start();
    try {
      await pgInstance.createDatabase('clinicos_test');
    } catch {
      // ignore if exists
    }
  }

  process.env.DATABASE_URL = testDbUrl;
  process.env.DIRECT_URL = testDbUrl;

  execSync('npx prisma db push --force-reset --skip-generate --schema=prisma/schema.prisma', {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: testDbUrl, DIRECT_URL: testDbUrl },
    stdio: 'pipe',
  });

  const { seedDatabase } = await import('../../prisma/seed.js');
  const { prisma } = await import('../../src/config/prisma.js');
  await seedDatabase(prisma);

  const { createApp } = await import('../../src/app.js');
  return { app: createApp(), prisma };
}

export async function teardownTestDatabase(prisma) {
  if (prisma) {
    await prisma.$disconnect();
  }
  if (pgInstance) {
    await pgInstance.stop();
    pgInstance = null;
  }
}

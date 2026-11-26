import http from 'node:http';
import { env } from './config/env.js';
import { prisma, checkDatabaseHealth } from './config/prisma.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { createApp } from './app.js';
import { initSocketServer } from './sockets/socketServer.js';
import { startWorkers, stopWorkers } from './jobs/queueManager.js';

async function bootstrap() {
  const dbStatus = await checkDatabaseHealth();
  if (dbStatus.status !== 'CONNECTED') {
    console.error(`[ClinicOS Startup Error] PostgreSQL connection failed: ${dbStatus.error}`);
    console.error('Start PostgreSQL via Docker Compose (docker compose up -d) or npm run db:local.');
    process.exit(1);
  }
  console.log('[ClinicOS API] PostgreSQL connected.');

  const redisRes = await connectRedis();
  if (redisRes.status === 'CONNECTED') {
    console.log('[ClinicOS API] Redis connected.');
    const workerRes = startWorkers();
    console.log(`[ClinicOS API] BullMQ workers status:`, workerRes);
  } else {
    console.warn(`[ClinicOS API] Redis status: ${redisRes.status}. Background BullMQ jobs paused; PostgreSQL persistence remains active.`);
  }

  const app = createApp();
  const server = http.createServer(app);
  initSocketServer(server);

  server.listen(env.PORT, () => {
    console.log(`[ClinicOS API] Server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    console.log('\n[ClinicOS API] Shutting down gracefully...');
    await stopWorkers();
    await disconnectRedis();
    await prisma.$disconnect();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[ClinicOS API] Fatal startup failure:', err);
  process.exit(1);
});

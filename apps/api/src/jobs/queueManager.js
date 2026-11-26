import { Queue, Worker } from 'bullmq';
import { getRedisClient } from '../config/redis.js';
import { sendTransactionalEmail } from '../services/integrationsService.js';
import { prisma } from '../config/prisma.js';

const QUEUE_NAMES = {
  EMAIL: 'clinicos-email',
  REMINDERS: 'clinicos-reminders',
  ALERTS: 'clinicos-alerts',
  REPORTS: 'clinicos-reports',
};

const queues = new Map();
const workers = [];

function createQueueIfRedis(name) {
  const connection = getRedisClient();
  if (!connection) return null;
  if (!queues.has(name)) {
    queues.set(
      name,
      new Queue(name, {
        connection,
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 100,
          removeOnFail: 200,
        },
      })
    );
  }
  return queues.get(name);
}

export function startWorkers() {
  const connection = getRedisClient();
  if (!connection || connection.status !== 'ready') {
    return { started: false, reason: 'Redis is not connected' };
  }
  if (workers.length > 0) {
    return { started: true, count: workers.length };
  }

  const emailWorker = new Worker(
    QUEUE_NAMES.EMAIL,
    async (job) => {
      return sendTransactionalEmail(job.data);
    },
    { connection }
  );

  const remindersWorker = new Worker(
    QUEUE_NAMES.REMINDERS,
    async (job) => {
      const { tenantId, userId, title, message, entityType, entityId } = job.data;
      if (tenantId && userId) {
        await prisma.notification.create({
          data: {
            tenantId,
            userId,
            title,
            message,
            type: 'REMINDER',
            category: 'APPOINTMENT',
            entityType,
            entityId,
          },
        });
      }
      return { processed: true };
    },
    { connection }
  );

  const alertsWorker = new Worker(
    QUEUE_NAMES.ALERTS,
    async (job) => {
      const { tenantId } = job.data;
      if (!tenantId) return { checked: false };
      const soon = new Date(Date.now() + 30 * 86400000);
      const expiringCount = await prisma.medicineBatch.count({
        where: {
          tenantId,
          isActive: true,
          quantityAvailable: { gt: 0 },
          expiryDate: { lte: soon },
        },
      });
      return { expiringCount };
    },
    { connection }
  );

  for (const w of [emailWorker, remindersWorker, alertsWorker]) {
    w.on('failed', (job, err) => {
      console.error(`[BullMQ Worker Failed] queue=${w.name} job=${job?.id}:`, err.message);
    });
    workers.push(w);
  }

  return { started: true, count: workers.length };
}

export async function enqueueJob(queueKey, jobName, data, opts = {}) {
  const name = QUEUE_NAMES[queueKey];
  if (!name) throw new Error(`Unknown queue key: ${queueKey}`);
  const queue = createQueueIfRedis(name);
  if (!queue) {
    return { queued: false, reason: 'REDIS_UNAVAILABLE' };
  }
  try {
    const job = await queue.add(jobName, data, opts);
    return { queued: true, jobId: job.id };
  } catch (err) {
    return { queued: false, reason: err.message };
  }
}

export async function getQueueStats() {
  const stats = {};
  for (const [key, qName] of Object.entries(QUEUE_NAMES)) {
    const queue = queues.get(qName);
    if (!queue) {
      stats[key] = { status: 'NOT_INITIALIZED' };
    } else {
      try {
        const counts = await queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed');
        stats[key] = { status: 'ACTIVE', counts };
      } catch (err) {
        stats[key] = { status: 'ERROR', error: err.message };
      }
    }
  }
  return stats;
}

export async function stopWorkers() {
  await Promise.all(workers.map((w) => w.close().catch(() => {})));
  workers.length = 0;
  for (const q of queues.values()) {
    await q.close().catch(() => {});
  }
  queues.clear();
}

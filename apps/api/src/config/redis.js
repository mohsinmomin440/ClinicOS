import Redis from 'ioredis';
import { env } from './env.js';

let redisClient = null;
let redisStatus = env.REDIS_URL ? 'CONNECTING' : 'NOT_CONFIGURED';
let lastRedisError = null;

export function getRedisClient() {
  if (!env.REDIS_URL) {
    redisStatus = 'NOT_CONFIGURED';
    return null;
  }
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null, // required by BullMQ
      enableReadyCheck: true,
      lazyConnect: true,
      connectTimeout: 3000,
      retryStrategy(times) {
        if (times > 5) {
          redisStatus = 'UNAVAILABLE';
          return null;
        }
        return Math.min(times * 500, 2500);
      },
    });

    redisClient.on('ready', () => {
      redisStatus = 'CONNECTED';
      lastRedisError = null;
    });

    redisClient.on('error', (err) => {
      redisStatus = 'UNAVAILABLE';
      lastRedisError = err.message;
    });

    redisClient.on('close', () => {
      if (redisStatus === 'CONNECTED') {
        redisStatus = 'DISCONNECTED';
      }
    });
  }
  return redisClient;
}

export async function connectRedis() {
  const client = getRedisClient();
  if (!client) return { status: 'NOT_CONFIGURED' };
  try {
    if (client.status === 'wait') {
      await client.connect();
    }
    await client.ping();
    redisStatus = 'CONNECTED';
    lastRedisError = null;
    return { status: 'CONNECTED' };
  } catch (err) {
    redisStatus = 'UNAVAILABLE';
    lastRedisError = err.message;
    return { status: 'UNAVAILABLE', error: err.message };
  }
}

export async function getRedisHealth() {
  if (!env.REDIS_URL) {
    return { status: 'NOT_CONFIGURED' };
  }
  const client = getRedisClient();
  if (!client) return { status: 'NOT_CONFIGURED' };
  if (client.status === 'wait') {
    return connectRedis();
  }
  if (client.status === 'ready') {
    try {
      await client.ping();
      return { status: 'CONNECTED' };
    } catch (err) {
      return { status: 'UNAVAILABLE', error: err.message };
    }
  }
  return {
    status: redisStatus,
    ...(lastRedisError ? { error: lastRedisError } : {}),
  };
}

export async function disconnectRedis() {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    }
    redisClient = null;
  }
}

import EmbeddedPostgres from 'embedded-postgres';
import path from 'node:path';
import fs from 'node:fs';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pgDir = path.join(rootDir, '.local-infra', 'pgdata');

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function main() {
  const pgPort = Number(process.env.PG_PORT || 5432);
  const pgUser = process.env.POSTGRES_USER || 'clinicos';
  const pgPassword = process.env.POSTGRES_PASSWORD || 'clinicos_dev_pass';
  const pgDb = process.env.POSTGRES_DB || 'clinicos';

  fs.mkdirSync(pgDir, { recursive: true });

  let pgInstance = null;
  const pgAlreadyRunning = await isPortOpen(pgPort);

  if (pgAlreadyRunning) {
    console.log(`[ClinicOS Infra] PostgreSQL already listening on 127.0.0.1:${pgPort}`);
  } else {
    console.log(`[ClinicOS Infra] Starting local PostgreSQL on 127.0.0.1:${pgPort}...`);
    pgInstance = new EmbeddedPostgres({
      databaseDir: pgDir,
      user: pgUser,
      password: pgPassword,
      port: pgPort,
      persistent: true,
    });

    const isInitialized = fs.existsSync(path.join(pgDir, 'PG_VERSION'));
    if (!isInitialized) {
      await pgInstance.initialise();
    }
    await pgInstance.start();
    try {
      await pgInstance.createDatabase(pgDb);
      console.log(`[ClinicOS Infra] Created database '${pgDb}'`);
    } catch (err) {
      if (!String(err?.message || '').includes('already exists')) {
        console.warn(`[ClinicOS Infra] createDatabase notice: ${err.message}`);
      }
    }
    console.log(`[ClinicOS Infra] PostgreSQL ready: postgresql://${pgUser}:***@localhost:${pgPort}/${pgDb}`);
  }

  let redisServer = null;
  const redisPort = Number(process.env.REDIS_PORT || 6379);
  const redisRunning = await isPortOpen(redisPort);

  if (redisRunning) {
    console.log(`[ClinicOS Infra] Redis already listening on 127.0.0.1:${redisPort}`);
  } else {
    try {
      const { RedisMemoryServer } = await import('redis-memory-server');
      redisServer = new RedisMemoryServer({
        instance: {
          port: redisPort,
          ip: '127.0.0.1',
        },
      });
      await redisServer.start();
      const host = await redisServer.getHost();
      const port = await redisServer.getPort();
      console.log(`[ClinicOS Infra] Redis ready: redis://${host}:${port}`);
    } catch (err) {
      console.warn(`[ClinicOS Infra] Redis startup skipped/unavailable (${err.message}). BullMQ will report NOT_CONFIGURED/UNAVAILABLE until Redis is started.`);
    }
  }

  const shutdown = async () => {
    console.log('\n[ClinicOS Infra] Shutting down local infrastructure...');
    if (redisServer) {
      try {
        await redisServer.stop();
      } catch {
        // ignore
      }
    }
    if (pgInstance) {
      try {
        await pgInstance.stop();
      } catch {
        // ignore
      }
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Keep alive
  setInterval(() => {}, 60000);
}

main().catch((err) => {
  console.error('[ClinicOS Infra] Fatal error:', err);
  process.exit(1);
});

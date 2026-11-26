import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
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

describe('Clean Production Hospital Onboarding Flow (Zero Fake Data)', () => {
  let app;
  let prisma;
  let pgInstance = null;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-at-least-32-chars-long';
    process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-at-least-32-chars-long';
    process.env.REDIS_URL = '';

    const testPort = 5435;
    const testDbUrl = `postgresql://clinicos:clinicos_dev_pass@127.0.0.1:${testPort}/clinicos_clean_test?schema=public`;

    if (!(await isPortOpen(testPort))) {
      pgInstance = new EmbeddedPostgres({
        databaseDir: path.join(apiRoot, '.test-clean-pgdata'),
        user: 'clinicos',
        password: 'clinicos_dev_pass',
        port: testPort,
        persistent: false,
      });
      await pgInstance.initialise();
      await pgInstance.start();
      try {
        await pgInstance.createDatabase('clinicos_clean_test');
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

    const prismaMod = await import('../../src/config/prisma.js');
    prisma = prismaMod.prisma;
    const { createApp } = await import('../../src/app.js');
    app = createApp();
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
    if (pgInstance) await pgInstance.stop();
  });

  it('initializes a completely clean live hospital, locks setup afterward, and supports full master data creation', async () => {
    // 1. Clean DB reports needsSetup: true
    const status1 = await request(app).get('/api/v1/auth/setup-status');
    expect(status1.status).toBe(200);
    expect(status1.body.data.needsSetup).toBe(true);

    // 2. Initialize real hospital via /auth/setup
    const setupRes = await request(app).post('/api/v1/auth/setup').send({
      hospitalName: 'Lifeline Care Hospital',
      address: 'CG Road, Ahmedabad',
      phone: '+91 79 2640 1122',
      email: 'care@lifelinehospital.in',
      uhidPrefix: 'LLH',
      adminFirstName: 'Ali',
      adminLastName: 'Patel',
      adminEmail: 'owner@lifelinehospital.in',
      adminPassword: 'StrongLivePassword@2026',
      includeStandardDepartments: true,
    });
    expect(setupRes.status).toBe(201);
    const adminToken = setupRes.body.data.accessToken;
    expect(adminToken).toBeTruthy();

    // 3. Setup must permanently lock afterward
    const status2 = await request(app).get('/api/v1/auth/setup-status');
    expect(status2.body.data.needsSetup).toBe(false);
    expect(status2.body.data.hospitalName).toBe('Lifeline Care Hospital');

    const secondSetup = await request(app).post('/api/v1/auth/setup').send({
      hospitalName: 'Hijack',
      adminFirstName: 'H',
      adminLastName: 'K',
      adminEmail: 'h@k.com',
      adminPassword: 'Password@123',
    });
    expect(secondSetup.status).toBe(403);
    expect(secondSetup.body.code).toBe('SETUP_ALREADY_COMPLETED');

    // 4. Verify ZERO fake data exists in the live hospital
    const overviewRes = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.kpis.totalPatients).toBe(0);
    expect(overviewRes.body.data.kpis.todayAppointments).toBe(0);
    expect(overviewRes.body.data.kpis.totalRevenue).toBe(0);

    // 5. Register real patient WITH Patient Portal account directly
    const patRes = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        firstName: 'Zara',
        lastName: 'Sheikh',
        dateOfBirth: '1996-03-18',
        gender: 'FEMALE',
        phone: '+91 98250 12345',
        email: 'zara.sheikh@example.in',
        createPortalAccount: true,
        portalPassword: 'PatientPortal@2026',
      });
    expect(patRes.status).toBe(201);
    expect(patRes.body.data.uhid).toMatch(/^LLH-2026-000001$/);

    // 6. Verify the newly registered patient can sign into Patient Portal immediately
    const portalLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'zara.sheikh@example.in',
      password: 'PatientPortal@2026',
    });
    expect(portalLogin.status).toBe(200);
    const portalSummary = await request(app)
      .get('/api/v1/portal/summary')
      .set('Authorization', `Bearer ${portalLogin.body.data.accessToken}`);
    expect(portalSummary.status).toBe(200);
    expect(portalSummary.body.data.patient.uhid).toBe('LLH-2026-000001');
  });
});

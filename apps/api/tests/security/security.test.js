import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { setupTestDatabase, teardownTestDatabase } from '../helpers/testHarness.js';

let app;
let prisma;

async function loginAs(email) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: 'ClinicOS@2026!' });
  expect(res.status).toBe(200);
  return { token: res.body.data.accessToken, user: res.body.data.user };
}

describe('ClinicOS Security & Authorization Tests', () => {
  beforeAll(async () => {
    const ctx = await setupTestDatabase();
    app = ctx.app;
    prisma = ctx.prisma;
  });

  afterAll(async () => {
    await teardownTestDatabase(prisma);
  });

  it('blocks unauthorized patient record access and role escalation', async () => {
    const patientUser = await loginAs('patient@clinicos.dev');
    const hrUser = await loginAs('hr@clinicos.dev');
    const labTech = await loginAs('lab@clinicos.dev');
    const pharmacist = await loginAs('pharmacy@clinicos.dev');

    // Patient cannot access staff patient directory
    const patList = await request(app)
      .get('/api/v1/patients')
      .set('Authorization', `Bearer ${patientUser.token}`);
    expect(patList.status).toBe(403);

    // Patient cannot access another patient's invoice or prescription
    const otherPatient = await prisma.patient.findFirst({ where: { uhid: 'CLN-2026-000004' } });
    const otherInv = await prisma.invoice.findFirst({ where: { patientId: otherPatient.id } });
    const invRes = await request(app)
      .get(`/api/v1/billing/invoices/${otherInv.id}`)
      .set('Authorization', `Bearer ${patientUser.token}`);
    expect(invRes.status).toBe(403);

    // Patient cannot view admin audit logs or create users
    const escalateRes = await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${patientUser.token}`)
      .send({
        email: 'hacker@clinicos.dev',
        password: 'Password@123',
        firstName: 'H',
        lastName: 'K',
        roleNames: ['SUPER_ADMIN'],
      });
    expect(escalateRes.status).toBe(403);

    // HR Manager is strictly blocked from clinical EMR and prescriptions
    const hrEmr = await request(app)
      .get('/api/v1/opd/visits')
      .set('Authorization', `Bearer ${hrUser.token}`);
    expect(hrEmr.status).toBe(403);

    const hrRx = await request(app)
      .get('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${hrUser.token}`);
    expect(hrRx.status).toBe(403);

    // Lab Technician cannot verify lab reports (only authorized reviewer can)
    const pendingOrder = await prisma.labOrder.findFirst({ where: { status: 'ORDERED' } });
    const labVerify = await request(app)
      .post(`/api/v1/laboratory/orders/${pendingOrder.id}/verify`)
      .set('Authorization', `Bearer ${labTech.token}`)
      .send({});
    expect(labVerify.status).toBe(403);

    // Pharmacist cannot sign prescriptions
    const rx = await prisma.prescription.findFirst();
    const pharmSign = await request(app)
      .post(`/api/v1/prescriptions/${rx.id}/sign`)
      .set('Authorization', `Bearer ${pharmacist.token}`);
    expect(pharmSign.status).toBe(403);
  });

  it('rejects cross-tenant forged JWTs and expired authentication sessions', async () => {
    const admin = await loginAs('admin@clinicos.dev');
    const crossTenantJwt = jwt.sign(
      { sub: admin.user.id, tenantId: 'other-hospital-tenant-id', roles: ['SUPER_ADMIN'] },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '5m' }
    );
    const crossRes = await request(app)
      .get('/api/v1/patients')
      .set('Authorization', `Bearer ${crossTenantJwt}`);
    expect(crossRes.status).toBe(403);
    expect(crossRes.body.code).toBe('TENANT_MISMATCH');

    const expiredJwt = jwt.sign(
      { sub: admin.user.id, tenantId: admin.user.tenantId, roles: ['SUPER_ADMIN'] },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '-10s' }
    );
    const expiredRes = await request(app)
      .get('/api/v1/patients')
      .set('Authorization', `Bearer ${expiredJwt}`);
    expect(expiredRes.status).toBe(401);
  });

  it('prevents invalid uploads, expired medicine dispensing, negative stock, and duplicate payment webhooks', async () => {
    const receptionist = await loginAs('reception@clinicos.dev');
    const pharmacist = await loginAs('pharmacy@clinicos.dev');
    const admin = await loginAs('admin@clinicos.dev');
    const pat = await prisma.patient.findFirst({ where: { uhid: 'CLN-2026-000001' } });

    // Invalid executable upload rejected
    const badUpload = await request(app)
      .post(`/api/v1/patients/${pat.id}/documents`)
      .set('Authorization', `Bearer ${receptionist.token}`)
      .attach('file', Buffer.from('MZfakeexe'), { filename: 'malware.exe', contentType: 'application/x-msdownload' });
    expect(badUpload.status).toBe(400);
    expect(badUpload.body.code).toBe('INVALID_FILE_TYPE');

    // Negative stock adjustment rejected
    const med = await prisma.medicine.findFirst({ where: { code: 'MED-ATOR10' }, include: { batches: true } });
    const batch = med.batches[0];
    const negAdjust = await request(app)
      .post(`/api/v1/pharmacy/batches/${batch.id}/adjust`)
      .set('Authorization', `Bearer ${pharmacist.token}`)
      .send({ quantityChange: -(batch.quantityAvailable + 50), reason: 'Test negative stock guard' });
    expect(negAdjust.status).toBe(409);
    expect(negAdjust.body.code).toBe('NEGATIVE_STOCK_PREVENTED');

    // Expired medicine batch blocked from dispensing
    const expiredBatch = await prisma.medicineBatch.create({
      data: {
        tenantId: admin.user.tenantId,
        medicineId: med.id,
        batchNumber: 'B-EXPIRED-TEST',
        expiryDate: new Date('2024-01-01'),
        purchasePrice: 2,
        sellingPrice: 5,
        quantityReceived: 10,
        quantityAvailable: 10,
      },
    });
    const rx = await prisma.prescription.findFirst({ where: { status: 'SIGNED' }, include: { items: true } });
    const dispExp = await request(app)
      .post('/api/v1/pharmacy/dispense')
      .set('Authorization', `Bearer ${pharmacist.token}`)
      .send({
        prescriptionId: rx.id,
        items: [{ prescriptionItemId: rx.items[0].id, batchId: expiredBatch.id, quantity: 1 }],
      });
    expect(dispExp.status).toBe(422);
    expect(dispExp.body.code).toBe('EXPIRED_BATCH_BLOCKED');

    // Duplicate Razorpay webhook idempotency & signature validation
    const inv = await prisma.invoice.findFirst({ where: { paymentStatus: { in: ['PENDING', 'PARTIALLY_PAID'] } } });
    const webhookPayload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_idempotent_001',
            order_id: 'order_test_001',
            amount: 10000, // INR 100
            notes: { tenantId: admin.user.tenantId, invoiceId: inv.id },
          },
        },
      },
    };
    const raw = JSON.stringify(webhookPayload);
    const badWh = await request(app)
      .post('/api/v1/billing/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'invalid_hmac')
      .send(raw);
    expect(badWh.status).toBe(422);

    const validSig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(raw)
      .digest('hex');

    const wh1 = await request(app)
      .post('/api/v1/billing/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .send(raw);
    expect(wh1.status).toBe(200);
    expect(wh1.body.data.deduplicated).toBe(false);

    const wh2 = await request(app)
      .post('/api/v1/billing/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', validSig)
      .send(raw);
    expect(wh2.status).toBe(200);
    expect(wh2.body.data.deduplicated).toBe(true);
  });
});

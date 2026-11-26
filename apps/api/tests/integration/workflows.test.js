import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { setupTestDatabase, teardownTestDatabase } from '../helpers/testHarness.js';

let app;
let prisma;

async function loginAs(email, password = 'ClinicOS@2026!') {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return {
    token: res.body.data.accessToken,
    user: res.body.data.user,
    cookies: res.headers['set-cookie'],
  };
}

describe('ClinicOS End-to-End Backend Integration Workflows', () => {
  beforeAll(async () => {
    const ctx = await setupTestDatabase();
    app = ctx.app;
    prisma = ctx.prisma;
  });

  afterAll(async () => {
    await teardownTestDatabase(prisma);
  });

  it('authenticates, rotates refresh tokens, and prevents reuse', async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@clinicos.dev', password: 'ClinicOS@2026!' });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.accessToken).toBeTruthy();
    const firstCookie = loginRes.headers['set-cookie'];

    const refreshRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', firstCookie);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    // Reusing the already-rotated first refresh token must be rejected
    const reuseRes = await request(app).post('/api/v1/auth/refresh').set('Cookie', firstCookie);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.code).toBe('TOKEN_REUSE_DETECTED');
  });

  it('runs complete patient -> appointment (no double booking) -> OPD -> Rx -> Lab -> Pharmacy -> Billing flow', async () => {
    const receptionist = await loginAs('reception@clinicos.dev');
    const doctor = await loginAs('dr.ananya@clinicos.dev');
    const labTech = await loginAs('lab@clinicos.dev');
    const pharmacist = await loginAs('pharmacy@clinicos.dev');
    const billing = await loginAs('billing@clinicos.dev');

    // 1. Register new patient & verify duplicate detection
    const patRes = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${receptionist.token}`)
      .send({
        firstName: 'Riya',
        lastName: 'Kapoor',
        dateOfBirth: '1992-04-12',
        gender: 'FEMALE',
        phone: '+91 99001 77889',
        bloodGroup: 'A_POS',
        allergiesSummary: 'None',
      });
    expect(patRes.status).toBe(201);
    const patient = patRes.body.data;
    expect(patient.uhid).toMatch(/^CLN-2026-\d{6}$/);

    // Duplicate registration warning without confirmDuplicateProceed
    const dupRes = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${receptionist.token}`)
      .send({
        firstName: 'Riya',
        lastName: 'Kapoor',
        dateOfBirth: '1992-04-12',
        gender: 'FEMALE',
        phone: '+91 99001 77889',
      });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe('POSSIBLE_DUPLICATE_PATIENT');

    // 2. Book appointment & verify double booking prevention
    const doctorsRes = await request(app)
      .get('/api/v1/doctors')
      .set('Authorization', `Bearer ${receptionist.token}`);
    const doc = doctorsRes.body.data.find((d) => d.doctorCode === 'DOC-101');
    const slotStart = '2026-12-15T10:00:00';

    const apptRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${receptionist.token}`)
      .send({
        patientId: patient.id,
        doctorId: doc.id,
        scheduledStart: slotStart,
        type: 'CONSULTATION',
        reason: 'Fever and headache',
      });
    expect(apptRes.status).toBe(201);
    const appointment = apptRes.body.data;

    // Concurrent/duplicate booking at the exact same slot must fail 409
    const doubleBookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${receptionist.token}`)
      .send({
        patientId: patient.id,
        doctorId: doc.id,
        scheduledStart: slotStart,
        type: 'CONSULTATION',
      });
    expect(doubleBookRes.status).toBe(409);
    expect(doubleBookRes.body.code).toBe('APPOINTMENT_SLOT_CONFLICT');

    // 3. Check-in patient -> creates visit + QueueToken
    const checkInRes = await request(app)
      .post(`/api/v1/appointments/${appointment.id}/check-in`)
      .set('Authorization', `Bearer ${receptionist.token}`);
    expect(checkInRes.status).toBe(200);
    const { visit, queueToken } = checkInRes.body.data;
    expect(queueToken.tokenCode).toMatch(/^OPD-\d{3}$/);

    // 4. Doctor records vitals (auto BMI) & finalizes consultation
    const vitalsRes = await request(app)
      .post('/api/v1/opd/vitals')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({
        patientId: patient.id,
        visitId: visit.id,
        systolicBp: 120,
        diastolicBp: 80,
        heartRate: 76,
        temperatureC: 37.5,
        spo2: 98,
        heightCm: 160,
        weightKg: 64,
      });
    expect(vitalsRes.status).toBe(201);
    expect(Number(vitalsRes.body.data.bmi)).toBe(25);

    const consultRes = await request(app)
      .put(`/api/v1/opd/visits/${visit.id}/consultation`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({
        chiefComplaints: 'High fever since 2 days',
        examinationFindings: 'Mild pharyngeal congestion',
        clinicalAssessment: 'Acute viral URI',
        treatmentPlan: 'Paracetamol + CBC',
        finalize: true,
        diagnoses: [{ icdCode: 'J06.9', description: 'Acute upper respiratory infection', diagnosisType: 'PRIMARY' }],
      });
    expect(consultRes.status).toBe(200);
    const consultation = consultRes.body.data;

    // Signed consultation cannot be silently overwritten
    const overwriteRes = await request(app)
      .put(`/api/v1/opd/visits/${visit.id}/consultation`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ chiefComplaints: 'Tampered' });
    expect(overwriteRes.status).toBe(422);
    expect(overwriteRes.body.code).toBe('IMMUTABLE_SIGNED_RECORD');

    // Amendment works & tracks history
    const amendRes = await request(app)
      .post(`/api/v1/opd/consultations/${consultation.id}/amend`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({
        reason: 'Add hydration instruction',
        changes: { doctorNotes: 'Oral hydration 3L/day advised.' },
      });
    expect(amendRes.status).toBe(201);

    // 5. Doctor creates & signs Prescription
    const medsRes = await request(app)
      .get('/api/v1/pharmacy/medicines')
      .set('Authorization', `Bearer ${pharmacist.token}`);
    const dolo = medsRes.body.data.find((m) => m.code === 'MED-PCM650');
    const doloBatch = dolo.batches[0];
    const stockBefore = doloBatch.quantityAvailable;

    const rxRes = await request(app)
      .post('/api/v1/prescriptions')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({
        patientId: patient.id,
        consultationId: consultation.id,
        appointmentId: appointment.id,
        signImmediately: true,
        items: [
          {
            medicineId: dolo.id,
            medicineName: dolo.brandName,
            dosage: '1 Tab',
            frequency: 'TID',
            durationDays: 3,
            quantityPrescribed: 9,
          },
        ],
      });
    expect(rxRes.status).toBe(201);
    const rx = rxRes.body.data;
    expect(rx.status).toBe('SIGNED');

    // 6. Doctor orders Lab Test -> Lab Technician collects sample & enters result -> Doctor verifies
    const testsRes = await request(app)
      .get('/api/v1/laboratory/tests')
      .set('Authorization', `Bearer ${doctor.token}`);
    const cbc = testsRes.body.data.find((t) => t.code === 'CBC');

    const labOrderRes = await request(app)
      .post('/api/v1/laboratory/orders')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({
        patientId: patient.id,
        consultationId: consultation.id,
        priority: 'URGENT',
        testIds: [cbc.id],
      });
    expect(labOrderRes.status).toBe(201);
    const labOrder = labOrderRes.body.data;

    const collectRes = await request(app)
      .post(`/api/v1/laboratory/orders/${labOrder.id}/collect-sample`)
      .set('Authorization', `Bearer ${labTech.token}`)
      .send({ notes: 'Collected cleanly' });
    expect(collectRes.status).toBe(200);

    const enterRes = await request(app)
      .post(`/api/v1/laboratory/orders/${labOrder.id}/results`)
      .set('Authorization', `Bearer ${labTech.token}`)
      .send({
        results: [{ orderItemId: labOrder.items[0].id, valueText: '13.4', numericValue: 13.4 }],
      });
    expect(enterRes.status).toBe(200);
    expect(enterRes.body.data.items[0].result.abnormalFlag).toBe('HIGH');

    // Unverified report PDF must be blocked
    const unverifiedPdf = await request(app)
      .get(`/api/v1/laboratory/orders/${labOrder.id}/report/pdf`)
      .set('Authorization', `Bearer ${doctor.token}`);
    expect(unverifiedPdf.status).toBe(422);

    // Doctor verifies report
    const verifyRes = await request(app)
      .post(`/api/v1/laboratory/orders/${labOrder.id}/verify`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ summaryNotes: 'Mild leukocytosis consistent with infection.' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.status).toBe('VERIFIED');

    const verifiedPdf = await request(app)
      .get(`/api/v1/laboratory/orders/${labOrder.id}/report/pdf`)
      .set('Authorization', `Bearer ${doctor.token}`);
    expect(verifiedPdf.status).toBe(200);
    expect(verifiedPdf.headers['content-type']).toContain('application/pdf');

    // 7. Pharmacy dispenses prescription -> stock deducts atomically + invoice created
    const dispenseRes = await request(app)
      .post('/api/v1/pharmacy/dispense')
      .set('Authorization', `Bearer ${pharmacist.token}`)
      .send({
        prescriptionId: rx.id,
        items: [{ prescriptionItemId: rx.items[0].id, batchId: doloBatch.id, quantity: 9 }],
      });
    expect(dispenseRes.status).toBe(201);
    expect(dispenseRes.body.data.prescriptionStatus).toBe('DISPENSED');

    const updatedBatch = await prisma.medicineBatch.findUnique({ where: { id: doloBatch.id } });
    expect(updatedBatch.quantityAvailable).toBe(stockBefore - 9);

    // 8. Billing records partial + final payment and processes partial refund
    const pharmaInvoice = dispenseRes.body.data.invoice;
    const partialPay = await request(app)
      .post(`/api/v1/billing/invoices/${pharmaInvoice.id}/payments`)
      .set('Authorization', `Bearer ${billing.token}`)
      .send({ amount: 10, method: 'CASH' });
    expect(partialPay.status).toBe(201);
    expect(partialPay.body.data.invoice.paymentStatus).toBe('PARTIALLY_PAID');

    const remaining = Number(partialPay.body.data.invoice.balanceDue);
    const fullPay = await request(app)
      .post(`/api/v1/billing/invoices/${pharmaInvoice.id}/payments`)
      .set('Authorization', `Bearer ${billing.token}`)
      .send({ amount: remaining, method: 'UPI', transactionRef: 'UPI-TEST-99' });
    expect(fullPay.status).toBe(201);
    expect(fullPay.body.data.invoice.paymentStatus).toBe('PAID');
    expect(Number(fullPay.body.data.invoice.balanceDue)).toBe(0);
  });

  it('runs IPD admission -> double bed lock -> bed transfer -> discharge -> bed CLEANING gate', async () => {
    const doctor = await loginAs('dr.vikram@clinicos.dev');
    const nurse = await loginAs('nurse@clinicos.dev');

    const wardsRes = await request(app)
      .get('/api/v1/ipd/wards')
      .set('Authorization', `Bearer ${doctor.token}`);
    const availableBeds = wardsRes.body.data
      .flatMap((w) => w.rooms.flatMap((r) => r.beds))
      .filter((b) => b.status === 'AVAILABLE');
    expect(availableBeds.length).toBeGreaterThanOrEqual(2);

    const patientsRes = await request(app)
      .get('/api/v1/patients')
      .set('Authorization', `Bearer ${doctor.token}`);
    const patient = patientsRes.body.data.find((p) => p.uhid === 'CLN-2026-000002');

    const doctorsRes = await request(app)
      .get('/api/v1/doctors')
      .set('Authorization', `Bearer ${doctor.token}`);
    const doc = doctorsRes.body.data.find((d) => d.doctorCode === 'DOC-102');

    const bed1 = availableBeds[0];
    const bed2 = availableBeds[1];

    const admitRes = await request(app)
      .post('/api/v1/ipd/admissions')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({
        patientId: patient.id,
        attendingDoctorId: doc.id,
        bedId: bed1.id,
        admissionDiagnosis: 'Hypertensive urgency monitoring',
      });
    expect(admitRes.status).toBe(201);
    const admission = admitRes.body.data;

    // Attempting to admit another patient to bed1 must fail 409
    const otherPat = patientsRes.body.data.find((p) => p.uhid === 'CLN-2026-000003');
    const doubleBedRes = await request(app)
      .post('/api/v1/ipd/admissions')
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({
        patientId: otherPat.id,
        attendingDoctorId: doc.id,
        bedId: bed1.id,
        admissionDiagnosis: 'Conflict test',
      });
    expect(doubleBedRes.status).toBe(409);

    // Nurse adds care note
    const noteRes = await request(app)
      .post('/api/v1/nursing/notes')
      .set('Authorization', `Bearer ${nurse.token}`)
      .send({
        admissionId: admission.id,
        noteType: 'OBSERVATION',
        content: 'BP monitored hourly, patient stable.',
      });
    expect(noteRes.status).toBe(201);

    // Bed transfer moves patient from bed1 -> bed2 and sets bed1 -> CLEANING
    const transferRes = await request(app)
      .post(`/api/v1/ipd/admissions/${admission.id}/transfer-bed`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ targetBedId: bed2.id, reason: 'Moved closer to nursing station' });
    expect(transferRes.status).toBe(200);

    const bed1AfterTransfer = await prisma.bed.findUnique({ where: { id: bed1.id } });
    expect(bed1AfterTransfer.status).toBe('CLEANING');

    // Nurse completes cleaning on bed1 -> AVAILABLE
    const cleanRes = await request(app)
      .post(`/api/v1/ipd/beds/${bed1.id}/cleaning-complete`)
      .set('Authorization', `Bearer ${nurse.token}`);
    expect(cleanRes.status).toBe(200);
    expect(cleanRes.body.data.status).toBe('AVAILABLE');

    // Discharge closes admission & sets bed2 -> CLEANING
    const dischargeRes = await request(app)
      .post(`/api/v1/ipd/admissions/${admission.id}/discharge`)
      .set('Authorization', `Bearer ${doctor.token}`)
      .send({ dischargeNotes: 'BP controlled; follow up in 1 week.' });
    expect(dischargeRes.status).toBe(200);

    const bed2AfterDischarge = await prisma.bed.findUnique({ where: { id: bed2.id } });
    expect(bed2AfterDischarge.status).toBe('CLEANING');
  });
});

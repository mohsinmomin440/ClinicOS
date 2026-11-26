import { describe, it, expect } from 'vitest';
import {
  calculateInvoiceTotals,
  calculateInvoicePaymentSummary,
  generateAvailableSlots,
  formatUHID,
  evaluateLabFlag,
  DEFAULT_ROLE_PERMISSIONS,
  ROLES,
  PERMISSIONS,
  hasPermission,
} from '@clinicos/shared';
import { sanitizeMetadata } from '../../src/services/auditService.js';
import { verifyRazorpayWebhookSignature } from '../../src/services/integrationsService.js';
import crypto from 'node:crypto';

describe('ClinicOS API Unit Tests', () => {
  it('verifies decimal-safe billing totals & payment recalculation', () => {
    const totals = calculateInvoiceTotals(
      [
        { description: 'Consultation', quantity: 1, unitPrice: 600, discountPercent: 0, taxRate: 0 },
        { description: 'Medicine', quantity: 3, unitPrice: 12.33, discountPercent: 10, taxRate: 12 },
      ],
      0
    );
    expect(totals.subtotal).toBe(636.99);
    expect(totals.discountAmount).toBe(3.7);
    expect(totals.taxAmount).toBe(3.99);
    expect(totals.totalAmount).toBe(637.28);

    const summary = calculateInvoicePaymentSummary(637.28, [{ amount: 300, status: 'CAPTURED' }], []);
    expect(summary.balanceDue).toBe(337.28);
    expect(summary.paymentStatus).toBe('PARTIALLY_PAID');
  });

  it('prevents overlapping slot availability and blocks leave windows', () => {
    const slots = generateAvailableSlots({
      schedules: [{ isActive: true, startTime: '10:00', endTime: '11:30', slotDurationMinutes: 30 }],
      existingAppointments: [
        {
          status: 'CONFIRMED',
          scheduledStart: '2026-12-10T10:30:00',
          scheduledEnd: '2026-12-10T11:00:00',
        },
      ],
      leaves: [
        {
          startDate: '2026-12-10T11:00:00',
          endDate: '2026-12-10T12:00:00',
        },
      ],
      dateStr: '2026-12-10',
    });
    expect(slots.map((s) => ({ startTime: s.startTime, available: s.available }))).toEqual([
      { startTime: '10:00', available: true },
      { startTime: '10:30', available: false },
    ]);
  });

  it('validates UHID format, lab flagging, RBAC boundaries, and audit sanitization', () => {
    expect(formatUHID('CLN', 2026, 123)).toBe('CLN-2026-000123');
    expect(evaluateLabFlag(250, 120, 200, null, 350)).toBe('HIGH');
    expect(evaluateLabFlag(360, 120, 200, null, 350)).toBe('CRITICAL_HIGH');

    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS[ROLES.PATIENT], PERMISSIONS.PATIENTS_CREATE)).toBe(false);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS[ROLES.HR_MANAGER], PERMISSIONS.PRESCRIPTIONS_READ)).toBe(false);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS[ROLES.PHARMACIST], PERMISSIONS.PHARMACY_DISPENSE)).toBe(true);

    const clean = sanitizeMetadata({ password: 'secret', accessToken: 'abc', action: 'LOGIN', nested: { clinicalNotes: 'private' } });
    expect(clean.password).toBe('[REDACTED]');
    expect(clean.accessToken).toBe('[REDACTED]');
    expect(clean.nested.clinicalNotes).toBe('[REDACTED]');
    expect(clean.action).toBe('LOGIN');
  });

  it('verifies HMAC SHA256 webhook signatures strictly', () => {
    const body = JSON.stringify({ event: 'payment.captured', id: 'evt_1' });
    const secret = 'my_webhook_secret';
    const validSig = crypto.createHmac('sha256', secret).update(body).digest('hex');
    expect(verifyRazorpayWebhookSignature({ rawBody: body, signature: validSig, secret })).toBe(true);
    expect(verifyRazorpayWebhookSignature({ rawBody: body, signature: 'bad_sig', secret })).toBe(false);
  });
});

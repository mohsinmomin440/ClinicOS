import { describe, it, expect } from 'vitest';
import {
  calculateInvoiceTotals,
  calculateInvoicePaymentSummary,
  calculateBMI,
  generateAvailableSlots,
  evaluateLabFlag,
  formatUHID,
  hasPermission,
  DEFAULT_ROLE_PERMISSIONS,
  ROLES,
  PERMISSIONS,
} from '../src/index.js';

describe('@clinicos/shared domain helpers', () => {
  it('computes decimal-safe invoice totals with GST and discounts', () => {
    const result = calculateInvoiceTotals(
      [
        { description: 'OPD Consultation', quantity: 1, unitPrice: 800, discountPercent: 10, taxRate: 0 },
        { description: 'CBC Test', quantity: 2, unitPrice: 350.5, discountAmount: 0, taxRate: 18 },
      ],
      20
    );
    expect(result.subtotal).toBe(1501);
    expect(result.discountAmount).toBe(100);
    expect(result.taxAmount).toBe(126.18);
    expect(result.totalAmount).toBe(1527.18);
  });

  it('recalculates invoice payment summary accurately across partial payments and refunds', () => {
    const partial = calculateInvoicePaymentSummary(1500, [{ amount: 500, status: 'CAPTURED' }], []);
    expect(partial.paidAmount).toBe(500);
    expect(partial.balanceDue).toBe(1000);
    expect(partial.paymentStatus).toBe('PARTIALLY_PAID');

    const paid = calculateInvoicePaymentSummary(
      1500,
      [
        { amount: 500, status: 'CAPTURED' },
        { amount: 1000, status: 'CAPTURED' },
      ],
      []
    );
    expect(paid.balanceDue).toBe(0);
    expect(paid.paymentStatus).toBe('PAID');

    const refunded = calculateInvoicePaymentSummary(
      1500,
      [{ amount: 1500, status: 'CAPTURED' }],
      [{ amount: 500, status: 'PROCESSED' }]
    );
    expect(refunded.paidAmount).toBe(1000);
    expect(refunded.balanceDue).toBe(500);
    expect(refunded.paymentStatus).toBe('PARTIALLY_REFUNDED');
  });

  it('prevents double booking in slot generation and handles holidays/leaves', () => {
    const slots = generateAvailableSlots({
      schedules: [{ isActive: true, startTime: '09:00', endTime: '10:00', slotDurationMinutes: 30 }],
      existingAppointments: [
        {
          status: 'CONFIRMED',
          scheduledStart: '2026-12-01T09:00:00',
          scheduledEnd: '2026-12-01T09:30:00',
        },
      ],
      dateStr: '2026-12-01',
    });
    expect(slots).toHaveLength(2);
    expect(slots[0].available).toBe(false);
    expect(slots[1].available).toBe(true);

    const holidaySlots = generateAvailableSlots({
      schedules: [{ isActive: true, startTime: '09:00', endTime: '10:00', slotDurationMinutes: 30 }],
      isHoliday: true,
      dateStr: '2026-12-01',
    });
    expect(holidaySlots).toHaveLength(0);
  });

  it('evaluates lab abnormal flags, BMI, UHID format, and RBAC separation', () => {
    expect(evaluateLabFlag(18.2, 12, 16, 7, 20)).toBe('HIGH');
    expect(evaluateLabFlag(6.5, 12, 16, 7, 20)).toBe('CRITICAL_LOW');
    expect(calculateBMI(70, 175)).toEqual({ bmi: 22.9, category: 'Normal' });
    expect(formatUHID('CLN', 2026, 42)).toBe('CLN-2026-000042');
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS[ROLES.HR_MANAGER], PERMISSIONS.EMR_READ)).toBe(false);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS[ROLES.LAB_TECHNICIAN], PERMISSIONS.LAB_RESULT_VERIFY)).toBe(false);
    expect(hasPermission(DEFAULT_ROLE_PERMISSIONS[ROLES.DOCTOR], PERMISSIONS.PRESCRIPTIONS_SIGN)).toBe(true);
  });
});

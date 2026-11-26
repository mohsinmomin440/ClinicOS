/**
 * Integer-paise monetary arithmetic helpers to avoid IEEE-754 floating-point drift.
 */
export function toPaise(amount) {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary amount: ${amount}`);
  }
  return Math.round(num * 100);
}

export function fromPaise(paise) {
  return Number((paise / 100).toFixed(2));
}

export function calculateInvoiceTotals(items = [], invoiceDiscountAmount = 0) {
  let subtotalPaise = 0;
  let itemDiscountPaise = 0;
  let taxPaise = 0;

  const computedItems = items.map((item) => {
    const qty = Number(item.quantity ?? 1);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error(`Invalid line item quantity: ${item.quantity}`);
    }
    const unitPricePaise = toPaise(item.unitPrice);
    const lineGrossPaise = Math.round(unitPricePaise * qty);
    const discountPct = Number(item.discountPercent ?? 0);
    const explicitDiscountPaise = item.discountAmount != null ? toPaise(item.discountAmount) : null;
    const lineDiscountPaise =
      explicitDiscountPaise != null
        ? explicitDiscountPaise
        : Math.round((lineGrossPaise * discountPct) / 100);
    const taxablePaise = Math.max(0, lineGrossPaise - lineDiscountPaise);
    const taxRate = Number(item.taxRate ?? 0);
    const lineTaxPaise = Math.round((taxablePaise * taxRate) / 100);
    const lineTotalPaise = taxablePaise + lineTaxPaise;

    subtotalPaise += lineGrossPaise;
    itemDiscountPaise += lineDiscountPaise;
    taxPaise += lineTaxPaise;

    return {
      ...item,
      quantity: qty,
      unitPrice: fromPaise(unitPricePaise),
      discountAmount: fromPaise(lineDiscountPaise),
      taxAmount: fromPaise(lineTaxPaise),
      totalAmount: fromPaise(lineTotalPaise),
    };
  });

  const extraDiscountPaise = toPaise(invoiceDiscountAmount);
  const totalDiscountPaise = itemDiscountPaise + extraDiscountPaise;
  const grandTotalPaise = Math.max(0, subtotalPaise - totalDiscountPaise + taxPaise);

  return {
    items: computedItems,
    subtotal: fromPaise(subtotalPaise),
    discountAmount: fromPaise(totalDiscountPaise),
    taxAmount: fromPaise(taxPaise),
    totalAmount: fromPaise(grandTotalPaise),
  };
}

export function calculateInvoicePaymentSummary(totalAmount, payments = [], refunds = []) {
  const totalPaise = toPaise(totalAmount);
  const paidPaise = payments
    .filter((p) => p.status === 'CAPTURED' || p.status === 'SUCCESS')
    .reduce((acc, p) => acc + toPaise(p.amount), 0);
  const refundedPaise = refunds
    .filter((r) => r.status === 'PROCESSED' || r.status === 'APPROVED')
    .reduce((acc, r) => acc + toPaise(r.amount), 0);

  const netPaidPaise = Math.max(0, paidPaise - refundedPaise);
  const balanceDuePaise = Math.max(0, totalPaise - netPaidPaise);

  let paymentStatus = 'PENDING';
  if (refundedPaise > 0 && netPaidPaise === 0) {
    paymentStatus = 'REFUNDED';
  } else if (refundedPaise > 0 && netPaidPaise < totalPaise) {
    paymentStatus = 'PARTIALLY_REFUNDED';
  } else if (totalPaise > 0 && netPaidPaise >= totalPaise) {
    paymentStatus = 'PAID';
  } else if (netPaidPaise > 0) {
    paymentStatus = 'PARTIALLY_PAID';
  }

  return {
    paidAmount: fromPaise(netPaidPaise),
    refundedAmount: fromPaise(refundedPaise),
    balanceDue: fromPaise(balanceDuePaise),
    paymentStatus,
  };
}

export function calculateBMI(weightKg, heightCm) {
  const w = Number(weightKg);
  const hCm = Number(heightCm);
  if (!Number.isFinite(w) || !Number.isFinite(hCm) || w <= 0 || hCm <= 0) {
    return null;
  }
  const hM = hCm / 100;
  const bmi = Number((w / (hM * hM)).toFixed(1));
  let category = 'Normal';
  if (bmi < 18.5) category = 'Underweight';
  else if (bmi >= 25 && bmi < 30) category = 'Overweight';
  else if (bmi >= 30) category = 'Obese';
  return { bmi, category };
}

export function parseTimeToMinutes(hhmm) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm).trim());
  if (!match) {
    throw new Error(`Invalid HH:MM time format: ${hhmm}`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToHHMM(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function slotsOverlap(startA, endA, startB, endB) {
  return startA < endB && endA > startB;
}

export function generateAvailableSlots({
  schedules = [],
  durationMinutes = 15,
  existingAppointments = [],
  leaves = [],
  isHoliday = false,
  dateStr,
  now = null,
}) {
  if (isHoliday || !schedules.length) return [];

  const slots = [];
  const step = Math.max(5, Number(durationMinutes) || 15);

  for (const sched of schedules) {
    if (!sched.isActive) continue;
    const startMin = parseTimeToMinutes(sched.startTime);
    const endMin = parseTimeToMinutes(sched.endTime);
    const slotDuration = sched.slotDurationMinutes || step;

    for (let cursor = startMin; cursor + slotDuration <= endMin; cursor += slotDuration) {
      const slotStart = cursor;
      const slotEnd = cursor + slotDuration;
      const startTimeStr = minutesToHHMM(slotStart);
      const endTimeStr = minutesToHHMM(slotEnd);

      const slotStartDate = new Date(`${dateStr}T${startTimeStr}:00`);
      const slotEndDate = new Date(`${dateStr}T${endTimeStr}:00`);

      if (now && slotStartDate <= now) {
        continue;
      }

      const onLeave = leaves.some((leave) => {
        const lStart = new Date(leave.startDate);
        const lEnd = new Date(leave.endDate);
        return slotsOverlap(slotStartDate, slotEndDate, lStart, lEnd);
      });
      if (onLeave) continue;

      const conflict = existingAppointments.some((appt) => {
        if (appt.status === 'CANCELLED' || appt.status === 'NO_SHOW') return false;
        const aStart = new Date(appt.scheduledStart);
        const aEnd = new Date(appt.scheduledEnd);
        return slotsOverlap(slotStartDate, slotEndDate, aStart, aEnd);
      });

      slots.push({
        startTime: startTimeStr,
        endTime: endTimeStr,
        scheduledStart: slotStartDate.toISOString(),
        scheduledEnd: slotEndDate.toISOString(),
        available: !conflict,
      });
    }
  }

  return slots;
}

export function evaluateLabFlag(numericValue, refMin, refMax, criticalLow = null, criticalHigh = null) {
  if (numericValue === null || numericValue === undefined || numericValue === '') {
    return 'NORMAL';
  }
  const val = Number(numericValue);
  if (!Number.isFinite(val)) return 'NORMAL';

  if (criticalLow !== null && criticalLow !== undefined && val <= Number(criticalLow)) {
    return 'CRITICAL_LOW';
  }
  if (criticalHigh !== null && criticalHigh !== undefined && val >= Number(criticalHigh)) {
    return 'CRITICAL_HIGH';
  }
  if (refMin !== null && refMin !== undefined && val < Number(refMin)) {
    return 'LOW';
  }
  if (refMax !== null && refMax !== undefined && val > Number(refMax)) {
    return 'HIGH';
  }
  return 'NORMAL';
}

export function formatINR(value) {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatUHID(prefix = 'CLN', year, seq) {
  return `${prefix}-${year}-${String(seq).padStart(6, '0')}`;
}

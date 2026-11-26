export const APPOINTMENT_STATUSES = Object.freeze([
  'REQUESTED',
  'CONFIRMED',
  'CHECKED_IN',
  'WAITING',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
]);

export const ACTIVE_APPOINTMENT_STATUSES = Object.freeze([
  'REQUESTED',
  'CONFIRMED',
  'CHECKED_IN',
  'WAITING',
  'IN_PROGRESS',
]);

export const APPOINTMENT_TYPES = Object.freeze([
  'CONSULTATION',
  'FOLLOW_UP',
  'EMERGENCY',
  'TELEMEDICINE',
  'PROCEDURE',
]);

export const PRESCRIPTION_STATUSES = Object.freeze([
  'DRAFT',
  'SIGNED',
  'PARTIALLY_DISPENSED',
  'DISPENSED',
  'CANCELLED',
]);

export const LAB_ORDER_STATUSES = Object.freeze([
  'ORDERED',
  'SAMPLE_PENDING',
  'COLLECTED',
  'PROCESSING',
  'RESULT_ENTERED',
  'UNDER_REVIEW',
  'VERIFIED',
  'CANCELLED',
]);

export const BED_STATUSES = Object.freeze([
  'AVAILABLE',
  'OCCUPIED',
  'RESERVED',
  'CLEANING',
  'MAINTENANCE',
]);

export const ADMISSION_STATUSES = Object.freeze([
  'ADMITTED',
  'UNDER_TREATMENT',
  'DISCHARGE_INITIATED',
  'DISCHARGED',
  'TRANSFERRED',
]);

export const CHARGE_CATEGORIES = Object.freeze([
  'CONSULTATION',
  'REGISTRATION',
  'LABORATORY',
  'RADIOLOGY',
  'PHARMACY',
  'ROOM_CHARGES',
  'NURSING_CHARGES',
  'PROCEDURES',
  'OTHER_SERVICES',
]);

export const PAYMENT_METHODS = Object.freeze([
  'CASH',
  'UPI',
  'CARD',
  'BANK_TRANSFER',
  'ONLINE',
]);

export const PAYMENT_STATUSES = Object.freeze([
  'PENDING',
  'PARTIALLY_PAID',
  'PAID',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
]);

export const INSURANCE_CLAIM_STATUSES = Object.freeze([
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'APPROVED',
  'PARTIALLY_APPROVED',
  'REJECTED',
  'SETTLED',
]);

export const BLOOD_GROUPS = Object.freeze([
  'A_POS',
  'A_NEG',
  'B_POS',
  'B_NEG',
  'AB_POS',
  'AB_NEG',
  'O_POS',
  'O_NEG',
  'UNKNOWN',
]);

export const GENDERS = Object.freeze(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']);

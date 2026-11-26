# ClinicOS REST & Socket.IO API Specification

## 1. Base Conventions
- Base URL: `/api/v1`
- Auth: `Authorization: Bearer <accessToken>` + HttpOnly refresh cookie (`clinicos_refresh`)
- Success Envelope:
  ```json
  { "success": true, "message": "Operation succeeded", "data": {}, "meta": { "page": 1, "limit": 20, "total": 100 } }
  ```
- Error Envelope:
  ```json
  { "success": false, "message": "Human readable error", "code": "MACHINE_ERROR_CODE", "details": [] }
  ```

## 2. Core API Modules
- `/api/v1/health` & `/api/v1/system/integrations` — DB, Redis, BullMQ, SMTP, S3, Razorpay, SMS/WhatsApp live health & config status.
- `/api/v1/auth` — `login`, `logout`, `refresh`, `forgot-password`, `reset-password`, `change-password`, `me`, `sessions`, `sessions/:id/revoke`, `preferences`.
- `/api/v1/admin` — `users`, `roles`, `permissions`, `departments`, `services`, `settings`, `holidays`, `audit-logs`.
- `/api/v1/doctors` — CRUD, schedules, leaves, calculated available slots (`/:id/available-slots`), performance stats.
- `/api/v1/staff` — directory, profiles, shifts, attendance, leave requests & approvals.
- `/api/v1/patients` — duplicate-check, register (UHID), search/list, profile, timeline, consents, private documents upload/download.
- `/api/v1/appointments` — book (tx lock), reschedule, cancel, status transitions (`check-in`, `start`, `complete`, `no-show`), calendar feed, waiting queue tokens.
- `/api/v1/opd` — visits, queue board, consultation workspace, vitals, diagnoses, clinical notes, amendments.
- `/api/v1/prescriptions` — create draft, sign (doctor-only), amend signed prescription, PDF download.
- `/api/v1/laboratory` — test catalog, panels, orders, sample collection, result entry, reviewer verification gate, verified report PDF.
- `/api/v1/pharmacy` — medicines, batches, expiry/low-stock alerts, dispense against signed Rx, stock adjustments.
- `/api/v1/inventory` — categories, items, suppliers, purchase orders, goods receipts, stock movements ledger.
- `/api/v1/ipd` — wards, rooms, beds, admit (atomic bed lock), transfer bed, progress notes, discharge workflow, cleaning completion.
- `/api/v1/nursing` — assigned patients, vitals, nursing notes, care plans, shift handovers, medication administration records (MAR).
- `/api/v1/billing` — invoices, items, discounts, tax, payments, Razorpay order/verify/webhook (idempotent), refunds, credit notes, PDF receipts/invoices.
- `/api/v1/insurance` — providers, policies, claims workflow, status transitions.
- `/api/v1/notifications` — persisted history, unread count, mark read, mark all read.
- `/api/v1/dashboard` — role-scoped live PostgreSQL aggregates (`admin`, `doctor`, `reception`, `lab`, `pharmacy`, `billing`).
- `/api/v1/reports` — filterable operational/financial reports + CSV & PDF export.
- `/api/v1/portal` — strictly self-scoped Patient Portal endpoints.

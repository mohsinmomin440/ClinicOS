# ClinicOS Architecture Documentation

## 1. System Overview

ClinicOS is a tenant-aware Hospital & Clinic Management SaaS platform built as an npm workspaces monorepo:

- `apps/web`: React 19 + Vite SPA (`.jsx` only) styled with Tailwind CSS and a custom **Claymorphism Design System** modeled after `ClinicOS Claymorphism Hospital Dashboard.png`.
- `apps/api`: Node.js ES Modules REST + Socket.IO backend powered by Express, Prisma ORM, PostgreSQL, Redis, and BullMQ.
- `packages/shared`: Shared constants, RBAC permission definitions, clinical status enums, and deterministic domain validation/calculation helpers shared between frontend and backend.

## 2. Core Architectural Principles

1. **PostgreSQL as Single Source of Truth**: Every clinical, operational, billing, and notification state lives in PostgreSQL. Socket.IO and Redis/BullMQ accelerate delivery and async jobs without holding unpersisted state.
2. **Post-Commit Real-Time Delivery**: Domain services run multi-step mutations inside `prisma.$transaction(..., { isolationLevel: 'Serializable' | 'ReadCommitted' })` and emit Socket.IO events / enqueue BullMQ jobs only after transaction commit, while storing a persistent `Notification` record in PostgreSQL.
3. **Tenant & Record Isolation**: Every query scopes by `tenantId` injected from verified JWT context. Patient portal routes additionally enforce `patient.userId === req.user.id`.
4. **Immutable Clinical & Financial Auditability**:
   - Signed prescriptions and finalized consultations cannot be overwritten in place; corrections generate explicit amendment records.
   - Lab reports cannot be viewed as final until verified by an authorized reviewer (`VERIFIED`).
   - Invoices transition to `PAID` / `PARTIALLY_PAID` strictly through verified server-side `Payment` records using decimal math.
   - Inventory stock deductions use conditional atomic updates preventing negative quantities.

## 3. Department Communication Flow

```
Reception (Register Patient + UHID)
  └──> Appointment Booking (Availability Validation + Slot Lock)
         └──> Check-in + Queue Token (Socket.IO -> Doctor Queue)
                └──> OPD Consultation (Vitals + Notes + Diagnosis)
                       ├──> Lab Order ──> Sample Collection ──> Result Entry ──> Reviewer Verification ──> Doctor/Patient Notification
                       ├──> Signed Prescription ──> Pharmacy Dispensing ──> Atomic Batch Deduction ──> Auto Billing Line Items
                       └──> IPD Admission ──> Atomic Bed Allocation ──> Nursing MAR/Notes ──> Discharge + Bed CLEANING ──> Final Invoice & Payment
```

## 4. Storage & External Integration Strategy

External providers (Razorpay, SMTP, SMS/WhatsApp, S3-compatible object storage) are encapsulated behind provider adapters in `apps/api/src/services/integrations/`. Each reports live configuration status (`CONFIGURED` vs `NOT_CONFIGURED`) via `/api/v1/system/integrations`. When credentials are absent:
- Private file storage uses a protected local private vault (`apps/api/private_uploads/`) served strictly via authenticated, permission-checked, audit-logged download endpoints — never public static URLs.
- Email/SMS/WhatsApp log explicit `NOT_CONFIGURED` delivery audit states rather than claiming messages were sent.
- Razorpay test-mode flows verify HMAC SHA256 signatures and reject unconfigured live attempts cleanly while supporting full cryptographic webhook/signature verification tests.

# ClinicOS — Implementation Project Plan & Architecture Tracker

**Project:** ClinicOS — Complete Real-World Hospital & Clinic Management SaaS Platform  
**Design System:** Claymorphism UI (Source of Truth: `ClinicOS Claymorphism Hospital Dashboard.png`)  
**Workspace:** `D:\BCA\SEM-6\ClinicOS`  
**Last Updated:** 2026-11-26  

---

## 1. Repository & Environment Baseline

- **Existing files preserved:** `ClinicOS Claymorphism Hospital Dashboard.png`
- **Node.js:** v24.22.0 / npm 11.19.1
- **OS / Shell:** Windows 11 PowerShell
- **Verified Local Infrastructure:**
  - PostgreSQL 17.12 (`embedded-postgres` on `localhost:5432`, isolated test cluster on `localhost:5434`) + `docker-compose.yml` (`postgres:16-alpine`)
  - Redis (`redis-memory-server` / Memurai on `localhost:6379`) + `docker-compose.yml` (`redis:7-alpine`)
  - BullMQ Workers: 3 active queues/workers (`clinicos-email`, `clinicos-reminders`, `clinicos-alerts`)
- **External Integrations:**
  - Razorpay (Test mode order/HMAC/webhook idempotency implemented; reports `NOT_CONFIGURED` until `RAZORPAY_KEY_ID` & `RAZORPAY_KEY_SECRET` set)
  - SMTP Email (`nodemailer` implemented; reports `NOT_CONFIGURED` until `SMTP_*` set)
  - SMS / WhatsApp (provider adapter implemented; reports `NOT_CONFIGURED` until credentials set)
  - S3-Compatible Storage (`@aws-sdk/client-s3` implemented with private local vault fallback when `S3_*` not configured)

---

## 2. Phase-by-Phase Implementation Checklist

### Phase 0 — Repository Inspection, Design Study & Planning
- [x] Inspect workspace and preserve `ClinicOS Claymorphism Hospital Dashboard.png`
- [x] Study PNG reference design and extract tokens/layout specification
- [x] Verify Windows PowerShell toolchain
- [x] Create `PROJECT_PLAN.md` & `CLAUDE_CODE_MASTER_PROMPT.md`
- [x] Create `docs/ARCHITECTURE.md`, `docs/DATABASE.md`, `docs/API.md`, `docs/WORKFLOWS.md`, `docs/SECURITY.md`

### Phase 1 — Monorepo Foundation, Database & Claymorphism Design System
- [x] Initialize npm workspaces monorepo (`apps/web`, `apps/api`, `packages/shared`)
- [x] Configure ESLint, Prettier, `.env.example`, `.gitignore`, `docker-compose.yml`
- [x] Configure Express ESM API (`apps/api`) with centralized error handling, Zod validation, security headers, CORS, rate limiting, and startup env validator
- [x] Configure Prisma ORM + PostgreSQL schema, initial SQL migration (`20261126055904_init`), DB constraints, and idempotent seed script
- [x] Configure Redis + BullMQ connection manager & health reporting
- [x] Initialize Vite + React (`.jsx` only) + Tailwind CSS + Lucide + TanStack Query + Zustand + Recharts + FullCalendar + Socket.IO Client
- [x] Build Claymorphism design system (`src/components/clay/*`): `ClayCard`, `ClayButton`, `ClayInput`, `ClayTextarea`, `ClaySelect`, `ClayIconButton`, `ClayBadge`, `ClaySidebarItem`, `ClayStatCard`, `ClayModal`, `ClayDropdown`, `ClayTabs`, `ClayTableContainer`, `ClayChartCard`, `ClayNotification`, `ClaySearchBar`
- [x] Build Light & Dark themes with persisted user preference
- [x] Build responsive AppShell (Desktop sidebar, Tablet compact icon rail, Mobile slide-out drawer, Topbar, Ctrl+K global search)

### Phase 2 — Authentication, RBAC, Sessions & Audit Logging
- [x] JWT access tokens + rotating refresh tokens in PostgreSQL + HttpOnly cookies + reuse family revocation
- [x] bcrypt password hashing, brute-force account lockout, forgot/reset/change password, active session revocation
- [x] 11 roles (`SUPER_ADMIN`..`PATIENT`) + granular module/action permissions enforced server-side
- [x] Tenant isolation & record-level ownership guards + sanitized `AuditLog` persistence

### Phase 3 — Core Hospital Setup, Departments, Doctors & Staff HR
- [x] Hospital settings, Departments, Services catalog, Holidays, Integration status diagnostic API
- [x] Doctors CRUD, weekly shift schedules, leave management, slot availability calculator
- [x] Staff directory, shifts, attendance, leave requests & approvals (isolated from clinical EMR)

### Phase 4 — Patient Management, UHID, Appointments & Queue
- [x] Server-side atomic UHID generator (`CLN-YYYY-NNNNNN`), duplicate-match warning (never auto-merge), DPDP consent log
- [x] Private document vault + S3 adapter with authenticated, audit-logged downloads
- [x] Appointment booking inside `Serializable` transactions validating schedule, leaves, holidays & overlap locks
- [x] Check-in workflow generating `PatientVisit` + daily `QueueToken` + Socket.IO broadcast + FullCalendar views

### Phase 5 — OPD, Electronic Medical Records & Prescriptions
- [x] Walk-in visits, consultation queue, vitals recording with auto BMI
- [x] Signed consultation immutability + traceable `ConsultationAmendment` history + automatic consultation invoice
- [x] Prescriptions lifecycle (`DRAFT` -> `SIGNED` -> `PARTIALLY_DISPENSED`/`DISPENSED`), doctor-only signing, amendments, PDF generation

### Phase 6 — Laboratory Management
- [x] Test catalog, order creation, sample barcoding & collection
- [x] Result entry with automatic abnormal/critical flagging (`NORMAL`, `LOW`, `HIGH`, `CRITICAL_LOW`, `CRITICAL_HIGH`)
- [x] Strict reviewer verification gate (`LAB_RESULT_VERIFY`), amendment logs, verified-only PDF report export

### Phase 7 — Pharmacy & Inventory Management
- [x] Medicine & batch catalog, low-stock & 45-day near-expiry alerts, expired batch blocking
- [x] Prescription dispensing with atomic non-negative stock deduction, `StockMovement` ledger & auto billing
- [x] Suppliers, general inventory items, purchase orders, goods receipt (GRN), stock ledger

### Phase 8 — IPD, Bed Management & Nursing
- [x] Wards, Rooms, Beds (`AVAILABLE`, `OCCUPIED`, `RESERVED`, `CLEANING`, `MAINTENANCE`)
- [x] Atomic single-bed admission allocation + PostgreSQL partial unique index preventing double allocation
- [x] Bed transfers, nursing observations/handovers/escalations, MAR tied to authorized prescriptions
- [x] Discharge workflow -> final charges, discharge summary PDF, admission closure, bed -> `CLEANING` -> authorized cleaning -> `AVAILABLE`

### Phase 9 — Billing, Payments, Refunds & Insurance
- [x] Decimal-safe invoice math, discounts, GST, partial payments, refunds & credit notes, PDF invoices
- [x] Razorpay test-mode order/signature/webhook HMAC verification + payment idempotency
- [x] Insurance providers, patient policies, claims workflow (`DRAFT` -> `SETTLED`)

### Phase 10 — Real-Time Notifications, Background Jobs & Patient Portal
- [x] Authenticated Socket.IO rooms + PostgreSQL `Notification` + `OutboxEvent` post-commit dispatch
- [x] BullMQ workers with retries + failed-job tracking
- [x] Self-scoped Patient Portal (Appointments, Prescriptions, Verified-only Lab Reports, Invoices, Documents)

### Phase 11 — Role Dashboards, Reports & Exports
- [x] Live DB dashboards (Admin matching Claymorphism PNG reference, Doctor, Reception, Lab, Pharmacy, Billing)
- [x] 10+ filterable Reports with CSV & PDF exports

### Phase 12 — Testing, Responsive Playwright Verification & Final Build
- [x] Shared + API Unit tests (`domain.test.js`, `calculations.test.js`)
- [x] API Integration workflow tests (`workflows.test.js` against PostgreSQL 17.12)
- [x] API Security tests (`security.test.js` against PostgreSQL 17.12)
- [x] Web component tests (`clayComponents.test.jsx`)
- [x] Playwright E2E + Responsive verification across all 11 viewports (`320x568` to `3840x2160`)
- [x] ESLint clean (`0` errors, `0` warnings) & Vite production build

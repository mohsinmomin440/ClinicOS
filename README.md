# ClinicOS — Hospital & Clinic Management SaaS Platform

![ClinicOS Dashboard](docs/screenshots/dashboard-main.png)

**ClinicOS** is a complete, real-time, database-backed Hospital & Clinic Management System built as an npm workspaces monorepo with a **Claymorphism UI** (`apps/web`, React JSX + Vite + Tailwind CSS), an **Express ES Modules REST + Socket.IO API** (`apps/api`, Prisma ORM + PostgreSQL + Redis + BullMQ), and shared domain helpers (`packages/shared`).

## 📸 Preview Screenshots

| View | Screenshot |
|------|------------|
| **Main Dashboard (Light)** | ![Dashboard Light](docs/screenshots/dashboard-main.png) |
| **Desktop (1440px)** | ![Desktop 1440](docs/screenshots/dashboard-desktop-1440.png) |
| **Desktop Dark Mode** | ![Desktop Dark](docs/screenshots/dashboard-desktop-dark.png) |
| **Tablet (768px)** | ![Tablet 768](docs/screenshots/dashboard-tablet-768.png) |
| **Mobile (375px)** | ![Mobile 375](docs/screenshots/dashboard-mobile-375.png) |

---

## Core Modules & Connected Department Workflows

- **Authentication & RBAC**: JWT access tokens + HttpOnly rotating refresh tokens with reuse detection, bcrypt password hashing, brute-force account lockout, session management, 11 roles (`SUPER_ADMIN`, `HOSPITAL_ADMIN`, `DOCTOR`, `RECEPTIONIST`, `NURSE`, `LAB_TECHNICIAN`, `PHARMACIST`, `BILLING_STAFF`, `INVENTORY_MANAGER`, `HR_MANAGER`, `PATIENT`), and granular backend permission checks.
- **Patients & Privacy**: Transactional server-side UHID (`CLN-YYYY-NNNNNN`), possible-match duplicate detection (human confirmation required; never auto-merged), DPDP consent logging, and private medical vault document upload/download.
- **Doctors & Scheduling**: Doctor profiles, specialization, fees, weekly schedules, leaves, hospital holidays, and live slot availability calculation.
- **Appointments & Queue**: Serializable transaction double-booking prevention, FullCalendar (Daily/Weekly/Monthly), check-in issuing daily `QueueToken` (`OPD-001`) + `PatientVisit` + real-time Socket.IO events.
- **OPD & Electronic Medical Records (EMR)**: Vitals recording (auto BMI), clinical notes, diagnoses, finalized/signed consultation immutability, traceable amendments, and automated consultation billing.
- **Prescriptions**: Doctor-only digital signing, amendment history preserving original snapshots, PDF export, and automatic Pharmacy queue dispatch.
- **Laboratory**: Test catalog, order creation, sample barcoding/collection, result entry with automatic abnormal/critical flag evaluation, strict reviewer verification gate (unverified results cannot be published as final), amendment logs, and verified PDF reports.
- **Pharmacy & Inventory**: Medicine & batch management, expired batch blocking, atomic non-negative stock deduction on dispensing, partial dispensing, auto-generated pharmacy invoices, suppliers, purchase orders (GRN), and immutable stock movement ledger.
- **IPD & Nursing**: Wards/Rooms/Beds, atomic single-bed allocation with partial unique index protection, bed transfers, nursing observations & shift handovers, Medication Administration Records (MAR) linked to signed prescriptions, discharge summary PDF, and mandatory bed `CLEANING -> AVAILABLE` verification.
- **Billing, Payments & Insurance**: Decimal-safe arithmetic (integer paise), partial payments, Razorpay test-mode order/HMAC/webhook idempotency, credit notes & refunds, PDF tax invoices, and insurance provider/policy/claims tracking.
- **Real-Time & Background Jobs**: PostgreSQL-backed notifications + Outbox events delivered via authenticated Socket.IO rooms + BullMQ/Redis workers.
- **Patient Portal & Reports**: Strictly self-scoped Patient Portal plus 10+ filterable hospital reports with CSV and PDF exports.

---

## Windows PowerShell Quick Start

### 1. Install Dependencies
```powershell
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env` (and `apps/api/.env` if overriding):
```powershell
Copy-Item .env.example .env
```

### 3. Start PostgreSQL & Redis

**Option A — Docker Compose (Recommended in containerized environments):**
```powershell
docker compose up -d
```

**Option B — Built-in Local Development Infrastructure (No Docker / No Admin required):**
```powershell
npm run db:local
```
Leave that terminal running (it starts PostgreSQL 17.12 on `localhost:5432` and Redis/Memurai on `localhost:6379`).

### 4. Clean Live Onboarding (Zero Fake Data — Recommended for Production / Real Use)
```powershell
npm run db:migrate:deploy
npm run db:clean
npm run dev
```
Open `http://localhost:5173` — ClinicOS will automatically open the **Hospital Initialization Wizard (`/setup`)** where you enter your real Hospital Name, Address, Phone, Email, GSTIN, and Super Administrator credentials.

*(Optional: If you ever want sample development demo data instead, run `npm run db:seed` and set `VITE_ENABLE_DEMO_LOGIN=true` in `apps/web/.env`.)*

### 5. Production Build & Single-Server Start
See [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) for Docker & VPS deployment.
```powershell
npm run build
npm run start:prod
```

---

## Development Seed Accounts (Password: `ClinicOS@2026!`)

| Role | Email | Notes |
|---|---|---|
| Super Admin | `admin@clinicos.dev` | Dr. Raj Patel (Full system access) |
| Hospital Admin | `hospital.admin@clinicos.dev` | Priya Nair |
| Doctor | `dr.ananya@clinicos.dev` | General Physician |
| Receptionist | `reception@clinicos.dev` | Patient registration, booking, check-in |
| Nurse | `nurse@clinicos.dev` | Vitals, Nursing notes, MAR, bed cleaning |
| Lab Technician | `lab@clinicos.dev` | Sample collection & result entry |
| Pharmacist | `pharmacy@clinicos.dev` | Dispensing & batch stock |
| Billing Staff | `billing@clinicos.dev` | Invoices, payments, refunds, claims |
| Inventory Manager | `inventory@clinicos.dev` | Items, suppliers, POs, stock ledger |
| HR Manager | `hr@clinicos.dev` | Staff HR (isolated from clinical EMR) |
| Patient Portal | `patient@clinicos.dev` | Sarah Johnson (`CLN-2026-000001`) |

---

## Testing & Verification Commands

```powershell
# Shared domain unit tests + API unit/integration/security tests + Web component tests
npm test

# Linting & Production Build
npm run lint
npm run build

# Playwright End-to-End & 11-Viewport Responsive Suite (requires running dev servers)
npm run test:e2e
```

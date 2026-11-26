# ClinicOS Security, RBAC & Privacy Architecture

## 1. Authentication & Session Controls
- **Passwords**: Hashed with `bcrypt` (cost factor 12). Never returned in API responses or written to logs.
- **Access Tokens**: Short-lived JWT (15m) signed with `JWT_ACCESS_SECRET` carrying `{ sub, tenantId, roles, sessionId }`.
- **Refresh Token Rotation**: 7d opaque/JWT refresh tokens stored as SHA-256 hashes in `RefreshToken` table and delivered via `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies. Reuse of a revoked refresh token revokes the entire token family/session.
- **Brute-Force Protection**: Per-account + per-IP failed attempt counter locks accounts temporarily after 5 consecutive failures and records an `AuditLog` security event.

## 2. 11 Roles & Granular Permissions
1. `SUPER_ADMIN`: Full tenant & system administration.
2. `HOSPITAL_ADMIN`: Full hospital operations, settings, users, departments, reports, audit logs.
3. `DOCTOR`: OPD/IPD clinical care, vitals, EMR, consultation sign-off, prescriptions (create/sign/amend), lab orders, lab verification (when authorized), discharge summaries.
4. `RECEPTIONIST`: Patient registration, UHID, appointment booking/rescheduling/check-in, queue management, basic billing desk view.
5. `NURSE`: Nursing dashboard, vitals, nursing observations, care plans, shift handover, MAR against authorized prescriptions/orders, bed cleaning release.
6. `LAB_TECHNICIAN`: Lab orders queue, sample collection, result entry, report attachment; verification requires explicit `lab:verify` permission.
7. `PHARMACIST`: Medicine catalog, batch management, prescription dispensing, stock adjustments, purchase receiving.
8. `BILLING_STAFF`: Invoices, line items, payments, refunds, credit notes, insurance claims, receipts.
9. `INVENTORY_MANAGER`: General inventory catalog, suppliers, purchase orders, goods receipt, stock transfers/ledger.
10. `HR_MANAGER`: Staff profiles, shifts, attendance, leave approvals (strictly isolated from clinical EMR/prescriptions/lab results).
11. `PATIENT`: Self-service Patient Portal scoped strictly to `patient.userId === req.user.id` (`appointments`, `prescriptions`, `verified lab reports`, `invoices`, `payments`, `documents`, `consents`).

## 3. Data Protection & Indian DPDP Act Alignment
- Explicit consent tracking (`PatientConsent`: purpose, grantedAt, revokedAt, version) captured at registration and portal onboarding.
- Sensitive clinical reads (`patients.read`, `emr.read`, `documents.download`, `audit.read`) write sanitized `AuditLog` entries without storing PII/PHI secrets or tokens.
- Private document downloads authenticate user, verify role + record ownership + tenantId, log access, and stream from private storage with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- ClinicOS follows DPDP data-minimization, purpose-limitation, consent, retention, and breach-logging design practices without claiming formal legal/regulatory certification.

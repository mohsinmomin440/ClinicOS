# ClinicOS Database Architecture (PostgreSQL + Prisma)

## 1. Design Principles

- **Normalized Multi-Tenant Relational Model**: Every clinical, operational, billing, inventory, and security entity is scoped by `tenantId` (`Tenant.id`).
- **Financial Precision**: All monetary fields (`fee`, `unitPrice`, `taxAmount`, `discountAmount`, `totalAmount`, `paidAmount`, `balanceDue`, `purchasePrice`, `sellingPrice`) use `Decimal(12, 2)` — never floating-point types.
- **Concurrency & Data Integrity Guards**:
  - **UHID Sequence (`TenantSequence`)**: Atomic `UPDATE ... SET currentValue = currentValue + 1 RETURNING` inside PostgreSQL transactions guarantees unique `CLN-YYYY-NNNNNN` UHIDs, Admission numbers, Invoice numbers, Order numbers, and Receipt numbers.
  - **Double-Booking Prevention**: Appointments are booked inside `Serializable` transactions checking doctor schedule, leaves, hospital holidays, and overlapping non-cancelled time ranges (`startTime < existingEnd && endTime > existingStart`), backed by a PostgreSQL exclusion/unique slot guard.
  - **Bed Double-Allocation Prevention**: `Bed.status` transitions (`AVAILABLE -> OCCUPIED`) use atomic conditional updates (`updateMany` where `status = 'AVAILABLE'`) plus a partial unique index ensuring at most one active `BedAllocation` (`releasedAt IS NULL`) per `bedId`.
  - **Negative Stock Prevention**: `MedicineBatch.quantityAvailable` and `InventoryItem.quantityOnHand` use atomic `WHERE quantityAvailable >= qty` conditional decrements and a PostgreSQL `CHECK (quantity_available >= 0)` constraint.
  - **Clinical Record Immutability**: `Consultation` (when `isFinalized = true`) and `Prescription` (when `status != 'DRAFT'`) reject destructive overwrites; updates create `ConsultationAmendment` / `PrescriptionAmendment` / `LabResultAmendment` records.

## 2. Entity Groups

1. **Tenancy & Settings**: `Tenant`, `HospitalSettings`, `TenantSequence`, `HospitalHoliday`
2. **Auth, RBAC & Compliance**: `User`, `Role`, `Permission`, `UserRole`, `RolePermission`, `RefreshToken`, `PasswordResetToken`, `AuditLog`
3. **HR, Departments & Doctors**: `Department`, `Staff`, `StaffShift`, `StaffAttendance`, `StaffLeave`, `Doctor`, `DoctorSchedule`, `DoctorLeave`
4. **Patients & Privacy**: `Patient`, `PatientConsent`, `PatientDocument`
5. **Scheduling & OPD**: `Appointment`, `QueueToken`, `PatientVisit`
6. **EMR & Prescriptions**: `Vital`, `Consultation`, `ConsultationAmendment`, `Diagnosis`, `ClinicalNote`, `Prescription`, `PrescriptionItem`, `PrescriptionAmendment`
7. **Laboratory**: `LabTest`, `LabOrder`, `LabOrderItem`, `LabSample`, `LabResult`, `LabResultAmendment`, `LabReport`
8. **Pharmacy & Inventory**: `Medicine`, `MedicineBatch`, `PharmacyDispensing`, `PharmacyDispensingItem`, `Supplier`, `InventoryCategory`, `InventoryItem`, `PurchaseOrder`, `PurchaseOrderItem`, `StockMovement`
9. **IPD & Nursing**: `Ward`, `Room`, `Bed`, `Admission`, `BedAllocation`, `ProgressNote`, `NursingNote`, `CarePlan`, `ShiftHandover`, `MedicationAdministration`
10. **Billing, Payments & Insurance**: `Service`, `Invoice`, `InvoiceItem`, `Payment`, `Refund`, `CreditNote`, `InsuranceProvider`, `InsurancePolicy`, `InsuranceClaim`, `IdempotencyKey`
11. **Real-Time & Outbox**: `Notification`, `OutboxEvent`

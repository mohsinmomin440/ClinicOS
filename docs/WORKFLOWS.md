# ClinicOS Inter-Departmental Workflows

## 1. End-to-End Outpatient (OPD) Journey
1. **Registration (`RECEPTIONIST`)**: Checks duplicate name/phone matches -> confirms new registration -> server generates UHID (`CLN-2026-000001`) + logs DPDP consent.
2. **Appointment & Check-in (`RECEPTIONIST`)**: Books slot validated against DoctorSchedule, DoctorLeave, HospitalHoliday, and active bookings -> checks patient in -> generates `QueueToken` (`OPD-001`) -> emits `appointment:checked_in` & `queue:updated` to Doctor room.
3. **Consultation (`DOCTOR`)**: Starts consultation (`IN_PROGRESS`) -> records `Vital` (auto BMI) -> records complaints, examination, `Diagnosis`, `ClinicalNote` -> finalizes/signs `Consultation`.
4. **Orders (`DOCTOR`)**:
   - **Lab Order**: Creates `LabOrder` (`ORDERED`) -> Lab room notified in real time + optional draft/pending billing items generated.
   - **Prescription**: Creates & signs `Prescription` (`SIGNED`) -> Pharmacy room notified in real time.
5. **Laboratory (`LAB_TECHNICIAN` -> Reviewer `DOCTOR`/`LAB_TECHNICIAN` with `lab:verify`)**:
   - Collects sample (`COLLECTED`) -> enters numeric/text results (`RESULT_ENTERED`, auto abnormal flag vs reference range) -> submits for review (`UNDER_REVIEW`) -> authorized reviewer verifies (`VERIFIED`) -> generates `LabReport` -> Doctor & Patient notified; only `VERIFIED` reports appear as final.
6. **Pharmacy (`PHARMACIST`)**:
   - Retrieves `SIGNED` prescription -> selects non-expired `MedicineBatch` (expired batches blocked) -> dispenses full or partial qty -> transactional stock deduction + `StockMovement` ledger entry + updates `Prescription.status` (`PARTIALLY_DISPENSED`/`DISPENSED`) + appends Pharmacy line items to Patient `Invoice`.
7. **Billing & Payment (`BILLING_STAFF` / `PATIENT`)**:
   - Consolidates Consultation + Lab + Pharmacy charges -> computes Decimal subtotal, discounts, GST, total -> records Payment (`CASH`, `UPI`, `CARD`, `BANK_TRANSFER`, or verified Razorpay `ONLINE`) -> recalculates `paidAmount` & `balanceDue` -> emits `payment:received` & updates invoice status (`PARTIALLY_PAID` / `PAID`).

## 2. Inpatient (IPD) & Nursing Journey
1. **Admission**: Doctor/Admin admits patient -> atomic bed allocation (`AVAILABLE -> OCCUPIED`) -> generates `ADM-YYYY-NNNN` + opens running IPD invoice.
2. **Bed Transfer**: Atomically releases previous bed to `CLEANING` and occupies target `AVAILABLE` bed.
3. **Nursing**: Assigned nurse records scheduled vitals, care notes, shift handovers, escalations, and administers medicines strictly against signed `MedicationOrder`/`PrescriptionItem` records (`MedicationAdministration`).
4. **Discharge**: Doctor/Admin initiates discharge -> calculates room/nursing/procedure charges -> generates discharge summary -> marks `Admission` `DISCHARGED` -> sets `Bed.status = CLEANING` -> requires housekeeping/nurse cleaning completion before bed becomes `AVAILABLE`.

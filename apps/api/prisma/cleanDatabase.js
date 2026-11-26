import { PrismaClient } from '@prisma/client';
import { ensureDatabaseConstraints } from './ensureConstraints.js';

const prisma = new PrismaClient();

async function main() {
  console.log('[ClinicOS Clean] Wiping all demo/seed records for clean live onboarding...');
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "OutboxEvent",
      "Notification",
      "InsuranceClaim",
      "InsurancePolicy",
      "InsuranceProvider",
      "Refund",
      "Payment",
      "InvoiceItem",
      "Invoice",
      "Service",
      "MedicationAdministration",
      "NursingNote",
      "ProgressNote",
      "BedAllocation",
      "Admission",
      "Bed",
      "Room",
      "Ward",
      "StockMovement",
      "PurchaseOrderItem",
      "PurchaseOrder",
      "InventoryItem",
      "InventoryCategory",
      "PharmacyDispensingItem",
      "PharmacyDispensing",
      "MedicineBatch",
      "Medicine",
      "Supplier",
      "LabReport",
      "LabResultAmendment",
      "LabResult",
      "LabSample",
      "LabOrderItem",
      "LabOrder",
      "LabTest",
      "PrescriptionAmendment",
      "PrescriptionItem",
      "Prescription",
      "ClinicalNote",
      "Diagnosis",
      "ConsultationAmendment",
      "Consultation",
      "Vital",
      "PatientVisit",
      "QueueToken",
      "Appointment",
      "PatientDocument",
      "PatientConsent",
      "Patient",
      "DoctorLeave",
      "DoctorSchedule",
      "Doctor",
      "StaffLeave",
      "StaffAttendance",
      "StaffShift",
      "Staff",
      "Department",
      "AuditLog",
      "PasswordResetToken",
      "RefreshToken",
      "UserRole",
      "RolePermission",
      "Permission",
      "Role",
      "User",
      "HospitalHoliday",
      "TenantSequence",
      "HospitalSettings",
      "Tenant"
    RESTART IDENTITY CASCADE;
  `);

  await ensureDatabaseConstraints(prisma);
  console.log('[ClinicOS Clean] Database is completely clean and ready for real Hospital Setup at /setup.');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error('[ClinicOS Clean Error]', err);
    await prisma.$disconnect();
    process.exit(1);
  });

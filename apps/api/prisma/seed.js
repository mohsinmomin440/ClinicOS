import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import {
  ALL_ROLES,
  PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  ROLES,
} from '@clinicos/shared';
import { ensureDatabaseConstraints } from './ensureConstraints.js';

const prisma = new PrismaClient();

export async function seedDatabase(targetPrisma = prisma) {
  await ensureDatabaseConstraints(targetPrisma);

  const devPasswordHash = await bcrypt.hash('ClinicOS@2026!', 10);

  // 1. Primary Tenant: City Care Multispeciality Hospital
  const tenant = await targetPrisma.tenant.upsert({
    where: { slug: 'city-care' },
    update: {},
    create: {
      slug: 'city-care',
      name: 'City Care Multispeciality Hospital',
      legalName: 'City Care Healthcare Pvt. Ltd.',
      registrationNo: 'MH-HOSP-2026-00412',
      address: '42 Healthcare Avenue, Indiranagar, Bengaluru 560038',
      phone: '+91 80 4120 9000',
      email: 'care@citycarehospital.in',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      isOperational: true,
    },
  });

  await targetPrisma.hospitalSettings.upsert({
    where: { tenantId: tenant.id },
    update: {},
    create: {
      tenantId: tenant.id,
      uhidPrefix: 'CLN',
      defaultSlotMinutes: 15,
      appointmentCancelHours: 4,
      gstNumber: '29AABCC1234F1Z5',
      defaultTaxRate: 0,
      dpdpRetentionDays: 2555,
      consentVersion: 'DPDP-2026-v1',
      invoiceTerms: 'All disputes subject to Bengaluru jurisdiction. Retain receipt for insurance claims.',
      workingHoursJson: { start: '08:00', end: '20:00', emergency24x7: true },
    },
  });

  // 2. Permissions & 11 Roles
  const permissionRecords = {};
  for (const code of Object.values(PERMISSIONS)) {
    const [module, ...rest] = code.split(':');
    const action = rest.join(':');
    permissionRecords[code] = await targetPrisma.permission.upsert({
      where: { code },
      update: {},
      create: {
        code,
        module,
        action,
        description: `${module} ${action}`,
      },
    });
  }

  const roleRecords = {};
  for (const roleName of ALL_ROLES) {
    const role = await targetPrisma.role.upsert({
      where: { tenantId_name: { tenantId: tenant.id, name: roleName } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: roleName,
        displayName: roleName
          .split('_')
          .map((w) => w[0] + w.slice(1).toLowerCase())
          .join(' '),
        description: `System role ${roleName}`,
        isSystem: true,
      },
    });
    roleRecords[roleName] = role;

    const permsForRole = DEFAULT_ROLE_PERMISSIONS[roleName] || [];
    for (const pCode of permsForRole) {
      const pRec = permissionRecords[pCode];
      if (!pRec) continue;
      await targetPrisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: pRec.id } },
        update: {},
        create: { roleId: role.id, permissionId: pRec.id },
      });
    }
  }

  // 3. Departments
  const deptDefs = [
    { code: 'GEN_MED', name: 'General Medicine', floor: 'Ground Floor', phoneExt: '101', isClinical: true },
    { code: 'CARDIO', name: 'Cardiology', floor: '2nd Floor', phoneExt: '201', isClinical: true },
    { code: 'DERM', name: 'Dermatology', floor: '1st Floor', phoneExt: '105', isClinical: true },
    { code: 'PED', name: 'Pediatrics', floor: '1st Floor', phoneExt: '108', isClinical: true },
    { code: 'LAB', name: 'Pathology & Laboratory', floor: 'Basement-1', phoneExt: '301', isClinical: true },
    { code: 'PHARM', name: 'Hospital Pharmacy', floor: 'Ground Floor', phoneExt: '110', isClinical: false },
    { code: 'ADMIN', name: 'Administration & HR', floor: '3rd Floor', phoneExt: '401', isClinical: false },
  ];

  const departments = {};
  for (const d of deptDefs) {
    departments[d.code] = await targetPrisma.department.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: d.code } },
      update: {},
      create: { tenantId: tenant.id, ...d },
    });
  }

  // Helper to upsert user + assign role
  async function upsertUserWithRole({ email, firstName, lastName, phone, roleName }) {
    const user = await targetPrisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: email.toLowerCase() } },
      update: {},
      create: {
        tenantId: tenant.id,
        email: email.toLowerCase(),
        passwordHash: devPasswordHash,
        firstName,
        lastName,
        phone,
        isActive: true,
      },
    });
    const role = roleRecords[roleName];
    await targetPrisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      update: {},
      create: { userId: user.id, roleId: role.id },
    });
    return user;
  }

  // 4. Users across all 11 roles
  const superAdmin = await upsertUserWithRole({
    email: 'admin@clinicos.dev',
    firstName: 'Raj',
    lastName: 'Patel',
    phone: '+91 98450 11001',
    roleName: ROLES.SUPER_ADMIN,
  });

  await upsertUserWithRole({
    email: 'hospital.admin@clinicos.dev',
    firstName: 'Priya',
    lastName: 'Nair',
    phone: '+91 98450 11002',
    roleName: ROLES.HOSPITAL_ADMIN,
  });

  const drAnanyaUser = await upsertUserWithRole({
    email: 'dr.ananya@clinicos.dev',
    firstName: 'Ananya',
    lastName: 'Sharma',
    phone: '+91 98450 11003',
    roleName: ROLES.DOCTOR,
  });

  const drVikramUser = await upsertUserWithRole({
    email: 'dr.vikram@clinicos.dev',
    firstName: 'Vikram',
    lastName: 'Rao',
    phone: '+91 98450 11004',
    roleName: ROLES.DOCTOR,
  });

  const drMeeraUser = await upsertUserWithRole({
    email: 'dr.meera@clinicos.dev',
    firstName: 'Meera',
    lastName: 'Iyer',
    phone: '+91 98450 11005',
    roleName: ROLES.DOCTOR,
  });

  const receptionistUser = await upsertUserWithRole({
    email: 'reception@clinicos.dev',
    firstName: 'Kavya',
    lastName: 'Menon',
    phone: '+91 98450 11006',
    roleName: ROLES.RECEPTIONIST,
  });

  const nurseUser = await upsertUserWithRole({
    email: 'nurse@clinicos.dev',
    firstName: 'Sneha',
    lastName: 'Kulkarni',
    phone: '+91 98450 11007',
    roleName: ROLES.NURSE,
  });

  const labUser = await upsertUserWithRole({
    email: 'lab@clinicos.dev',
    firstName: 'Rohan',
    lastName: 'Deshmukh',
    phone: '+91 98450 11008',
    roleName: ROLES.LAB_TECHNICIAN,
  });

  const pharmaUser = await upsertUserWithRole({
    email: 'pharmacy@clinicos.dev',
    firstName: 'Arjun',
    lastName: 'Verma',
    phone: '+91 98450 11009',
    roleName: ROLES.PHARMACIST,
  });

  const billingUser = await upsertUserWithRole({
    email: 'billing@clinicos.dev',
    firstName: 'Neha',
    lastName: 'Gupta',
    phone: '+91 98450 11010',
    roleName: ROLES.BILLING_STAFF,
  });

  const inventoryUser = await upsertUserWithRole({
    email: 'inventory@clinicos.dev',
    firstName: 'Suresh',
    lastName: 'Babu',
    phone: '+91 98450 11011',
    roleName: ROLES.INVENTORY_MANAGER,
  });

  const hrUser = await upsertUserWithRole({
    email: 'hr@clinicos.dev',
    firstName: 'Divya',
    lastName: 'Krishnan',
    phone: '+91 98450 11012',
    roleName: ROLES.HR_MANAGER,
  });

  const patientPortalUser = await upsertUserWithRole({
    email: 'patient@clinicos.dev',
    firstName: 'Sarah',
    lastName: 'Johnson',
    phone: '+91 98450 22001',
    roleName: ROLES.PATIENT,
  });

  // 5. Doctors & Weekly Schedules
  const drAnanya = await targetPrisma.doctor.upsert({
    where: { tenantId_doctorCode: { tenantId: tenant.id, doctorCode: 'DOC-101' } },
    update: {},
    create: {
      tenantId: tenant.id,
      userId: drAnanyaUser.id,
      departmentId: departments.GEN_MED.id,
      doctorCode: 'DOC-101',
      specialization: 'General Physician',
      qualification: 'MBBS, MD (Internal Medicine)',
      registrationNo: 'KMC-88412',
      experienceYears: 9,
      consultationFee: 600,
      followUpFee: 300,
      appointmentDuration: 15,
      phone: drAnanyaUser.phone,
      bio: 'Senior Consultant in Internal Medicine & Preventive Care.',
    },
  });

  const drVikram = await targetPrisma.doctor.upsert({
    where: { tenantId_doctorCode: { tenantId: tenant.id, doctorCode: 'DOC-102' } },
    update: {},
    create: {
      tenantId: tenant.id,
      userId: drVikramUser.id,
      departmentId: departments.CARDIO.id,
      doctorCode: 'DOC-102',
      specialization: 'Cardiologist',
      qualification: 'MBBS, MD, DM (Cardiology)',
      registrationNo: 'KMC-74210',
      experienceYears: 14,
      consultationFee: 1200,
      followUpFee: 600,
      appointmentDuration: 30,
      phone: drVikramUser.phone,
      bio: 'Interventional & Clinical Cardiology Specialist.',
    },
  });

  const drMeera = await targetPrisma.doctor.upsert({
    where: { tenantId_doctorCode: { tenantId: tenant.id, doctorCode: 'DOC-103' } },
    update: {},
    create: {
      tenantId: tenant.id,
      userId: drMeeraUser.id,
      departmentId: departments.DERM.id,
      doctorCode: 'DOC-103',
      specialization: 'Dermatologist',
      qualification: 'MBBS, MD (Dermatology)',
      registrationNo: 'KMC-91045',
      experienceYears: 7,
      consultationFee: 800,
      followUpFee: 400,
      appointmentDuration: 15,
      phone: drMeeraUser.phone,
      bio: 'Clinical Dermatology and Cutaneous Care.',
    },
  });

  for (const doc of [drAnanya, drVikram, drMeera]) {
    const existingSchedules = await targetPrisma.doctorSchedule.count({ where: { doctorId: doc.id } });
    if (existingSchedules === 0) {
      // Monday(1) through Saturday(6) + Sunday(0) morning emergency OPD for demo availability
      for (const dayOfWeek of [0, 1, 2, 3, 4, 5, 6]) {
        await targetPrisma.doctorSchedule.create({
          data: {
            tenantId: tenant.id,
            doctorId: doc.id,
            dayOfWeek,
            startTime: dayOfWeek === 0 ? '09:00' : '08:00',
            endTime: dayOfWeek === 0 ? '13:00' : '20:00',
            slotDurationMinutes: doc.appointmentDuration,
            isActive: true,
          },
        });
      }
    }
  }

  // 6. Staff Records
  const staffDefs = [
    { userId: receptionistUser.id, employeeCode: 'EMP-201', fullName: 'Kavya Menon', jobTitle: 'Senior Front Desk Executive', departmentId: departments.ADMIN.id, phone: receptionistUser.phone, email: receptionistUser.email },
    { userId: nurseUser.id, employeeCode: 'EMP-202', fullName: 'Sneha Kulkarni', jobTitle: 'Head Ward Nurse', departmentId: departments.GEN_MED.id, phone: nurseUser.phone, email: nurseUser.email },
    { userId: labUser.id, employeeCode: 'EMP-203', fullName: 'Rohan Deshmukh', jobTitle: 'Senior Lab Technologist', departmentId: departments.LAB.id, phone: labUser.phone, email: labUser.email },
    { userId: pharmaUser.id, employeeCode: 'EMP-204', fullName: 'Arjun Verma', jobTitle: 'Chief Pharmacist', departmentId: departments.PHARM.id, phone: pharmaUser.phone, email: pharmaUser.email },
    { userId: billingUser.id, employeeCode: 'EMP-205', fullName: 'Neha Gupta', jobTitle: 'Billing & Insurance Officer', departmentId: departments.ADMIN.id, phone: billingUser.phone, email: billingUser.email },
    { userId: inventoryUser.id, employeeCode: 'EMP-206', fullName: 'Suresh Babu', jobTitle: 'Supply Chain & Store Manager', departmentId: departments.ADMIN.id, phone: inventoryUser.phone, email: inventoryUser.email },
    { userId: hrUser.id, employeeCode: 'EMP-207', fullName: 'Divya Krishnan', jobTitle: 'HR & Roster Manager', departmentId: departments.ADMIN.id, phone: hrUser.phone, email: hrUser.email },
  ];

  for (const s of staffDefs) {
    await targetPrisma.staff.upsert({
      where: { tenantId_employeeCode: { tenantId: tenant.id, employeeCode: s.employeeCode } },
      update: {},
      create: { tenantId: tenant.id, ...s },
    });
  }

  // 7. Patients (6 fictional patients)
  const patientDefs = [
    {
      uhid: 'CLN-2026-000001',
      userId: patientPortalUser.id,
      firstName: 'Sarah',
      lastName: 'Johnson',
      dateOfBirth: new Date('1994-05-14'),
      gender: 'FEMALE',
      phone: '+91 98450 22001',
      email: 'patient@clinicos.dev',
      address: '14 Palm Grove, Koramangala, Bengaluru',
      bloodGroup: 'O_POS',
      allergiesSummary: 'Penicillin',
      medicalHistorySummary: 'Seasonal allergic rhinitis',
    },
    {
      uhid: 'CLN-2026-000002',
      firstName: 'Michael',
      lastName: 'Brown',
      dateOfBirth: new Date('1978-11-02'),
      gender: 'MALE',
      phone: '+91 98450 22002',
      email: 'michael.brown@example.in',
      address: '88 MG Road, Bengaluru',
      bloodGroup: 'A_POS',
      allergiesSummary: 'None reported',
      medicalHistorySummary: 'Mild essential hypertension (on dietary control)',
    },
    {
      uhid: 'CLN-2026-000003',
      firstName: 'Emily',
      lastName: 'Davis',
      dateOfBirth: new Date('1999-03-22'),
      gender: 'FEMALE',
      phone: '+91 98450 22003',
      email: 'emily.davis@example.in',
      address: '21 Residency Road, Bengaluru',
      bloodGroup: 'B_POS',
      allergiesSummary: 'Sulfa drugs',
      medicalHistorySummary: 'Eczema flare-ups',
    },
    {
      uhid: 'CLN-2026-000004',
      firstName: 'Aarav',
      lastName: 'Mehta',
      dateOfBirth: new Date('1986-08-19'),
      gender: 'MALE',
      phone: '+91 98450 22004',
      email: 'aarav.mehta@example.in',
      address: '512 Jayanagar 4th Block, Bengaluru',
      bloodGroup: 'AB_POS',
      allergiesSummary: 'None',
      medicalHistorySummary: 'Type 2 Diabetes Mellitus',
    },
    {
      uhid: 'CLN-2026-000005',
      firstName: 'Lakshmi',
      lastName: 'Narayanan',
      dateOfBirth: new Date('1965-01-09'),
      gender: 'FEMALE',
      phone: '+91 98450 22005',
      email: 'lakshmi.n@example.in',
      address: '19 Malleswaram 8th Cross, Bengaluru',
      bloodGroup: 'O_NEG',
      allergiesSummary: 'Aspirin sensitivity',
      medicalHistorySummary: 'Coronary artery disease follow-up',
    },
    {
      uhid: 'CLN-2026-000006',
      firstName: 'Kabir',
      lastName: 'Malhotra',
      dateOfBirth: new Date('2012-07-30'),
      gender: 'MALE',
      phone: '+91 98450 22006',
      email: 'kabir.m@example.in',
      address: '7 Whitefield Main Road, Bengaluru',
      bloodGroup: 'B_NEG',
      allergiesSummary: 'Dust mites',
      medicalHistorySummary: 'Childhood bronchial asthma',
    },
  ];

  const patients = {};
  for (const p of patientDefs) {
    patients[p.uhid] = await targetPrisma.patient.upsert({
      where: { tenantId_uhid: { tenantId: tenant.id, uhid: p.uhid } },
      update: {},
      create: { tenantId: tenant.id, ...p },
    });
  }

  // Ensure UHID sequence reflects seeded patients
  await targetPrisma.tenantSequence.upsert({
    where: { tenantId_key: { tenantId: tenant.id, key: 'UHID_2026' } },
    update: {},
    create: { tenantId: tenant.id, key: 'UHID_2026', currentValue: 6 },
  });

  for (const p of Object.values(patients)) {
    const count = await targetPrisma.patientConsent.count({ where: { patientId: p.id } });
    if (count === 0) {
      await targetPrisma.patientConsent.create({
        data: {
          tenantId: tenant.id,
          patientId: p.id,
          purpose: 'CLINICAL_TREATMENT_AND_DIAGNOSTICS',
          consentVersion: 'DPDP-2026-v1',
          grantedByUserId: receptionistUser.id,
          notes: 'Informed consent captured at hospital registration',
        },
      });
    }
  }

  // 8. Wards, Rooms & Beds (16 beds across 3 wards)
  const wardGen = await targetPrisma.ward.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'WARD-GEN' } },
    update: {},
    create: {
      tenantId: tenant.id,
      departmentId: departments.GEN_MED.id,
      code: 'WARD-GEN',
      name: 'General Medical Ward',
      wardType: 'GENERAL',
      floor: '2nd Floor',
      dailyRate: 1800,
    },
  });

  const wardIcu = await targetPrisma.ward.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'WARD-ICU' } },
    update: {},
    create: {
      tenantId: tenant.id,
      departmentId: departments.CARDIO.id,
      code: 'WARD-ICU',
      name: 'Intensive Care Unit (ICU)',
      wardType: 'ICU',
      floor: '3rd Floor',
      dailyRate: 6500,
    },
  });

  const wardPvt = await targetPrisma.ward.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'WARD-PVT' } },
    update: {},
    create: {
      tenantId: tenant.id,
      departmentId: departments.GEN_MED.id,
      code: 'WARD-PVT',
      name: 'Private Deluxe Suites',
      wardType: 'PRIVATE',
      floor: '4th Floor',
      dailyRate: 4200,
    },
  });

  const roomGen = await targetPrisma.room.upsert({
    where: { tenantId_wardId_roomNumber: { tenantId: tenant.id, wardId: wardGen.id, roomNumber: 'G-201' } },
    update: {},
    create: { tenantId: tenant.id, wardId: wardGen.id, roomNumber: 'G-201', roomType: 'GENERAL_6_BED', dailyRate: 1800 },
  });

  const roomIcu = await targetPrisma.room.upsert({
    where: { tenantId_wardId_roomNumber: { tenantId: tenant.id, wardId: wardIcu.id, roomNumber: 'ICU-301' } },
    update: {},
    create: { tenantId: tenant.id, wardId: wardIcu.id, roomNumber: 'ICU-301', roomType: 'ICU_BAY', dailyRate: 6500 },
  });

  const roomPvt = await targetPrisma.room.upsert({
    where: { tenantId_wardId_roomNumber: { tenantId: tenant.id, wardId: wardPvt.id, roomNumber: 'PVT-401' } },
    update: {},
    create: { tenantId: tenant.id, wardId: wardPvt.id, roomNumber: 'PVT-401', roomType: 'DELUXE_SUITE', dailyRate: 4200 },
  });

  const beds = [];
  for (let i = 1; i <= 6; i++) {
    beds.push(
      await targetPrisma.bed.upsert({
        where: { tenantId_roomId_bedNumber: { tenantId: tenant.id, roomId: roomGen.id, bedNumber: `G-${i}` } },
        update: {},
        create: {
          tenantId: tenant.id,
          roomId: roomGen.id,
          bedNumber: `G-${i}`,
          status: i === 1 ? 'OCCUPIED' : i === 2 ? 'CLEANING' : 'AVAILABLE',
          dailyRate: 1800,
        },
      })
    );
  }
  for (let i = 1; i <= 4; i++) {
    beds.push(
      await targetPrisma.bed.upsert({
        where: { tenantId_roomId_bedNumber: { tenantId: tenant.id, roomId: roomIcu.id, bedNumber: `ICU-${i}` } },
        update: {},
        create: {
          tenantId: tenant.id,
          roomId: roomIcu.id,
          bedNumber: `ICU-${i}`,
          status: i === 1 ? 'OCCUPIED' : 'AVAILABLE',
          dailyRate: 6500,
        },
      })
    );
  }
  for (let i = 1; i <= 4; i++) {
    beds.push(
      await targetPrisma.bed.upsert({
        where: { tenantId_roomId_bedNumber: { tenantId: tenant.id, roomId: roomPvt.id, bedNumber: `P-${i}` } },
        update: {},
        create: {
          tenantId: tenant.id,
          roomId: roomPvt.id,
          bedNumber: `P-${i}`,
          status: 'AVAILABLE',
          dailyRate: 4200,
        },
      })
    );
  }

  // 9. Lab Tests Catalog
  const labTestDefs = [
    { code: 'CBC', name: 'Complete Blood Count (CBC)', category: 'Hematology', sampleType: 'EDTA Whole Blood', unit: 'x10^9/L', refRangeMin: 4.0, refRangeMax: 11.0, refRangeText: 'WBC 4.0 - 11.0', criticalLow: 2.0, criticalHigh: 30.0, price: 450, turnaroundHours: 4 },
    { code: 'HBA1C', name: 'Glycated Hemoglobin (HbA1c)', category: 'Biochemistry', sampleType: 'EDTA Whole Blood', unit: '%', refRangeMin: 4.0, refRangeMax: 5.6, refRangeText: 'Normal < 5.7%', criticalLow: null, criticalHigh: 12.0, price: 650, turnaroundHours: 6 },
    { code: 'LIPID', name: 'Lipid Profile (Total Cholesterol)', category: 'Biochemistry', sampleType: 'Serum', unit: 'mg/dL', refRangeMin: 120, refRangeMax: 200, refRangeText: '< 200 mg/dL', criticalLow: null, criticalHigh: 350, price: 850, turnaroundHours: 6 },
    { code: 'TSH', name: 'Thyroid Stimulating Hormone (TSH)', category: 'Endocrinology', sampleType: 'Serum', unit: 'mIU/L', refRangeMin: 0.4, refRangeMax: 4.2, refRangeText: '0.4 - 4.2 mIU/L', criticalLow: 0.05, criticalHigh: 25.0, price: 550, turnaroundHours: 8 },
    { code: 'LFT', name: 'Liver Function Test (ALT/SGPT)', category: 'Biochemistry', sampleType: 'Serum', unit: 'U/L', refRangeMin: 7, refRangeMax: 56, refRangeText: '7 - 56 U/L', criticalLow: null, criticalHigh: 500, price: 900, turnaroundHours: 6 },
  ];

  const labTests = {};
  for (const t of labTestDefs) {
    labTests[t.code] = await targetPrisma.labTest.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: t.code } },
      update: {},
      create: { tenantId: tenant.id, ...t },
    });
  }

  // 10. Suppliers, Medicines, Batches & General Inventory
  const supplier = await targetPrisma.supplier.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'SUP-MED-01' } },
    update: {},
    create: {
      tenantId: tenant.id,
      code: 'SUP-MED-01',
      name: 'MedPlus Distributors India Pvt Ltd',
      contactPerson: 'Rakesh Jain',
      phone: '+91 80 2234 5511',
      email: 'orders@medplusdist.example.in',
      address: 'Peenya Industrial Estate, Bengaluru',
      gstin: '29AABCM5511K1Z8',
    },
  });

  const medDefs = [
    { code: 'MED-PCM650', genericName: 'Paracetamol', brandName: 'Dolo 650', manufacturer: 'Micro Labs', dosageForm: 'TABLET', strength: '650mg', category: 'Analgesic', reorderLevel: 50, gstPercent: 12, batch: 'B26-PCM1', qty: 240, purchase: 1.8, selling: 3.2, daysToExpiry: 365 },
    { code: 'MED-AMOX500', genericName: 'Amoxicillin', brandName: 'Mox 500', manufacturer: 'Sun Pharma', dosageForm: 'CAPSULE', strength: '500mg', category: 'Antibiotic', reorderLevel: 30, gstPercent: 12, batch: 'B26-AMX1', qty: 120, purchase: 4.5, selling: 8.5, daysToExpiry: 280 },
    { code: 'MED-ATOR10', genericName: 'Atorvastatin', brandName: 'Atorva 10', manufacturer: 'Zydus', dosageForm: 'TABLET', strength: '10mg', category: 'Cardiology', reorderLevel: 40, gstPercent: 12, batch: 'B26-ATR1', qty: 15, purchase: 3.2, selling: 6.5, daysToExpiry: 18 }, // low stock + near expiry alert!
    { code: 'MED-MET500', genericName: 'Metformin', brandName: 'Glycomet 500', manufacturer: 'USV', dosageForm: 'TABLET', strength: '500mg', category: 'Endocrinology', reorderLevel: 40, gstPercent: 5, batch: 'B26-MET1', qty: 180, purchase: 1.4, selling: 2.8, daysToExpiry: 420 },
    { code: 'MED-PAN40', genericName: 'Pantoprazole', brandName: 'Pan 40', manufacturer: 'Alkem', dosageForm: 'TABLET', strength: '40mg', category: 'Gastroenterology', reorderLevel: 40, gstPercent: 12, batch: 'B26-PAN1', qty: 200, purchase: 3.0, selling: 6.0, daysToExpiry: 310 },
  ];

  const medicines = {};
  for (const m of medDefs) {
    const med = await targetPrisma.medicine.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: m.code } },
      update: {},
      create: {
        tenantId: tenant.id,
        code: m.code,
        genericName: m.genericName,
        brandName: m.brandName,
        manufacturer: m.manufacturer,
        dosageForm: m.dosageForm,
        strength: m.strength,
        category: m.category,
        reorderLevel: m.reorderLevel,
        gstPercent: m.gstPercent,
      },
    });
    medicines[m.code] = med;

    await targetPrisma.medicineBatch.upsert({
      where: {
        tenantId_medicineId_batchNumber: {
          tenantId: tenant.id,
          medicineId: med.id,
          batchNumber: m.batch,
        },
      },
      update: {},
      create: {
        tenantId: tenant.id,
        medicineId: med.id,
        supplierId: supplier.id,
        batchNumber: m.batch,
        expiryDate: new Date(Date.now() + m.daysToExpiry * 86400000),
        purchasePrice: m.purchase,
        sellingPrice: m.selling,
        quantityReceived: m.qty,
        quantityAvailable: m.qty,
      },
    });
  }

  const invCat = await targetPrisma.inventoryCategory.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'Surgical Consumables' } },
    update: {},
    create: { tenantId: tenant.id, name: 'Surgical Consumables', description: 'Disposables & Ward Consumables' },
  });

  for (const item of [
    { sku: 'INV-GLV-M', name: 'Sterile Surgical Gloves (Medium)', unit: 'PAIRS', quantityOnHand: 350, reorderLevel: 100, unitCost: 22.0, location: 'Central Store A1' },
    { sku: 'INV-N95', name: 'N95 Medical Respirator Mask', unit: 'PIECES', quantityOnHand: 25, reorderLevel: 50, unitCost: 45.0, location: 'Central Store A2' },
    { sku: 'INV-SYR5', name: 'Disposable Syringe 5ml', unit: 'PIECES', quantityOnHand: 500, reorderLevel: 150, unitCost: 6.5, location: 'Central Store B1' },
  ]) {
    await targetPrisma.inventoryItem.upsert({
      where: { tenantId_sku: { tenantId: tenant.id, sku: item.sku } },
      update: {},
      create: { tenantId: tenant.id, categoryId: invCat.id, ...item },
    });
  }

  // 11. Services & Insurance Providers
  for (const svc of [
    { code: 'SVC-REG', name: 'OPD New Patient Registration', category: 'REGISTRATION', unitPrice: 150, taxRate: 0 },
    { code: 'SVC-ECG', name: '12-Lead Digital ECG', category: 'PROCEDURES', departmentId: departments.CARDIO.id, unitPrice: 450, taxRate: 0 },
    { code: 'SVC-XRAY', name: 'Digital Chest X-Ray PA', category: 'RADIOLOGY', unitPrice: 600, taxRate: 0 },
    { code: 'SVC-NURSE', name: 'Daily Nursing Care Charge', category: 'NURSING_CHARGES', unitPrice: 500, taxRate: 0 },
  ]) {
    await targetPrisma.service.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: svc.code } },
      update: {},
      create: { tenantId: tenant.id, ...svc },
    });
  }

  const insProvider = await targetPrisma.insuranceProvider.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'INS-STAR' } },
    update: {},
    create: {
      tenantId: tenant.id,
      code: 'INS-STAR',
      name: 'Star Health & Allied Insurance',
      contactPerson: 'Claims Desk',
      phone: '1800 425 2255',
      email: 'claims@starhealth.example.in',
    },
  });

  await targetPrisma.insurancePolicy.upsert({
    where: { tenantId_policyNumber: { tenantId: tenant.id, policyNumber: 'SH-POL-881240' } },
    update: {},
    create: {
      tenantId: tenant.id,
      patientId: patients['CLN-2026-000001'].id,
      providerId: insProvider.id,
      policyNumber: 'SH-POL-881240',
      groupNumber: 'CORP-IND-22',
      coverageLimit: 500000,
      coPayPercent: 10,
      validFrom: new Date('2026-01-01'),
      validTo: new Date('2026-12-31'),
    },
  });

  // 12. Sample Appointments, Visits, Consultations, Prescriptions, Lab Orders, IPD Admission & Invoices
  const existingAppts = await targetPrisma.appointment.count({ where: { tenantId: tenant.id } });
  if (existingAppts === 0) {
    const now = new Date();
    const todayDateStr = now.toISOString().slice(0, 10);
    const makeTodayTime = (hh, mm) => new Date(`${todayDateStr}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`);

    // 3 upcoming appointments today matching reference dashboard vibe
    const appt1 = await targetPrisma.appointment.create({
      data: {
        tenantId: tenant.id,
        appointmentNo: 'APT-2026-0001',
        patientId: patients['CLN-2026-000001'].id,
        doctorId: drAnanya.id,
        departmentId: departments.GEN_MED.id,
        bookedById: receptionistUser.id,
        scheduledStart: makeTodayTime(9, 30),
        scheduledEnd: makeTodayTime(9, 45),
        type: 'CONSULTATION',
        status: 'CONFIRMED',
        consultationFee: 600,
        reason: 'Persistent mild fever and seasonal fatigue',
      },
    });

    await targetPrisma.appointment.create({
      data: {
        tenantId: tenant.id,
        appointmentNo: 'APT-2026-0002',
        patientId: patients['CLN-2026-000002'].id,
        doctorId: drVikram.id,
        departmentId: departments.CARDIO.id,
        bookedById: receptionistUser.id,
        scheduledStart: makeTodayTime(10, 15),
        scheduledEnd: makeTodayTime(10, 45),
        type: 'CONSULTATION',
        status: 'REQUESTED',
        consultationFee: 1200,
        reason: 'Routine cardiac evaluation and BP check',
      },
    });

    await targetPrisma.appointment.create({
      data: {
        tenantId: tenant.id,
        appointmentNo: 'APT-2026-0003',
        patientId: patients['CLN-2026-000003'].id,
        doctorId: drMeera.id,
        departmentId: departments.DERM.id,
        bookedById: receptionistUser.id,
        scheduledStart: makeTodayTime(11, 0),
        scheduledEnd: makeTodayTime(11, 15),
        type: 'FOLLOW_UP',
        status: 'CONFIRMED',
        consultationFee: 400,
        reason: 'Eczema follow-up skin assessment',
      },
    });

    // Historical completed appointments over past 25 days for real Patient Analytics chart
    for (let dayOffset = 1; dayOffset <= 25; dayOffset += 3) {
      const d = new Date(now.getTime() - dayOffset * 86400000);
      const dStr = d.toISOString().slice(0, 10);
      const patList = Object.values(patients);
      const pat = patList[dayOffset % patList.length];
      await targetPrisma.appointment.create({
        data: {
          tenantId: tenant.id,
          appointmentNo: `APT-2026-H${String(dayOffset).padStart(3, '0')}`,
          patientId: pat.id,
          doctorId: drAnanya.id,
          departmentId: departments.GEN_MED.id,
          bookedById: receptionistUser.id,
          scheduledStart: new Date(`${dStr}T10:00:00`),
          scheduledEnd: new Date(`${dStr}T10:15:00`),
          type: 'CONSULTATION',
          status: 'COMPLETED',
          consultationFee: 600,
          completedAt: new Date(`${dStr}T10:15:00`),
        },
      });
    }

    // Completed OPD visit + signed prescription + verified lab order for Sarah Johnson (visible in Patient Portal!)
    const visit = await targetPrisma.patientVisit.create({
      data: {
        tenantId: tenant.id,
        visitNo: 'VIS-2026-0001',
        patientId: patients['CLN-2026-000001'].id,
        doctorId: drAnanya.id,
        departmentId: departments.GEN_MED.id,
        visitType: 'OPD',
        status: 'COMPLETED',
        arrivedAt: new Date(now.getTime() - 2 * 86400000),
        completedAt: new Date(now.getTime() - 2 * 86400000 + 25 * 60000),
      },
    });

    await targetPrisma.vital.create({
      data: {
        tenantId: tenant.id,
        patientId: patients['CLN-2026-000001'].id,
        visitId: visit.id,
        recordedById: nurseUser.id,
        systolicBp: 118,
        diastolicBp: 76,
        heartRate: 74,
        temperatureC: 37.1,
        respiratoryRate: 16,
        spo2: 99,
        heightCm: 165,
        weightKg: 60,
        bmi: 22.0,
      },
    });

    const consultation = await targetPrisma.consultation.create({
      data: {
        tenantId: tenant.id,
        visitId: visit.id,
        patientId: patients['CLN-2026-000001'].id,
        doctorId: drAnanya.id,
        chiefComplaints: 'Seasonal viral fever and mild throat irritation for 2 days',
        examinationFindings: 'Throat mildly erythematous, chest clear bilaterally',
        clinicalAssessment: 'Acute viral pharyngitis',
        treatmentPlan: 'Supportive hydration, antipyretic PRN, CBC check',
        isFinalized: true,
        finalizedAt: new Date(now.getTime() - 2 * 86400000 + 25 * 60000),
      },
    });

    await targetPrisma.prescription.create({
      data: {
        tenantId: tenant.id,
        rxNumber: 'RX-2026-0001',
        patientId: patients['CLN-2026-000001'].id,
        doctorId: drAnanya.id,
        consultationId: consultation.id,
        appointmentId: appt1.id,
        status: 'SIGNED',
        signedAt: new Date(now.getTime() - 2 * 86400000 + 25 * 60000),
        signedById: drAnanyaUser.id,
        notes: 'Take after meals with warm water',
        items: {
          create: [
            {
              medicineId: medicines['MED-PCM650'].id,
              medicineName: 'Dolo 650 (Paracetamol 650mg)',
              dosage: '1 Tablet',
              frequency: 'SOS (max 3 times/day)',
              durationDays: 3,
              route: 'ORAL',
              instructions: 'After food if fever > 100F',
              quantityPrescribed: 6,
            },
            {
              medicineId: medicines['MED-PAN40'].id,
              medicineName: 'Pan 40 (Pantoprazole 40mg)',
              dosage: '1 Tablet',
              frequency: 'Once daily before breakfast',
              durationDays: 5,
              route: 'ORAL',
              instructions: '30 mins before breakfast',
              quantityPrescribed: 5,
            },
          ],
        },
      },
    });

    const labOrder = await targetPrisma.labOrder.create({
      data: {
        tenantId: tenant.id,
        orderNumber: 'LAB-2026-0001',
        patientId: patients['CLN-2026-000001'].id,
        doctorId: drAnanya.id,
        consultationId: consultation.id,
        priority: 'ROUTINE',
        status: 'VERIFIED',
        clinicalNotes: 'Rule out bacterial infection',
        items: {
          create: [
            {
              labTestId: labTests.CBC.id,
              testNameSnapshot: labTests.CBC.name,
              priceSnapshot: labTests.CBC.price,
              status: 'VERIFIED',
              assignedTechId: labUser.id,
            },
          ],
        },
      },
      include: { items: true },
    });

    await targetPrisma.labSample.create({
      data: {
        tenantId: tenant.id,
        orderId: labOrder.id,
        barcode: 'SMP-2026-0001',
        sampleType: 'EDTA Whole Blood',
        collectedById: labUser.id,
        collectedAt: new Date(now.getTime() - 2 * 86400000 + 40 * 60000),
        status: 'COLLECTED',
      },
    });

    await targetPrisma.labResult.create({
      data: {
        tenantId: tenant.id,
        orderItemId: labOrder.items[0].id,
        enteredById: labUser.id,
        valueText: '7.4',
        numericValue: 7.4,
        unit: 'x10^9/L',
        referenceRange: '4.0 - 11.0',
        abnormalFlag: 'NORMAL',
        technicianNotes: 'Sample processed cleanly on hematology analyzer',
        verifiedById: drAnanyaUser.id,
        verifiedAt: new Date(now.getTime() - 2 * 86400000 + 180 * 60000),
        isVerified: true,
      },
    });

    await targetPrisma.labReport.create({
      data: {
        tenantId: tenant.id,
        orderId: labOrder.id,
        reportNumber: 'RPT-2026-0001',
        verifiedById: drAnanyaUser.id,
        verifiedAt: new Date(now.getTime() - 2 * 86400000 + 180 * 60000),
        summaryNotes: 'Total WBC within physiological range.',
        isPublished: true,
      },
    });

    // Pending lab order waiting for Lab Technician workflow
    await targetPrisma.labOrder.create({
      data: {
        tenantId: tenant.id,
        orderNumber: 'LAB-2026-0002',
        patientId: patients['CLN-2026-000004'].id,
        doctorId: drAnanya.id,
        priority: 'URGENT',
        status: 'ORDERED',
        clinicalNotes: 'Quarterly diabetes & lipid review',
        items: {
          create: [
            { labTestId: labTests.HBA1C.id, testNameSnapshot: labTests.HBA1C.name, priceSnapshot: labTests.HBA1C.price, status: 'ORDERED' },
            { labTestId: labTests.LIPID.id, testNameSnapshot: labTests.LIPID.name, priceSnapshot: labTests.LIPID.price, status: 'ORDERED' },
          ],
        },
      },
    });

    // Active IPD Admission on occupied bed G-1 & ICU-1
    const bedG1 = beds.find((b) => b.bedNumber === 'G-1');
    const bedIcu1 = beds.find((b) => b.bedNumber === 'ICU-1');

    if (bedG1) {
      const adm1 = await targetPrisma.admission.create({
        data: {
          tenantId: tenant.id,
          admissionNumber: 'ADM-2026-0001',
          patientId: patients['CLN-2026-000004'].id,
          attendingDoctorId: drAnanya.id,
          departmentId: departments.GEN_MED.id,
          currentBedId: bedG1.id,
          admissionType: 'ELECTIVE',
          admissionDiagnosis: 'Uncontrolled hyperglycemia requiring insulin titration',
          status: 'UNDER_TREATMENT',
          admittedAt: new Date(now.getTime() - 2 * 86400000),
        },
      });
      await targetPrisma.bedAllocation.create({
        data: {
          tenantId: tenant.id,
          admissionId: adm1.id,
          bedId: bedG1.id,
          allocatedById: receptionistUser.id,
        },
      });
      await targetPrisma.nursingNote.create({
        data: {
          tenantId: tenant.id,
          admissionId: adm1.id,
          patientId: patients['CLN-2026-000004'].id,
          nurseId: nurseUser.id,
          noteType: 'OBSERVATION',
          content: 'Patient comfortable, blood glucose chart maintained pre-meal.',
          shiftName: 'MORNING',
        },
      });
    }

    if (bedIcu1) {
      const adm2 = await targetPrisma.admission.create({
        data: {
          tenantId: tenant.id,
          admissionNumber: 'ADM-2026-0002',
          patientId: patients['CLN-2026-000005'].id,
          attendingDoctorId: drVikram.id,
          departmentId: departments.CARDIO.id,
          currentBedId: bedIcu1.id,
          admissionType: 'EMERGENCY',
          admissionDiagnosis: 'Unstable angina observation & continuous cardiac telemetry',
          status: 'ADMITTED',
          admittedAt: new Date(now.getTime() - 86400000),
        },
      });
      await targetPrisma.bedAllocation.create({
        data: {
          tenantId: tenant.id,
          admissionId: adm2.id,
          bedId: bedIcu1.id,
          allocatedById: drVikramUser.id,
        },
      });
    }

    // Paid & Pending Invoices with real Payments across recent days
    const inv1 = await targetPrisma.invoice.create({
      data: {
        tenantId: tenant.id,
        invoiceNumber: 'INV-2026-0001',
        patientId: patients['CLN-2026-000001'].id,
        appointmentId: appt1.id,
        issuedById: billingUser.id,
        subtotal: 1050,
        discountAmount: 0,
        taxAmount: 0,
        totalAmount: 1050,
        paidAmount: 1050,
        balanceDue: 0,
        paymentStatus: 'PAID',
        issuedAt: new Date(now.getTime() - 2 * 86400000),
        items: {
          create: [
            { category: 'CONSULTATION', description: 'OPD Consultation — Dr. Ananya Sharma', quantity: 1, unitPrice: 600, discountAmount: 0, taxRate: 0, taxAmount: 0, totalAmount: 600 },
            { category: 'LABORATORY', description: 'Complete Blood Count (CBC)', quantity: 1, unitPrice: 450, discountAmount: 0, taxRate: 0, taxAmount: 0, totalAmount: 450 },
          ],
        },
      },
    });

    await targetPrisma.payment.create({
      data: {
        tenantId: tenant.id,
        receiptNumber: 'REC-2026-0001',
        invoiceId: inv1.id,
        patientId: patients['CLN-2026-000001'].id,
        amount: 1050,
        method: 'UPI',
        status: 'CAPTURED',
        transactionRef: 'UPI-20260428-9981',
        recordedById: billingUser.id,
        paidAt: new Date(),
      },
    });

    const inv2 = await targetPrisma.invoice.create({
      data: {
        tenantId: tenant.id,
        invoiceNumber: 'INV-2026-0002',
        patientId: patients['CLN-2026-000004'].id,
        issuedById: billingUser.id,
        subtotal: 5100,
        discountAmount: 100,
        taxAmount: 0,
        totalAmount: 5000,
        paidAmount: 2500,
        balanceDue: 2500,
        paymentStatus: 'PARTIALLY_PAID',
        issuedAt: new Date(),
        items: {
          create: [
            { category: 'ROOM_CHARGES', description: 'General Ward Room Charge (2 Days)', quantity: 2, unitPrice: 1800, discountAmount: 0, taxRate: 0, taxAmount: 0, totalAmount: 3600 },
            { category: 'LABORATORY', description: 'HbA1c + Lipid Profile', quantity: 1, unitPrice: 1500, discountAmount: 100, taxRate: 0, taxAmount: 0, totalAmount: 1400 },
          ],
        },
      },
    });

    await targetPrisma.payment.create({
      data: {
        tenantId: tenant.id,
        receiptNumber: 'REC-2026-0002',
        invoiceId: inv2.id,
        patientId: patients['CLN-2026-000004'].id,
        amount: 2500,
        method: 'CARD',
        status: 'CAPTURED',
        transactionRef: 'POS-882190',
        recordedById: billingUser.id,
        paidAt: new Date(),
      },
    });

    // Seed welcome notifications
    await targetPrisma.notification.createMany({
      data: [
        {
          tenantId: tenant.id,
          userId: superAdmin.id,
          title: 'Hospital Operations Active',
          message: 'All clinical departments, ICU telemetry, and pharmacy inventory checks are active.',
          type: 'INFO',
          category: 'SYSTEM',
        },
        {
          tenantId: tenant.id,
          userId: superAdmin.id,
          title: 'Low Stock & Near-Expiry Alert',
          message: 'Atorva 10 (Atorvastatin 10mg) batch B26-ATR1 is below reorder level and expires within 30 days.',
          type: 'WARNING',
          category: 'PHARMACY',
        },
        {
          tenantId: tenant.id,
          userId: labUser.id,
          title: 'Urgent Lab Order Received',
          message: 'LAB-2026-0002 (HbA1c, Lipid Profile) ordered for Aarav Mehta.',
          type: 'ALERT',
          category: 'LABORATORY',
        },
      ],
    });
  }

  console.log('[ClinicOS Seed] Seeded City Care Multispeciality Hospital successfully.');
  return { tenantId: tenant.id };
}

const isDirectRun = process.argv[1] && process.argv[1].endsWith('seed.js');
if (isDirectRun) {
  seedDatabase()
    .then(() => prisma.$disconnect())
    .catch(async (err) => {
      console.error('[ClinicOS Seed Error]', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}

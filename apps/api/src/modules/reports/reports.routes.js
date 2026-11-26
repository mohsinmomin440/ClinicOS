import { Router } from 'express';
import { prisma } from '../../config/prisma.js';
import { authenticate, requirePermission } from '../../middleware/auth.js';
import { asyncHandler, sendSuccess, NotFoundError } from '../../utils/errors.js';
import { PERMISSIONS } from '@clinicos/shared';
import { buildCsv, generateGenericReportPdf } from '../../services/pdfService.js';

const router = Router();
router.use(authenticate);

function dateFilter(from, to) {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: new Date(`${from}T00:00:00.000`) } : {}),
    ...(to ? { lte: new Date(`${to}T23:59:59.999`) } : {}),
  };
}

router.get(
  '/:reportType',
  requirePermission(PERMISSIONS.REPORTS_VIEW),
  asyncHandler(async (req, res) => {
    const { reportType } = req.params;
    const { from, to, departmentId, doctorId, status, format = 'json' } = req.query;
    const tenantId = req.tenantId;
    const range = dateFilter(from, to);

    let title = reportType;
    let columns = [];
    let rows = [];

    switch (reportType) {
      case 'patients': {
        title = 'Patient Registration Report';
        columns = ['UHID', 'Name', 'Gender', 'Phone', 'BloodGroup', 'Status', 'RegisteredAt'];
        const list = await prisma.patient.findMany({
          where: { tenantId, deletedAt: null, ...(range ? { registeredAt: range } : {}), ...(status ? { status } : {}) },
          orderBy: { registeredAt: 'desc' },
          take: 500,
        });
        rows = list.map((p) => ({
          UHID: p.uhid,
          Name: `${p.firstName} ${p.lastName}`,
          Gender: p.gender,
          Phone: p.phone,
          BloodGroup: p.bloodGroup,
          Status: p.status,
          RegisteredAt: p.registeredAt.toISOString().slice(0, 10),
        }));
        break;
      }
      case 'appointments': {
        title = 'Appointments Report';
        columns = ['AppointmentNo', 'Patient', 'Doctor', 'Department', 'Scheduled', 'Type', 'Status', 'FeeINR'];
        const list = await prisma.appointment.findMany({
          where: {
            tenantId,
            ...(range ? { scheduledStart: range } : {}),
            ...(departmentId ? { departmentId } : {}),
            ...(doctorId ? { doctorId } : {}),
            ...(status ? { status } : {}),
          },
          include: {
            patient: { select: { firstName: true, lastName: true, uhid: true } },
            doctor: { include: { user: { select: { firstName: true, lastName: true } } } },
            department: { select: { name: true } },
          },
          orderBy: { scheduledStart: 'desc' },
          take: 500,
        });
        rows = list.map((a) => ({
          AppointmentNo: a.appointmentNo,
          Patient: `${a.patient.firstName} ${a.patient.lastName} (${a.patient.uhid})`,
          Doctor: `Dr. ${a.doctor.user.firstName} ${a.doctor.user.lastName}`,
          Department: a.department.name,
          Scheduled: a.scheduledStart.toISOString().slice(0, 16).replace('T', ' '),
          Type: a.type,
          Status: a.status,
          FeeINR: Number(a.consultationFee).toFixed(2),
        }));
        break;
      }
      case 'doctor-performance': {
        title = 'Doctor Performance Report';
        columns = ['DoctorCode', 'Doctor', 'Department', 'TotalAppointments', 'Completed', 'Consultations', 'Prescriptions'];
        const docs = await prisma.doctor.findMany({
          where: { tenantId, ...(departmentId ? { departmentId } : {}) },
          include: {
            user: { select: { firstName: true, lastName: true } },
            department: { select: { name: true } },
            appointments: { where: range ? { scheduledStart: range } : undefined, select: { status: true } },
            _count: { select: { consultations: true, prescriptions: true } },
          },
        });
        rows = docs.map((d) => ({
          DoctorCode: d.doctorCode,
          Doctor: `Dr. ${d.user.firstName} ${d.user.lastName}`,
          Department: d.department.name,
          TotalAppointments: d.appointments.length,
          Completed: d.appointments.filter((a) => a.status === 'COMPLETED').length,
          Consultations: d._count.consultations,
          Prescriptions: d._count.prescriptions,
        }));
        break;
      }
      case 'revenue':
      case 'payments': {
        title = reportType === 'revenue' ? 'Hospital Revenue Report' : 'Payment Collections Report';
        columns = ['ReceiptNo', 'InvoiceNo', 'Patient', 'Method', 'Status', 'AmountINR', 'PaidAt'];
        const list = await prisma.payment.findMany({
          where: { tenantId, ...(range ? { paidAt: range } : {}) },
          include: {
            invoice: { select: { invoiceNumber: true } },
            patient: { select: { firstName: true, lastName: true, uhid: true } },
          },
          orderBy: { paidAt: 'desc' },
          take: 500,
        });
        rows = list.map((p) => ({
          ReceiptNo: p.receiptNumber,
          InvoiceNo: p.invoice.invoiceNumber,
          Patient: `${p.patient.firstName} ${p.patient.lastName}`,
          Method: p.method,
          Status: p.status,
          AmountINR: Number(p.amount).toFixed(2),
          PaidAt: p.paidAt.toISOString().slice(0, 16).replace('T', ' '),
        }));
        break;
      }
      case 'outstanding': {
        title = 'Outstanding Invoices Report';
        columns = ['InvoiceNo', 'Patient', 'UHID', 'TotalINR', 'PaidINR', 'BalanceDueINR', 'Status', 'IssuedAt'];
        const list = await prisma.invoice.findMany({
          where: { tenantId, paymentStatus: { in: ['PENDING', 'PARTIALLY_PAID'] }, ...(range ? { issuedAt: range } : {}) },
          include: { patient: { select: { firstName: true, lastName: true, uhid: true } } },
          orderBy: { issuedAt: 'desc' },
        });
        rows = list.map((i) => ({
          InvoiceNo: i.invoiceNumber,
          Patient: `${i.patient.firstName} ${i.patient.lastName}`,
          UHID: i.patient.uhid,
          TotalINR: Number(i.totalAmount).toFixed(2),
          PaidINR: Number(i.paidAmount).toFixed(2),
          BalanceDueINR: Number(i.balanceDue).toFixed(2),
          Status: i.paymentStatus,
          IssuedAt: i.issuedAt.toISOString().slice(0, 10),
        }));
        break;
      }
      case 'laboratory': {
        title = 'Laboratory Orders & Turnaround Report';
        columns = ['OrderNo', 'Patient', 'Priority', 'Status', 'TestsCount', 'OrderedAt'];
        const list = await prisma.labOrder.findMany({
          where: { tenantId, ...(range ? { orderedAt: range } : {}), ...(status ? { status } : {}) },
          include: { patient: { select: { firstName: true, lastName: true } }, _count: { select: { items: true } } },
          orderBy: { orderedAt: 'desc' },
        });
        rows = list.map((o) => ({
          OrderNo: o.orderNumber,
          Patient: `${o.patient.firstName} ${o.patient.lastName}`,
          Priority: o.priority,
          Status: o.status,
          TestsCount: o._count.items,
          OrderedAt: o.orderedAt.toISOString().slice(0, 10),
        }));
        break;
      }
      case 'pharmacy-sales': {
        title = 'Pharmacy Dispensing & Sales Report';
        columns = ['DispenseNo', 'Patient', 'RxNo', 'Items', 'TotalINR', 'DispensedAt'];
        const list = await prisma.pharmacyDispensing.findMany({
          where: { tenantId, ...(range ? { dispensedAt: range } : {}) },
          include: {
            patient: { select: { firstName: true, lastName: true } },
            prescription: { select: { rxNumber: true } },
            _count: { select: { items: true } },
          },
          orderBy: { dispensedAt: 'desc' },
        });
        rows = list.map((d) => ({
          DispenseNo: d.dispenseNumber,
          Patient: `${d.patient.firstName} ${d.patient.lastName}`,
          RxNo: d.prescription.rxNumber,
          Items: d._count.items,
          TotalINR: Number(d.totalAmount).toFixed(2),
          DispensedAt: d.dispensedAt.toISOString().slice(0, 16).replace('T', ' '),
        }));
        break;
      }
      case 'inventory': {
        title = 'Hospital Inventory Status Report';
        columns = ['SKU', 'ItemName', 'Unit', 'OnHand', 'ReorderLevel', 'UnitCostINR', 'Location'];
        const list = await prisma.inventoryItem.findMany({ where: { tenantId, isActive: true }, orderBy: { name: 'asc' } });
        rows = list.map((i) => ({
          SKU: i.sku,
          ItemName: i.name,
          Unit: i.unit,
          OnHand: i.quantityOnHand,
          ReorderLevel: i.reorderLevel,
          UnitCostINR: Number(i.unitCost).toFixed(2),
          Location: i.location || '-',
        }));
        break;
      }
      case 'bed-occupancy': {
        title = 'Bed Occupancy Report';
        columns = ['Ward', 'Room', 'Bed', 'Status', 'DailyRateINR'];
        const list = await prisma.bed.findMany({
          where: { tenantId },
          include: { room: { include: { ward: true } } },
          orderBy: { bedNumber: 'asc' },
        });
        rows = list.map((b) => ({
          Ward: b.room.ward.name,
          Room: b.room.roomNumber,
          Bed: b.bedNumber,
          Status: b.status,
          DailyRateINR: Number(b.dailyRate).toFixed(2),
        }));
        break;
      }
      case 'admissions': {
        title = 'Inpatient Admission & Discharge Report';
        columns = ['AdmissionNo', 'Patient', 'Doctor', 'Type', 'Status', 'AdmittedAt', 'DischargedAt'];
        const list = await prisma.admission.findMany({
          where: { tenantId, ...(range ? { admittedAt: range } : {}), ...(status ? { status } : {}) },
          include: {
            patient: { select: { firstName: true, lastName: true } },
            attendingDoctor: { include: { user: { select: { firstName: true, lastName: true } } } },
          },
          orderBy: { admittedAt: 'desc' },
        });
        rows = list.map((a) => ({
          AdmissionNo: a.admissionNumber,
          Patient: `${a.patient.firstName} ${a.patient.lastName}`,
          Doctor: `Dr. ${a.attendingDoctor.user.firstName} ${a.attendingDoctor.user.lastName}`,
          Type: a.admissionType,
          Status: a.status,
          AdmittedAt: a.admittedAt.toISOString().slice(0, 10),
          DischargedAt: a.dischargedAt ? a.dischargedAt.toISOString().slice(0, 10) : '-',
        }));
        break;
      }
      default:
        throw new NotFoundError(`Unknown report type: ${reportType}`);
    }

    if (format === 'csv') {
      const csv = buildCsv(columns, rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="clinicos-${reportType}.csv"`);
      return res.send(csv);
    }

    if (format === 'pdf') {
      const hospital = await prisma.tenant.findUnique({ where: { id: tenantId } });
      const pdf = await generateGenericReportPdf({ hospital, title, columns, rows });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="clinicos-${reportType}.pdf"`);
      return res.send(pdf);
    }

    return sendSuccess(res, {
      message: `${title} generated`,
      data: { title, columns, rows, count: rows.length },
    });
  })
);

export default router;

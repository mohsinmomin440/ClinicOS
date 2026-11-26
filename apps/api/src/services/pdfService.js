import PDFDocument from 'pdfkit';

function buildPdfBuffer(renderFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 45 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    renderFn(doc);
    doc.end();
  });
}

function drawHeader(doc, { hospitalName, address, phone, title, referenceNo, dateText }) {
  doc
    .fontSize(18)
    .fillColor('#0F766E')
    .text(hospitalName || 'ClinicOS Multispeciality Hospital', { align: 'left' });
  doc
    .fontSize(9)
    .fillColor('#475569')
    .text([address, phone].filter(Boolean).join(' | ') || 'Hospital Management System');
  doc.moveDown(0.5);
  doc
    .moveTo(45, doc.y)
    .lineTo(550, doc.y)
    .strokeColor('#CBD5E1')
    .stroke();
  doc.moveDown(0.6);

  doc.fontSize(14).fillColor('#1E293B').text(title, { continued: false });
  doc
    .fontSize(10)
    .fillColor('#64748B')
    .text(`Ref: ${referenceNo}   |   Date: ${dateText}`);
  doc.moveDown(0.8);
}

export async function generatePrescriptionPdf({ hospital, prescription }) {
  return buildPdfBuffer((doc) => {
    drawHeader(doc, {
      hospitalName: hospital?.name,
      address: hospital?.address,
      phone: hospital?.phone,
      title: 'MEDICAL PRESCRIPTION',
      referenceNo: prescription.rxNumber,
      dateText: new Date(prescription.signedAt || prescription.createdAt).toLocaleString('en-IN'),
    });

    const p = prescription.patient;
    const d = prescription.doctor;
    doc.fontSize(10).fillColor('#1E293B');
    doc.text(`Patient: ${p.firstName} ${p.lastName} (UHID: ${p.uhid})   |   Gender: ${p.gender}`);
    doc.text(`Prescribing Doctor: Dr. ${d.user.firstName} ${d.user.lastName} (${d.specialization}, Reg: ${d.registrationNo})`);
    doc.text(`Status: ${prescription.status}`);
    doc.moveDown(0.8);

    doc.fontSize(11).fillColor('#0F766E').text('Prescribed Medications', { underline: true });
    doc.moveDown(0.4);

    prescription.items.forEach((item, idx) => {
      doc
        .fontSize(10)
        .fillColor('#0F172A')
        .text(`${idx + 1}. ${item.medicineName} — ${item.dosage} (${item.route})`);
      doc
        .fontSize(9)
        .fillColor('#475569')
        .text(
          `   Frequency: ${item.frequency} | Duration: ${item.durationDays} days | Qty: ${item.quantityPrescribed}${
            item.instructions ? ` | Instructions: ${item.instructions}` : ''
          }`
        );
      doc.moveDown(0.35);
    });

    if (prescription.notes) {
      doc.moveDown(0.5);
      doc.fontSize(10).fillColor('#1E293B').text(`Clinical Notes: ${prescription.notes}`);
    }

    doc.moveDown(1.5);
    doc
      .fontSize(9)
      .fillColor('#64748B')
      .text(
        prescription.signedAt
          ? `Digitally signed by Dr. ${d.user.firstName} ${d.user.lastName} on ${new Date(
              prescription.signedAt
            ).toLocaleString('en-IN')}`
          : 'DRAFT PRESCRIPTION — NOT YET SIGNED'
      );
  });
}

export async function generateLabReportPdf({ hospital, order }) {
  return buildPdfBuffer((doc) => {
    drawHeader(doc, {
      hospitalName: hospital?.name,
      address: hospital?.address,
      phone: hospital?.phone,
      title: 'VERIFIED LABORATORY REPORT',
      referenceNo: order.report?.reportNumber || order.orderNumber,
      dateText: new Date(order.report?.verifiedAt || order.updatedAt).toLocaleString('en-IN'),
    });

    const p = order.patient;
    const d = order.doctor;
    doc.fontSize(10).fillColor('#1E293B');
    doc.text(`Patient: ${p.firstName} ${p.lastName} (UHID: ${p.uhid})`);
    doc.text(`Referring Physician: Dr. ${d.user.firstName} ${d.user.lastName} (${d.specialization})`);
    doc.text(`Order No: ${order.orderNumber}   |   Priority: ${order.priority}`);
    doc.moveDown(0.8);

    doc.fontSize(11).fillColor('#0F766E').text('Investigation Results', { underline: true });
    doc.moveDown(0.4);

    for (const item of order.items) {
      const res = item.result;
      doc.fontSize(10).fillColor('#0F172A').text(`${item.testNameSnapshot}`);
      if (res) {
        const flagColor = res.abnormalFlag === 'NORMAL' ? '#047857' : '#DC2626';
        doc
          .fontSize(9)
          .fillColor('#334155')
          .text(`   Result: ${res.valueText} ${res.unit || ''}   |   Ref Range: ${res.referenceRange || 'N/A'}`, {
            continued: true,
          })
          .fillColor(flagColor)
          .text(`   [${res.abnormalFlag}]`);
        if (res.technicianNotes) {
          doc.fontSize(8.5).fillColor('#64748B').text(`   Note: ${res.technicianNotes}`);
        }
      }
      doc.moveDown(0.4);
    }

    if (order.report?.summaryNotes) {
      doc.moveDown(0.5);
      doc.fontSize(10).fillColor('#1E293B').text(`Pathologist / Reviewer Summary: ${order.report.summaryNotes}`);
    }
    doc.moveDown(1.2);
    doc
      .fontSize(9)
      .fillColor('#047857')
      .text(`Status: VERIFIED FINAL REPORT   |   Verified At: ${new Date(order.report.verifiedAt).toLocaleString('en-IN')}`);
  });
}

export async function generateInvoicePdf({ hospital, invoice }) {
  return buildPdfBuffer((doc) => {
    drawHeader(doc, {
      hospitalName: hospital?.name,
      address: hospital?.address,
      phone: hospital?.phone,
      title: 'TAX INVOICE & PAYMENT SUMMARY',
      referenceNo: invoice.invoiceNumber,
      dateText: new Date(invoice.issuedAt).toLocaleString('en-IN'),
    });

    const p = invoice.patient;
    doc.fontSize(10).fillColor('#1E293B');
    doc.text(`Patient: ${p.firstName} ${p.lastName} (UHID: ${p.uhid})   |   Phone: ${p.phone}`);
    doc.text(`Payment Status: ${invoice.paymentStatus}`);
    doc.moveDown(0.8);

    doc.fontSize(11).fillColor('#0F766E').text('Line Items', { underline: true });
    doc.moveDown(0.4);

    invoice.items.forEach((item, idx) => {
      doc
        .fontSize(9.5)
        .fillColor('#0F172A')
        .text(
          `${idx + 1}. [${item.category}] ${item.description} — Qty ${item.quantity} × INR ${Number(
            item.unitPrice
          ).toFixed(2)} = INR ${Number(item.totalAmount).toFixed(2)}`
        );
    });

    doc.moveDown(0.8);
    doc.fontSize(10).fillColor('#1E293B');
    doc.text(`Subtotal: INR ${Number(invoice.subtotal).toFixed(2)}`);
    doc.text(`Discount: INR ${Number(invoice.discountAmount).toFixed(2)}`);
    doc.text(`Tax (GST): INR ${Number(invoice.taxAmount).toFixed(2)}`);
    doc.fontSize(12).fillColor('#0F766E').text(`Total Amount: INR ${Number(invoice.totalAmount).toFixed(2)}`);
    doc.fontSize(10).fillColor('#047857').text(`Paid Amount: INR ${Number(invoice.paidAmount).toFixed(2)}`);
    doc.fontSize(10).fillColor('#B91C1C').text(`Balance Due: INR ${Number(invoice.balanceDue).toFixed(2)}`);

    if (invoice.payments?.length) {
      doc.moveDown(0.8);
      doc.fontSize(10).fillColor('#1E293B').text('Recorded Payments:', { underline: true });
      for (const pay of invoice.payments) {
        doc
          .fontSize(9)
          .fillColor('#475569')
          .text(
            `• ${pay.receiptNumber} | ${pay.method} | INR ${Number(pay.amount).toFixed(2)} | ${pay.status} | ${new Date(
              pay.paidAt
            ).toLocaleString('en-IN')}`
          );
      }
    }
  });
}

export async function generateDischargeSummaryPdf({ hospital, admission }) {
  return buildPdfBuffer((doc) => {
    drawHeader(doc, {
      hospitalName: hospital?.name,
      address: hospital?.address,
      phone: hospital?.phone,
      title: 'INPATIENT DISCHARGE SUMMARY',
      referenceNo: admission.admissionNumber,
      dateText: new Date(admission.dischargedAt || admission.updatedAt).toLocaleString('en-IN'),
    });

    const p = admission.patient;
    const d = admission.attendingDoctor;
    doc.fontSize(10).fillColor('#1E293B');
    doc.text(`Patient: ${p.firstName} ${p.lastName} (UHID: ${p.uhid})   |   Blood Group: ${p.bloodGroup}`);
    doc.text(`Attending Doctor: Dr. ${d.user.firstName} ${d.user.lastName} (${d.specialization})`);
    doc.text(`Admitted: ${new Date(admission.admittedAt).toLocaleString('en-IN')}`);
    if (admission.dischargedAt) {
      doc.text(`Discharged: ${new Date(admission.dischargedAt).toLocaleString('en-IN')}`);
    }
    doc.moveDown(0.7);
    doc.fontSize(10.5).fillColor('#0F766E').text('Admission Diagnosis:');
    doc.fontSize(10).fillColor('#1E293B').text(admission.admissionDiagnosis);
    doc.moveDown(0.5);

    if (admission.dischargeNotes) {
      doc.fontSize(10.5).fillColor('#0F766E').text('Discharge Advice & Follow-up:');
      doc.fontSize(10).fillColor('#1E293B').text(admission.dischargeNotes);
    }
  });
}

export async function generateGenericReportPdf({ hospital, title, columns, rows }) {
  return buildPdfBuffer((doc) => {
    drawHeader(doc, {
      hospitalName: hospital?.name,
      address: hospital?.address,
      phone: hospital?.phone,
      title: title.toUpperCase(),
      referenceNo: `RPT-${Date.now()}`,
      dateText: new Date().toLocaleString('en-IN'),
    });

    doc.fontSize(9.5).fillColor('#0F766E').text(columns.join('  |  '));
    doc.moveDown(0.4);
    for (const row of rows.slice(0, 200)) {
      doc
        .fontSize(8.5)
        .fillColor('#1E293B')
        .text(columns.map((col) => String(row[col] ?? '-')).join('  |  '));
    }
  });
}

export function buildCsv(columns, rows) {
  const escape = (val) => {
    const str = String(val ?? '');
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const header = columns.map(escape).join(',');
  const body = rows.map((r) => columns.map((c) => escape(r[c])).join(',')).join('\n');
  return `${header}\n${body}\n`;
}

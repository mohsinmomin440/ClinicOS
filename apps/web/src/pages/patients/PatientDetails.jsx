import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Upload, Download, FileText, Calendar, Pill, FlaskConical, Receipt } from 'lucide-react';
import { api } from '@/services/api';
import { formatDate, formatDateTime, formatINR, getApiErrorMessage } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { PERMISSIONS } from '@clinicos/shared';
import { ClayCard, ClayButton, ClayBadge, ClayTabs, ClayInput, ClaySelect, statusTone } from '@/components/clay';
import { PageHeader, SkeletonTable, ErrorState } from '@/components/ui/States';

export function PatientDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();
  const [tab, setTab] = useState('overview');
  const [uploadTitle, setUploadTitle] = useState('');
  const [docType, setDocType] = useState('MEDICAL_REPORT');
  const [fileObj, setFileObj] = useState(null);

  const { data: patient, isLoading, isError, refetch } = useQuery({
    queryKey: ['patient', id],
    queryFn: async () => {
      const res = await api.get(`/patients/${id}`);
      return res.data.data;
    },
  });

  const uploadMut = useMutation({
    mutationFn: async () => {
      const formData = new FormData();
      formData.append('file', fileObj);
      formData.append('title', uploadTitle || fileObj?.name || 'Patient Document');
      formData.append('documentType', docType);
      return api.post(`/patients/${id}/documents`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient', id] });
      setUploadTitle('');
      setFileObj(null);
      addToast({ title: 'Document Uploaded', message: 'Stored in encrypted/private medical vault.' });
    },
    onError: (err) => addToast({ title: 'Upload Failed', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const handleSecureDownload = async (doc) => {
    try {
      const res = await api.get(`/patients/documents/${doc.id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.originalName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      addToast({ title: 'Download Blocked', message: getApiErrorMessage(err), type: 'warning' });
    }
  };

  if (isLoading) return <SkeletonTable rows={6} />;
  if (isError || !patient) return <ErrorState message="Failed to load patient profile." onRetry={refetch} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${patient.firstName} ${patient.lastName}`}
        subtitle={`UHID: ${patient.uhid} • Phone: ${patient.phone} • Blood: ${patient.bloodGroup}`}
        actions={
          <ClayButton variant="secondary" size="sm" onClick={() => navigate('/patients')}>
            <ArrowLeft className="w-4 h-4" /> Back to Patients
          </ClayButton>
        }
      />

      <ClayTabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { value: 'overview', label: 'Clinical Overview' },
          { value: 'appointments', label: `Appointments (${patient.appointments?.length || 0})` },
          { value: 'prescriptions', label: `Prescriptions (${patient.prescriptions?.length || 0})` },
          { value: 'labs', label: `Lab Reports (${patient.labOrders?.length || 0})` },
          { value: 'billing', label: `Billing (${patient.invoices?.length || 0})` },
          { value: 'documents', label: `Documents (${patient.documents?.length || 0})` },
        ]}
      />

      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <ClayCard className="space-y-2.5 text-sm">
            <h3 className="font-bold text-base text-clay-navy mb-2">Demographics & Consent</h3>
            <p><span className="text-clay-muted">DOB:</span> {formatDate(patient.dateOfBirth)}</p>
            <p><span className="text-clay-muted">Gender:</span> {patient.gender}</p>
            <p><span className="text-clay-muted">Email:</span> {patient.email || '-'}</p>
            <p><span className="text-clay-muted">Address:</span> {patient.address || '-'}</p>
            <p><span className="text-clay-muted">Emergency:</span> {patient.emergencyContactName || '-'} ({patient.emergencyContactPhone || '-'})</p>
            <div className="pt-2 border-t border-slate-200/50 dark:border-slate-700/50">
              <p className="text-xs font-bold text-teal-600">Allergies</p>
              <p className="text-xs text-clay-navy">{patient.allergiesSummary || 'None recorded'}</p>
              <p className="text-xs font-bold text-teal-600 mt-2">Medical History</p>
              <p className="text-xs text-clay-navy">{patient.medicalHistorySummary || 'None recorded'}</p>
            </div>
          </ClayCard>

          <ClayCard className="lg:col-span-2 space-y-3">
            <h3 className="font-bold text-base text-clay-navy flex items-center gap-2">
              <FileText className="w-4 h-4 text-teal-600" /> Clinical Timeline & Consultations
            </h3>
            {!patient.visits?.length ? (
              <p className="text-xs text-clay-muted">No clinical OPD visits recorded yet.</p>
            ) : (
              patient.visits.map((v) => (
                <div key={v.id} className="clay-card-sm p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-clay-navy">
                      {v.visitNo} — Dr. {v.doctor?.user?.firstName} {v.doctor?.user?.lastName}
                    </span>
                    <ClayBadge tone={statusTone(v.status)}>{v.status}</ClayBadge>
                  </div>
                  <p className="text-xs text-clay-muted">{formatDateTime(v.arrivedAt)}</p>
                  {v.consultation && (
                    <div className="text-xs text-clay-navy bg-white/50 dark:bg-slate-900/40 p-2.5 rounded-xl mt-1">
                      <p><strong>Complaints:</strong> {v.consultation.chiefComplaints}</p>
                      <p><strong>Assessment:</strong> {v.consultation.clinicalAssessment || '-'}</p>
                      {v.consultation.diagnoses?.length > 0 && (
                        <p><strong>Diagnoses:</strong> {v.consultation.diagnoses.map((d) => d.description).join(', ')}</p>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </ClayCard>
        </div>
      )}

      {tab === 'appointments' && (
        <ClayCard className="space-y-2.5">
          {patient.appointments?.map((a) => (
            <div key={a.id} className="clay-card-sm p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Calendar className="w-4 h-4 text-sky-500" />
                <div>
                  <p className="text-sm font-bold text-clay-navy">{a.appointmentNo} — {a.department?.name}</p>
                  <p className="text-xs text-clay-muted">
                    Dr. {a.doctor?.user?.firstName} {a.doctor?.user?.lastName} • {formatDateTime(a.scheduledStart)}
                  </p>
                </div>
              </div>
              <ClayBadge tone={statusTone(a.status)}>{a.status}</ClayBadge>
            </div>
          ))}
        </ClayCard>
      )}

      {tab === 'prescriptions' && (
        <ClayCard className="space-y-3">
          {patient.prescriptions?.map((rx) => (
            <div key={rx.id} className="clay-card-sm p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-sm text-clay-navy flex items-center gap-2">
                  <Pill className="w-4 h-4 text-teal-600" /> {rx.rxNumber}
                </span>
                <ClayBadge tone={statusTone(rx.status)}>{rx.status}</ClayBadge>
              </div>
              <div className="text-xs space-y-1">
                {rx.items?.map((item) => (
                  <p key={item.id}>
                    • <strong>{item.medicineName}</strong> — {item.dosage}, {item.frequency} ({item.durationDays}d)
                  </p>
                ))}
              </div>
            </div>
          ))}
        </ClayCard>
      )}

      {tab === 'labs' && (
        <ClayCard className="space-y-3">
          {patient.labOrders?.map((lo) => (
            <div key={lo.id} className="clay-card-sm p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-sm text-clay-navy flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-indigo-500" /> {lo.orderNumber}
                </span>
                <ClayBadge tone={statusTone(lo.status)}>{lo.status}</ClayBadge>
              </div>
              {lo.items?.map((item) => (
                <div key={item.id} className="text-xs flex flex-wrap items-center justify-between gap-2 pl-6">
                  <span>{item.testNameSnapshot}</span>
                  {item.result ? (
                    <span className="font-semibold">
                      {item.result.valueText} {item.result.unit} ({item.result.abnormalFlag})
                    </span>
                  ) : (
                    <span className="text-clay-muted">Pending</span>
                  )}
                </div>
              ))}
            </div>
          ))}
        </ClayCard>
      )}

      {tab === 'billing' && (
        <ClayCard className="space-y-2.5">
          {patient.invoices?.map((inv) => (
            <div key={inv.id} className="clay-card-sm p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-600" />
                <div>
                  <p className="text-sm font-bold text-clay-navy">{inv.invoiceNumber}</p>
                  <p className="text-xs text-clay-muted">
                    Total: {formatINR(inv.totalAmount)} • Balance: {formatINR(inv.balanceDue)}
                  </p>
                </div>
              </div>
              <ClayBadge tone={statusTone(inv.paymentStatus)}>{inv.paymentStatus}</ClayBadge>
            </div>
          ))}
        </ClayCard>
      )}

      {tab === 'documents' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {hasPermission(PERMISSIONS.PATIENTS_DOCUMENTS_UPLOAD) && (
            <ClayCard>
              <h3 className="text-base font-bold text-clay-navy mb-3">Upload Private Document</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (fileObj) uploadMut.mutate();
                }}
                className="space-y-3"
              >
                <ClayInput
                  label="Document Title"
                  required
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g. Prior Chest X-Ray Report"
                />
                <ClaySelect
                  label="Category"
                  value={docType}
                  onChange={(e) => setDocType(e.target.value)}
                  options={[
                    { value: 'MEDICAL_REPORT', label: 'Medical Report' },
                    { value: 'LAB_REPORT', label: 'Lab Report' },
                    { value: 'PRESCRIPTION', label: 'Prescription' },
                    { value: 'INSURANCE', label: 'Insurance Document' },
                    { value: 'ID_PROOF', label: 'Identity Proof' },
                    { value: 'OTHER', label: 'Other' },
                  ]}
                />
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
                  required
                  onChange={(e) => setFileObj(e.target.files?.[0] || null)}
                  className="text-xs text-clay-navy w-full"
                />
                <ClayButton type="submit" loading={uploadMut.isPending} className="w-full">
                  <Upload className="w-4 h-4" /> Upload Securely
                </ClayButton>
              </form>
            </ClayCard>
          )}

          <ClayCard className="lg:col-span-2 space-y-2.5">
            <h3 className="text-base font-bold text-clay-navy">Private Medical Vault</h3>
            {!patient.documents?.length ? (
              <p className="text-xs text-clay-muted">No uploaded documents.</p>
            ) : (
              patient.documents.map((doc) => (
                <div key={doc.id} className="clay-card-sm p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-clay-navy truncate">{doc.title}</p>
                    <p className="text-xs text-clay-muted">
                      {doc.documentType} • {(doc.sizeBytes / 1024).toFixed(1)} KB • {formatDate(doc.createdAt)}
                    </p>
                  </div>
                  <ClayButton size="sm" variant="secondary" onClick={() => handleSecureDownload(doc)}>
                    <Download className="w-3.5 h-3.5" /> Download
                  </ClayButton>
                </div>
              ))
            )}
          </ClayCard>
        </div>
      )}
    </div>
  );
}

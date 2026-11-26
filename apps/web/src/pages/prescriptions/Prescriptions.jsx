import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, FileSignature, Download, Pill } from 'lucide-react';
import { api } from '@/services/api';
import { formatDateTime, getApiErrorMessage } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { PERMISSIONS } from '@clinicos/shared';
import {
  ClayButton,
  ClayInput,
  ClaySelect,
  ClayBadge,
  ClayModal,
  ClayTableContainer,
  statusTone,
} from '@/components/clay';
import { PageHeader, SkeletonTable, EmptyState } from '@/components/ui/States';

export function Prescriptions() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    patientId: '',
    medicineId: '',
    medicineName: '',
    dosage: '1 Tablet',
    frequency: 'Twice daily after meals',
    durationDays: 5,
    route: 'ORAL',
    quantityPrescribed: 10,
    instructions: '',
    notes: '',
    signImmediately: true,
  });

  const { data: prescriptions = [], isLoading } = useQuery({
    queryKey: ['prescriptions'],
    queryFn: async () => (await api.get('/prescriptions?limit=50')).data.data,
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients-select'],
    queryFn: async () => (await api.get('/patients?limit=100')).data.data,
  });

  const { data: medicines = [] } = useQuery({
    queryKey: ['medicines-select'],
    queryFn: async () => (await api.get('/pharmacy/medicines?limit=100')).data.data,
  });

  const createMut = useMutation({
    mutationFn: () => {
      const med = medicines.find((m) => m.id === form.medicineId);
      return api.post('/prescriptions', {
        patientId: form.patientId,
        notes: form.notes,
        signImmediately: form.signImmediately,
        items: [
          {
            medicineId: form.medicineId || null,
            medicineName: med ? `${med.brandName} (${med.genericName} ${med.strength})` : form.medicineName,
            dosage: form.dosage,
            frequency: form.frequency,
            durationDays: Number(form.durationDays),
            route: form.route,
            instructions: form.instructions,
            quantityPrescribed: Number(form.quantityPrescribed),
          },
        ],
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] });
      setModalOpen(false);
      addToast({ title: 'Prescription Saved', message: `${res.data.data.rxNumber} (${res.data.data.status})` });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const signMut = useMutation({
    mutationFn: (id) => api.post(`/prescriptions/${id}/sign`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prescriptions'] });
      queryClient.invalidateQueries({ queryKey: ['pharmacy'] });
      addToast({ title: 'Prescription Signed', message: 'Dispatched to Pharmacy dispensing queue.' });
    },
    onError: (err) => addToast({ title: 'Sign Failed', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const downloadPdf = async (rx) => {
    try {
      const res = await api.get(`/prescriptions/${rx.id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      window.open(url, '_blank');
    } catch (err) {
      addToast({ title: 'PDF Error', message: getApiErrorMessage(err), type: 'warning' });
    }
  };

  const columns = [
    { key: 'rxNumber', header: 'Rx #', render: (r) => <span className="font-bold text-xs">{r.rxNumber}</span> },
    {
      key: 'patient',
      header: 'Patient',
      render: (r) => (
        <div>
          <p className="font-bold text-clay-navy">{r.patient.firstName} {r.patient.lastName}</p>
          <p className="text-xs text-clay-muted">{r.patient.uhid}</p>
        </div>
      ),
    },
    {
      key: 'doctor',
      header: 'Doctor',
      render: (r) => <span className="text-xs font-semibold">Dr. {r.doctor.user.firstName} {r.doctor.user.lastName}</span>,
    },
    {
      key: 'items',
      header: 'Medicines',
      render: (r) => (
        <div className="text-xs space-y-0.5">
          {r.items.map((it) => (
            <div key={it.id}>{it.medicineName} × {it.quantityPrescribed}</div>
          ))}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <ClayBadge tone={statusTone(r.status)}>{r.status}</ClayBadge>,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {r.status === 'DRAFT' && hasPermission(PERMISSIONS.PRESCRIPTIONS_SIGN) && (
            <ClayButton size="sm" onClick={() => signMut.mutate(r.id)}>
              <FileSignature className="w-3.5 h-3.5" /> Sign
            </ClayButton>
          )}
          <ClayButton size="sm" variant="secondary" onClick={() => downloadPdf(r)}>
            <Download className="w-3.5 h-3.5" /> PDF
          </ClayButton>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Prescription Management"
        subtitle="Doctor-signed prescriptions linked to Pharmacy dispensing & PDF exports"
        actions={
          hasPermission(PERMISSIONS.PRESCRIPTIONS_CREATE) && (
            <ClayButton
              onClick={() => {
                setForm((f) => ({
                  ...f,
                  patientId: patients[0]?.id || '',
                  medicineId: medicines[0]?.id || '',
                }));
                setModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" /> New Prescription
            </ClayButton>
          )
        }
      />

      {isLoading ? (
        <SkeletonTable rows={5} />
      ) : (
        <ClayTableContainer
          columns={columns}
          rows={prescriptions}
          emptyState={<EmptyState icon={Pill} title="No prescriptions created" />}
          renderMobileCard={(r) => (
            <div className="space-y-2">
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-bold text-clay-navy">{r.rxNumber} — {r.patient.firstName} {r.patient.lastName}</p>
                  <p className="text-xs text-clay-muted">{formatDateTime(r.createdAt)}</p>
                </div>
                <ClayBadge tone={statusTone(r.status)}>{r.status}</ClayBadge>
              </div>
              <div className="flex gap-2">
                {r.status === 'DRAFT' && hasPermission(PERMISSIONS.PRESCRIPTIONS_SIGN) && (
                  <ClayButton size="sm" onClick={() => signMut.mutate(r.id)}>Sign</ClayButton>
                )}
                <ClayButton size="sm" variant="secondary" onClick={() => downloadPdf(r)}>PDF</ClayButton>
              </div>
            </div>
          )}
        />
      )}

      <ClayModal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Medical Prescription">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
        >
          <ClaySelect
            label="Patient *"
            value={form.patientId}
            onChange={(e) => setForm({ ...form, patientId: e.target.value })}
            options={patients.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName} (${p.uhid})` }))}
          />
          <ClaySelect
            label="Medicine from Formulary *"
            value={form.medicineId}
            onChange={(e) => setForm({ ...form, medicineId: e.target.value })}
            options={medicines.map((m) => ({
              value: m.id,
              label: `${m.brandName} (${m.genericName} ${m.strength})`,
            }))}
          />
          <ClayInput label="Dosage *" required value={form.dosage} onChange={(e) => setForm({ ...form, dosage: e.target.value })} />
          <ClayInput label="Frequency *" required value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })} />
          <ClayInput label="Duration (Days) *" type="number" required value={form.durationDays} onChange={(e) => setForm({ ...form, durationDays: e.target.value })} />
          <ClayInput label="Quantity *" type="number" required value={form.quantityPrescribed} onChange={(e) => setForm({ ...form, quantityPrescribed: e.target.value })} />
          <ClayInput label="Instructions" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
          <ClayInput label="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />

          <label className="sm:col-span-2 flex items-center gap-2 text-xs font-bold text-clay-navy">
            <input
              type="checkbox"
              checked={form.signImmediately}
              onChange={(e) => setForm({ ...form, signImmediately: e.target.checked })}
              className="w-4 h-4 accent-teal-600"
            />
            Digitally sign & send to Pharmacy immediately
          </label>

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setModalOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createMut.isPending}>Save Prescription</ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}

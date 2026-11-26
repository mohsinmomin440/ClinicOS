import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Stethoscope,
  Activity,
  Plus,
  CheckCircle2,
  FlaskConical,
  Pill,
  FileEdit,
} from 'lucide-react';
import { api } from '@/services/api';
import { formatDateTime, getApiErrorMessage } from '@/utils/cn';
import { useUiStore } from '@/store/useUiStore';
import { calculateBMI } from '@clinicos/shared';
import {
  ClayCard,
  ClayButton,
  ClayInput,
  ClayTextarea,
  ClaySelect,
  ClayBadge,
  ClayModal,
  statusTone,
} from '@/components/clay';
import { PageHeader, SkeletonTable, EmptyState } from '@/components/ui/States';

export function OpdWorkspace() {
  const queryClient = useQueryClient();
  const { addToast } = useUiStore();

  const [selectedVisitId, setSelectedVisitId] = useState(null);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInForm, setWalkInForm] = useState({ patientId: '', doctorId: '', visitType: 'OPD' });

  const [vitalsForm, setVitalsForm] = useState({
    systolicBp: '120',
    diastolicBp: '80',
    heartRate: '76',
    temperatureC: '37.0',
    respiratoryRate: '16',
    spo2: '98',
    heightCm: '170',
    weightKg: '68',
  });

  const [consultForm, setConsultForm] = useState({
    chiefComplaints: '',
    examinationFindings: '',
    clinicalAssessment: '',
    treatmentPlan: '',
    doctorNotes: '',
    diagnosisDesc: '',
    followUpDate: '',
  });

  const [amendOpen, setAmendOpen] = useState(false);
  const [amendForm, setAmendForm] = useState({ reason: '', doctorNotes: '' });

  const [labModalOpen, setLabModalOpen] = useState(false);
  const [selectedTestIds, setSelectedTestIds] = useState([]);

  const { data: visits = [], isLoading } = useQuery({
    queryKey: ['opd', 'visits'],
    queryFn: async () => (await api.get('/opd/visits')).data.data,
  });

  const { data: workspace } = useQuery({
    queryKey: ['opd', 'workspace', selectedVisitId],
    enabled: Boolean(selectedVisitId),
    queryFn: async () => {
      const ws = (await api.get(`/opd/visits/${selectedVisitId}/workspace`)).data.data;
      if (ws.consultation) {
        setConsultForm({
          chiefComplaints: ws.consultation.chiefComplaints || '',
          examinationFindings: ws.consultation.examinationFindings || '',
          clinicalAssessment: ws.consultation.clinicalAssessment || '',
          treatmentPlan: ws.consultation.treatmentPlan || '',
          doctorNotes: ws.consultation.doctorNotes || '',
          diagnosisDesc: ws.consultation.diagnoses?.[0]?.description || '',
          followUpDate: ws.consultation.followUpDate
            ? ws.consultation.followUpDate.slice(0, 10)
            : '',
        });
      } else {
        setConsultForm({
          chiefComplaints: '',
          examinationFindings: '',
          clinicalAssessment: '',
          treatmentPlan: '',
          doctorNotes: '',
          diagnosisDesc: '',
          followUpDate: '',
        });
      }
      return ws;
    },
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients-select'],
    queryFn: async () => (await api.get('/patients?limit=100')).data.data,
  });

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors-select'],
    queryFn: async () => (await api.get('/doctors?limit=50&activeOnly=true')).data.data,
  });

  const { data: labTests = [] } = useQuery({
    queryKey: ['lab-tests'],
    queryFn: async () => (await api.get('/laboratory/tests?activeOnly=true')).data.data,
  });

  const walkInMut = useMutation({
    mutationFn: () => api.post('/opd/visits', walkInForm),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['opd'] });
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      setWalkInOpen(false);
      setSelectedVisitId(res.data.data.visit.id);
      addToast({ title: 'Walk-in Registered', message: `Token ${res.data.data.queueToken.tokenCode}` });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const vitalsMut = useMutation({
    mutationFn: () =>
      api.post('/opd/vitals', {
        patientId: workspace.patientId,
        visitId: workspace.id,
        ...vitalsForm,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['opd', 'workspace', selectedVisitId] });
      addToast({ title: 'Vitals Saved', message: 'Patient vitals and BMI recorded.' });
    },
    onError: (err) => addToast({ title: 'Vitals Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const saveConsultMut = useMutation({
    mutationFn: (finalize) =>
      api.put(`/opd/visits/${workspace.id}/consultation`, {
        chiefComplaints: consultForm.chiefComplaints,
        examinationFindings: consultForm.examinationFindings,
        clinicalAssessment: consultForm.clinicalAssessment,
        treatmentPlan: consultForm.treatmentPlan,
        doctorNotes: consultForm.doctorNotes,
        followUpDate: consultForm.followUpDate || null,
        finalize,
        diagnoses: consultForm.diagnosisDesc
          ? [{ description: consultForm.diagnosisDesc, diagnosisType: 'PRIMARY' }]
          : [],
      }),
    onSuccess: (_, finalize) => {
      queryClient.invalidateQueries({ queryKey: ['opd'] });
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      addToast({
        title: finalize ? 'Consultation Signed & Finalized' : 'Draft Saved',
        message: finalize ? 'Record locked and consultation bill generated.' : 'EMR draft saved.',
      });
    },
    onError: (err) => addToast({ title: 'Consultation Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const amendMut = useMutation({
    mutationFn: () =>
      api.post(`/opd/consultations/${workspace.consultation.id}/amend`, {
        reason: amendForm.reason,
        changes: { doctorNotes: amendForm.doctorNotes },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['opd', 'workspace', selectedVisitId] });
      setAmendOpen(false);
      addToast({ title: 'Amendment Logged', message: 'Traceable amendment added to signed EMR.' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const orderLabMut = useMutation({
    mutationFn: () =>
      api.post('/laboratory/orders', {
        patientId: workspace.patientId,
        doctorId: workspace.doctorId,
        consultationId: workspace.consultation?.id,
        priority: 'ROUTINE',
        testIds: selectedTestIds,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['opd', 'workspace', selectedVisitId] });
      queryClient.invalidateQueries({ queryKey: ['laboratory'] });
      setLabModalOpen(false);
      setSelectedTestIds([]);
      addToast({
        title: 'Lab Order Sent',
        message: `${res.data.data.orderNumber} dispatched to Laboratory queue.`,
      });
    },
    onError: (err) => addToast({ title: 'Lab Order Failed', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const liveBmi = calculateBMI(vitalsForm.weightKg, vitalsForm.heightCm);
  const isFinalized = workspace?.consultation?.isFinalized;

  return (
    <div className="space-y-5">
      <PageHeader
        title="OPD & Electronic Medical Records"
        subtitle="Consultation queue, vitals recording, immutable signed EMR & traceable amendments"
        actions={
          <ClayButton
            onClick={() => {
              setWalkInForm({
                patientId: patients[0]?.id || '',
                doctorId: doctors[0]?.id || '',
                visitType: 'OPD',
              });
              setWalkInOpen(true);
            }}
          >
            <Plus className="w-4 h-4" /> New Walk-In Visit
          </ClayButton>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left OPD Visit Queue */}
        <ClayCard className="lg:col-span-4 space-y-3 max-h-[78vh] overflow-y-auto">
          <h3 className="text-base font-bold text-clay-navy flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-teal-600" /> OPD Visit Queue ({visits.length})
          </h3>
          {isLoading ? (
            <SkeletonTable rows={4} />
          ) : !visits.length ? (
            <EmptyState title="No OPD visits yet" />
          ) : (
            visits.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedVisitId(v.id)}
                className={`w-full text-left p-3 rounded-2xl transition-all ${
                  selectedVisitId === v.id
                    ? 'clay-pill-active text-white'
                    : 'clay-card-sm hover:brightness-[1.02]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold">
                    {v.queueToken?.tokenCode || v.visitNo}
                  </span>
                  <ClayBadge tone={statusTone(v.status)}>{v.status}</ClayBadge>
                </div>
                <p className="text-sm font-bold mt-1">
                  {v.patient.firstName} {v.patient.lastName}
                </p>
                <p className="text-[11px] opacity-80">
                  Dr. {v.doctor.user.firstName} {v.doctor.user.lastName} • {formatDateTime(v.arrivedAt)}
                </p>
              </button>
            ))
          )}
        </ClayCard>

        {/* Right Consultation Workspace */}
        <div className="lg:col-span-8 space-y-5">
          {!workspace ? (
            <ClayCard>
              <EmptyState
                icon={Stethoscope}
                title="Select an OPD Visit"
                description="Choose a patient from the OPD queue or create a walk-in visit to record vitals, clinical notes, prescriptions, and lab orders."
              />
            </ClayCard>
          ) : (
            <>
              <ClayCard className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-clay-navy">
                    {workspace.patient.firstName} {workspace.patient.lastName} ({workspace.patient.uhid})
                  </h2>
                  <p className="text-xs text-clay-muted">
                    {workspace.visitNo} • Allergies: <strong>{workspace.patient.allergiesSummary || 'None'}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <ClayButton size="sm" variant="secondary" onClick={() => setLabModalOpen(true)}>
                    <FlaskConical className="w-3.5 h-3.5" /> Order Lab Tests
                  </ClayButton>
                  <ClayButton
                    size="sm"
                    variant="softTeal"
                    onClick={() => window.location.assign(`/prescriptions?patientId=${workspace.patientId}`)}
                  >
                    <Pill className="w-3.5 h-3.5" /> Prescriptions
                  </ClayButton>
                </div>
              </ClayCard>

              {/* Vitals Recorder */}
              <ClayCard>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-clay-navy flex items-center gap-2">
                    <Activity className="w-4 h-4 text-rose-500" /> Record Patient Vitals
                  </h3>
                  {liveBmi && (
                    <ClayBadge tone="teal">
                      Auto BMI: {liveBmi.bmi} ({liveBmi.category})
                    </ClayBadge>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <ClayInput label="Sys BP" value={vitalsForm.systolicBp} onChange={(e) => setVitalsForm({ ...vitalsForm, systolicBp: e.target.value })} />
                  <ClayInput label="Dia BP" value={vitalsForm.diastolicBp} onChange={(e) => setVitalsForm({ ...vitalsForm, diastolicBp: e.target.value })} />
                  <ClayInput label="HR (bpm)" value={vitalsForm.heartRate} onChange={(e) => setVitalsForm({ ...vitalsForm, heartRate: e.target.value })} />
                  <ClayInput label="Temp (°C)" value={vitalsForm.temperatureC} onChange={(e) => setVitalsForm({ ...vitalsForm, temperatureC: e.target.value })} />
                  <ClayInput label="SpO2 (%)" value={vitalsForm.spo2} onChange={(e) => setVitalsForm({ ...vitalsForm, spo2: e.target.value })} />
                  <ClayInput label="RR (/min)" value={vitalsForm.respiratoryRate} onChange={(e) => setVitalsForm({ ...vitalsForm, respiratoryRate: e.target.value })} />
                  <ClayInput label="Height (cm)" value={vitalsForm.heightCm} onChange={(e) => setVitalsForm({ ...vitalsForm, heightCm: e.target.value })} />
                  <ClayInput label="Weight (kg)" value={vitalsForm.weightKg} onChange={(e) => setVitalsForm({ ...vitalsForm, weightKg: e.target.value })} />
                </div>
                <div className="flex justify-end mt-3">
                  <ClayButton size="sm" variant="secondary" loading={vitalsMut.isPending} onClick={() => vitalsMut.mutate()}>
                    Save Vitals
                  </ClayButton>
                </div>
              </ClayCard>

              {/* EMR Consultation Form */}
              <ClayCard className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-clay-navy">Clinical Assessment & Notes</h3>
                  {isFinalized && <ClayBadge tone="mint">SIGNED & IMMUTABLE</ClayBadge>}
                </div>

                <ClayTextarea
                  label="Chief Complaints *"
                  rows={2}
                  disabled={isFinalized}
                  value={consultForm.chiefComplaints}
                  onChange={(e) => setConsultForm({ ...consultForm, chiefComplaints: e.target.value })}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <ClayTextarea
                    label="Examination Findings"
                    rows={2}
                    disabled={isFinalized}
                    value={consultForm.examinationFindings}
                    onChange={(e) => setConsultForm({ ...consultForm, examinationFindings: e.target.value })}
                  />
                  <ClayTextarea
                    label="Clinical Assessment"
                    rows={2}
                    disabled={isFinalized}
                    value={consultForm.clinicalAssessment}
                    onChange={(e) => setConsultForm({ ...consultForm, clinicalAssessment: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <ClayInput
                    label="Primary Diagnosis"
                    disabled={isFinalized}
                    value={consultForm.diagnosisDesc}
                    onChange={(e) => setConsultForm({ ...consultForm, diagnosisDesc: e.target.value })}
                  />
                  <ClayInput
                    label="Follow-up Date"
                    type="date"
                    disabled={isFinalized}
                    value={consultForm.followUpDate}
                    onChange={(e) => setConsultForm({ ...consultForm, followUpDate: e.target.value })}
                  />
                </div>
                <ClayTextarea
                  label="Treatment Plan & Doctor Notes"
                  rows={2}
                  disabled={isFinalized}
                  value={consultForm.treatmentPlan}
                  onChange={(e) => setConsultForm({ ...consultForm, treatmentPlan: e.target.value })}
                />

                <div className="flex flex-wrap justify-end gap-2 pt-2">
                  {!isFinalized ? (
                    <>
                      <ClayButton
                        variant="secondary"
                        disabled={!consultForm.chiefComplaints}
                        loading={saveConsultMut.isPending}
                        onClick={() => saveConsultMut.mutate(false)}
                      >
                        Save Draft
                      </ClayButton>
                      <ClayButton
                        disabled={!consultForm.chiefComplaints}
                        loading={saveConsultMut.isPending}
                        onClick={() => saveConsultMut.mutate(true)}
                      >
                        <CheckCircle2 className="w-4 h-4" /> Finalize & Sign Consultation
                      </ClayButton>
                    </>
                  ) : (
                    <ClayButton
                      variant="softTeal"
                      onClick={() => {
                        setAmendForm({ reason: '', doctorNotes: workspace.consultation.doctorNotes || '' });
                        setAmendOpen(true);
                      }}
                    >
                      <FileEdit className="w-4 h-4" /> Add Signed Amendment
                    </ClayButton>
                  )}
                </div>

                {workspace.consultation?.amendments?.length > 0 && (
                  <div className="pt-3 border-t border-slate-200/50 dark:border-slate-700/50 space-y-2">
                    <p className="text-xs font-bold text-clay-muted">Amendment Audit Trail</p>
                    {workspace.consultation.amendments.map((am) => (
                      <div key={am.id} className="clay-card-sm p-2.5 text-xs">
                        <p className="font-bold">{am.reason}</p>
                        <p className="text-clay-muted">{formatDateTime(am.amendedAt)}</p>
                      </div>
                    ))}
                  </div>
                )}
              </ClayCard>
            </>
          )}
        </div>
      </div>

      {/* Walk-In Modal */}
      <ClayModal open={walkInOpen} onClose={() => setWalkInOpen(false)} title="Create Walk-In OPD Visit">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            walkInMut.mutate();
          }}
          className="space-y-4"
        >
          <ClaySelect
            label="Patient *"
            value={walkInForm.patientId}
            onChange={(e) => setWalkInForm({ ...walkInForm, patientId: e.target.value })}
            options={patients.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName} (${p.uhid})` }))}
          />
          <ClaySelect
            label="Consulting Doctor *"
            value={walkInForm.doctorId}
            onChange={(e) => setWalkInForm({ ...walkInForm, doctorId: e.target.value })}
            options={doctors.map((d) => ({ value: d.id, label: `Dr. ${d.user.firstName} ${d.user.lastName}` }))}
          />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setWalkInOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={walkInMut.isPending}>Check In & Issue Token</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* Amendment Modal */}
      <ClayModal open={amendOpen} onClose={() => setAmendOpen(false)} title="Amend Signed Consultation">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            amendMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClayInput
            label="Reason for Amendment *"
            required
            value={amendForm.reason}
            onChange={(e) => setAmendForm({ ...amendForm, reason: e.target.value })}
          />
          <ClayTextarea
            label="Updated Clinical Addendum"
            required
            value={amendForm.doctorNotes}
            onChange={(e) => setAmendForm({ ...amendForm, doctorNotes: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setAmendOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={amendMut.isPending}>Save Amendment</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* Quick Lab Order Modal */}
      <ClayModal open={labModalOpen} onClose={() => setLabModalOpen(false)} title="Order Laboratory Investigations">
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {labTests.map((t) => {
            const checked = selectedTestIds.includes(t.id);
            return (
              <label key={t.id} className="clay-card-sm p-3 flex items-center justify-between gap-2 cursor-pointer">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setSelectedTestIds((prev) =>
                        e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id)
                      )
                    }
                    className="w-4 h-4 accent-teal-600"
                  />
                  {t.name}
                </span>
                <span className="text-xs font-bold text-teal-600">₹{Number(t.price)}</span>
              </label>
            );
          })}
        </div>
        <div className="flex justify-end gap-2 pt-3">
          <ClayButton variant="secondary" onClick={() => setLabModalOpen(false)}>Cancel</ClayButton>
          <ClayButton disabled={!selectedTestIds.length} loading={orderLabMut.isPending} onClick={() => orderLabMut.mutate()}>
            Submit Lab Order
          </ClayButton>
        </div>
      </ClayModal>
    </div>
  );
}

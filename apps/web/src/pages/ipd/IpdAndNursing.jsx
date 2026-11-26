import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { BedDouble, Plus, Sparkles, ArrowRightLeft, LogOut, FileDown, HeartHandshake, Syringe } from 'lucide-react';
import { api } from '@/services/api';
import { formatDateTime, formatINR, getApiErrorMessage } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { PERMISSIONS } from '@clinicos/shared';
import {
  ClayCard,
  ClayButton,
  ClayInput,
  ClayTextarea,
  ClaySelect,
  ClayBadge,
  ClayTabs,
  ClayModal,
  statusTone,
} from '@/components/clay';
import { PageHeader, EmptyState } from '@/components/ui/States';

export function IpdAndNursing() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();
  const [tab, setTab] = useState('beds');

  const [admitOpen, setAdmitOpen] = useState(false);
  const [admitForm, setAdmitForm] = useState({
    patientId: '',
    attendingDoctorId: '',
    bedId: '',
    admissionType: 'ELECTIVE',
    admissionDiagnosis: '',
  });

  const [transferTarget, setTransferTarget] = useState(null);
  const [transferBedId, setTransferBedId] = useState('');

  const [dischargeTarget, setDischargeTarget] = useState(null);
  const [dischargeNotes, setDischargeNotes] = useState('');

  const [nurseModalAdm, setNurseModalAdm] = useState(null);
  const [nurseNote, setNurseNote] = useState({ noteType: 'OBSERVATION', content: '', shiftName: 'DAY' });

  const [marModalAdm, setMarModalAdm] = useState(null);
  const [marForm, setMarForm] = useState({ prescriptionItemId: '', doseGiven: '1 Dose', route: 'ORAL', status: 'GIVEN', notes: '' });
  const [wardOpen, setWardOpen] = useState(false);
  const [newWard, setNewWard] = useState({ code: '', name: '', wardType: 'GENERAL', floor: '', dailyRate: 1800 });
  const [roomOpen, setRoomOpen] = useState(false);
  const [newRoom, setNewRoom] = useState({ wardId: '', roomNumber: '', roomType: 'STANDARD', dailyRate: 1800 });
  const [bedOpen, setBedOpen] = useState(false);
  const [newBed, setNewBed] = useState({ roomId: '', bedNumber: '', dailyRate: 1800 });

  const { data: wards = [] } = useQuery({
    queryKey: ['ipd', 'wards'],
    queryFn: async () => (await api.get('/ipd/wards')).data.data,
  });

  const { data: admissions = [] } = useQuery({
    queryKey: ['ipd', 'admissions'],
    queryFn: async () => (await api.get('/ipd/admissions?limit=50')).data.data,
  });

  const { data: nursingPatients = [] } = useQuery({
    queryKey: ['ipd', 'nursing'],
    enabled: hasPermission(PERMISSIONS.NURSING_READ),
    queryFn: async () => (await api.get('/nursing/assigned-patients')).data.data,
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients-select'],
    queryFn: async () => (await api.get('/patients?limit=100')).data.data,
  });

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors-select'],
    queryFn: async () => (await api.get('/doctors?limit=50&activeOnly=true')).data.data,
  });

  const allBeds = wards.flatMap((w) =>
    w.rooms.flatMap((r) =>
      r.beds.map((b) => ({ ...b, roomNumber: r.roomNumber, wardName: w.name }))
    )
  );
  const availableBeds = allBeds.filter((b) => b.status === 'AVAILABLE');

  const admitMut = useMutation({
    mutationFn: () => api.post('/ipd/admissions', admitForm),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['ipd'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setAdmitOpen(false);
      addToast({ title: 'Patient Admitted', message: `${res.data.data.admissionNumber} allocated bed.` });
    },
    onError: (err) => addToast({ title: 'Admission Blocked', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const cleanMut = useMutation({
    mutationFn: (bedId) => api.post(`/ipd/beds/${bedId}/cleaning-complete`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ipd'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      addToast({ title: 'Bed Ready', message: 'Bed cleaning verified and marked AVAILABLE.' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const transferMut = useMutation({
    mutationFn: () =>
      api.post(`/ipd/admissions/${transferTarget.id}/transfer-bed`, { targetBedId: transferBedId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ipd'] });
      setTransferTarget(null);
      addToast({ title: 'Bed Transferred', message: 'Previous bed released for CLEANING.' });
    },
    onError: (err) => addToast({ title: 'Transfer Failed', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const dischargeMut = useMutation({
    mutationFn: () =>
      api.post(`/ipd/admissions/${dischargeTarget.id}/discharge`, { dischargeNotes }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['ipd'] });
      queryClient.invalidateQueries({ queryKey: ['billing'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setDischargeTarget(null);
      addToast({
        title: 'Patient Discharged',
        message: `Final invoice ${res.data.data.invoice.invoiceNumber} created. Bed set to CLEANING.`,
      });
    },
    onError: (err) => addToast({ title: 'Discharge Failed', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const addNurseNoteMut = useMutation({
    mutationFn: () =>
      api.post('/nursing/notes', {
        admissionId: nurseModalAdm.id,
        ...nurseNote,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ipd'] });
      setNurseModalAdm(null);
      setNurseNote({ noteType: 'OBSERVATION', content: '', shiftName: 'DAY' });
      addToast({ title: 'Nursing Note Recorded' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const addMarMut = useMutation({
    mutationFn: () =>
      api.post('/nursing/mar', {
        admissionId: marModalAdm.id,
        ...marForm,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ipd'] });
      setMarModalAdm(null);
      addToast({ title: 'MAR Recorded', message: 'Medication administration logged against signed order.' });
    },
    onError: (err) => addToast({ title: 'MAR Blocked', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createWardMut = useMutation({
    mutationFn: () => api.post('/ipd/wards', newWard),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ipd'] });
      setWardOpen(false);
      setNewWard({ code: '', name: '', wardType: 'GENERAL', floor: '', dailyRate: 1800 });
      addToast({ title: 'Ward Created' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createRoomMut = useMutation({
    mutationFn: () => api.post('/ipd/rooms', newRoom),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ipd'] });
      setRoomOpen(false);
      addToast({ title: 'Room Added' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createBedMut = useMutation({
    mutationFn: () => api.post('/ipd/beds', newBed),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ipd'] });
      setBedOpen(false);
      addToast({ title: 'Bed Added' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const allRooms = wards.flatMap((w) => w.rooms.map((r) => ({ ...r, wardName: w.name })));

  const downloadDischargePdf = async (adm) => {
    try {
      const res = await api.get(`/ipd/admissions/${adm.id}/discharge-pdf`, { responseType: 'blob' });
      window.open(URL.createObjectURL(res.data), '_blank');
    } catch (err) {
      addToast({ title: 'PDF Error', message: getApiErrorMessage(err), type: 'warning' });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="IPD, Ward Beds & Nursing"
        subtitle="Atomic bed allocation, cleaning gates, nursing notes, MAR & discharge summaries"
        actions={
          <div className="flex flex-wrap gap-2">
            {hasPermission(PERMISSIONS.BEDS_MANAGE) && (
              <>
                <ClayButton variant="secondary" onClick={() => setWardOpen(true)}>
                  <Plus className="w-4 h-4" /> Add Ward
                </ClayButton>
                {wards.length > 0 && (
                  <ClayButton
                    variant="secondary"
                    onClick={() => {
                      setNewRoom({ wardId: wards[0]?.id || '', roomNumber: '', roomType: 'STANDARD', dailyRate: Number(wards[0]?.dailyRate || 1800) });
                      setRoomOpen(true);
                    }}
                  >
                    <Plus className="w-4 h-4" /> Add Room
                  </ClayButton>
                )}
                {allRooms.length > 0 && (
                  <ClayButton
                    variant="secondary"
                    onClick={() => {
                      setNewBed({ roomId: allRooms[0]?.id || '', bedNumber: '', dailyRate: Number(allRooms[0]?.dailyRate || 1800) });
                      setBedOpen(true);
                    }}
                  >
                    <Plus className="w-4 h-4" /> Add Bed
                  </ClayButton>
                )}
              </>
            )}
            {hasPermission(PERMISSIONS.IPD_ADMIT) && (
              <ClayButton
                disabled={!availableBeds.length}
                onClick={() => {
                  setAdmitForm({
                    patientId: patients[0]?.id || '',
                    attendingDoctorId: doctors[0]?.id || '',
                    bedId: availableBeds[0]?.id || '',
                    admissionType: 'ELECTIVE',
                    admissionDiagnosis: '',
                  });
                  setAdmitOpen(true);
                }}
              >
                <Plus className="w-4 h-4" /> Admit Patient
              </ClayButton>
            )}
          </div>
        }
      />

      <ClayTabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { value: 'beds', label: `Ward & Bed Board (${availableBeds.length}/${allBeds.length} Free)` },
          { value: 'admissions', label: `Admissions (${admissions.length})` },
          { value: 'nursing', label: `Nursing & MAR (${nursingPatients.length})` },
        ]}
      />

      {tab === 'beds' && (
        <div className="space-y-5">
          {wards.map((ward) => (
            <ClayCard key={ward.id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-clay-navy">{ward.name}</h3>
                  <p className="text-xs text-clay-muted">
                    {ward.wardType} • {ward.floor || 'Main Block'} • Base Rate: {formatINR(ward.dailyRate)}/day
                  </p>
                </div>
                <ClayBadge tone="teal">{ward.code}</ClayBadge>
              </div>

              {ward.rooms.map((room) => (
                <div key={room.id} className="space-y-2">
                  <p className="text-xs font-bold text-clay-muted">Room {room.roomNumber}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {room.beds.map((bed) => {
                      const activeAdm = bed.currentAdmissions?.[0];
                      return (
                        <div key={bed.id} className="clay-card-sm p-3.5 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-sm text-clay-navy flex items-center gap-1.5">
                              <BedDouble className="w-4 h-4 text-teal-600" /> {bed.bedNumber}
                            </span>
                            <ClayBadge tone={statusTone(bed.status)}>{bed.status}</ClayBadge>
                          </div>
                          {activeAdm ? (
                            <p className="text-xs text-clay-navy font-semibold truncate">
                              {activeAdm.patient.firstName} {activeAdm.patient.lastName} ({activeAdm.patient.uhid})
                            </p>
                          ) : (
                            <p className="text-xs text-clay-muted">{formatINR(bed.dailyRate)} / day</p>
                          )}
                          {bed.status === 'CLEANING' && hasPermission(PERMISSIONS.BEDS_CLEAN_COMPLETE) && (
                            <ClayButton size="sm" variant="softTeal" className="w-full" onClick={() => cleanMut.mutate(bed.id)}>
                              <Sparkles className="w-3.5 h-3.5" /> Complete Cleaning
                            </ClayButton>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </ClayCard>
          ))}
        </div>
      )}

      {tab === 'admissions' && (
        <div className="space-y-3">
          {admissions.map((adm) => (
            <ClayCard key={adm.id} className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-clay-navy">{adm.admissionNumber}</span>
                  <ClayBadge tone={statusTone(adm.status)}>{adm.status}</ClayBadge>
                  {adm.currentBed && (
                    <ClayBadge tone="lavender">
                      {adm.currentBed.room.ward.name} • {adm.currentBed.bedNumber}
                    </ClayBadge>
                  )}
                </div>
                <p className="text-sm font-bold text-clay-navy mt-1">
                  {adm.patient.firstName} {adm.patient.lastName} ({adm.patient.uhid})
                </p>
                <p className="text-xs text-clay-muted">
                  Dr. {adm.attendingDoctor.user.firstName} {adm.attendingDoctor.user.lastName} • {adm.admissionDiagnosis} • Admitted {formatDateTime(adm.admittedAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {adm.status !== 'DISCHARGED' && hasPermission(PERMISSIONS.IPD_ADMIT) && availableBeds.length > 0 && (
                  <ClayButton
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setTransferBedId(availableBeds[0].id);
                      setTransferTarget(adm);
                    }}
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer Bed
                  </ClayButton>
                )}
                {adm.status !== 'DISCHARGED' && hasPermission(PERMISSIONS.IPD_DISCHARGE) && (
                  <ClayButton
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setDischargeNotes('');
                      setDischargeTarget(adm);
                    }}
                  >
                    <LogOut className="w-3.5 h-3.5" /> Discharge
                  </ClayButton>
                )}
                <ClayButton size="sm" variant="secondary" onClick={() => downloadDischargePdf(adm)}>
                  <FileDown className="w-3.5 h-3.5" /> Summary PDF
                </ClayButton>
              </div>
            </ClayCard>
          ))}
        </div>
      )}

      {tab === 'nursing' && (
        <div className="space-y-4">
          {!nursingPatients.length ? (
            <ClayCard><EmptyState icon={HeartHandshake} title="No active IPD patients assigned" /></ClayCard>
          ) : (
            nursingPatients.map((adm) => {
              const rxItems = adm.patient?.prescriptions?.flatMap((rx) => rx.items) || [];
              return (
                <ClayCard key={adm.id} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-clay-navy">
                        {adm.patient.firstName} {adm.patient.lastName} ({adm.admissionNumber})
                      </h4>
                      <p className="text-xs text-clay-muted">
                        Bed {adm.currentBed?.bedNumber} ({adm.currentBed?.room?.ward?.name}) • Allergies: {adm.patient.allergiesSummary || 'None'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {hasPermission(PERMISSIONS.NURSING_WRITE) && (
                        <ClayButton size="sm" variant="secondary" onClick={() => setNurseModalAdm(adm)}>
                          Add Nursing Note
                        </ClayButton>
                      )}
                      {hasPermission(PERMISSIONS.NURSING_MAR_ADMINISTER) && rxItems.length > 0 && (
                        <ClayButton
                          size="sm"
                          onClick={() => {
                            setMarForm({
                              prescriptionItemId: rxItems[0].id,
                              doseGiven: rxItems[0].dosage,
                              route: rxItems[0].route || 'ORAL',
                              status: 'GIVEN',
                              notes: '',
                            });
                            setMarModalAdm({ ...adm, rxItems });
                          }}
                        >
                          <Syringe className="w-3.5 h-3.5" /> Administer Medication (MAR)
                        </ClayButton>
                      )}
                    </div>
                  </div>

                  {adm.nursingNotes?.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-clay-muted">Recent Nursing Notes</p>
                      {adm.nursingNotes.map((n) => (
                        <div key={n.id} className="clay-card-sm p-2.5 text-xs flex justify-between gap-2">
                          <span><strong>[{n.noteType}]</strong> {n.content}</span>
                          <span className="text-clay-muted shrink-0">{formatDateTime(n.recordedAt)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {adm.marRecords?.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-xs font-bold text-clay-muted">Medication Administration History</p>
                      {adm.marRecords.map((m) => (
                        <div key={m.id} className="clay-card-sm p-2.5 text-xs flex justify-between gap-2">
                          <span>
                            <strong>{m.prescriptionItem?.medicineName}</strong> ({m.doseGiven}, {m.route})
                          </span>
                          <ClayBadge tone={statusTone(m.status)}>{m.status}</ClayBadge>
                        </div>
                      ))}
                    </div>
                  )}
                </ClayCard>
              );
            })
          )}
        </div>
      )}

      {/* Admit Modal */}
      <ClayModal open={admitOpen} onClose={() => setAdmitOpen(false)} title="Admit Inpatient">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            admitMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClaySelect
            label="Patient *"
            value={admitForm.patientId}
            onChange={(e) => setAdmitForm({ ...admitForm, patientId: e.target.value })}
            options={patients.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName} (${p.uhid})` }))}
          />
          <ClaySelect
            label="Attending Doctor *"
            value={admitForm.attendingDoctorId}
            onChange={(e) => setAdmitForm({ ...admitForm, attendingDoctorId: e.target.value })}
            options={doctors.map((d) => ({ value: d.id, label: `Dr. ${d.user.firstName} ${d.user.lastName}` }))}
          />
          <ClaySelect
            label="Available Bed *"
            value={admitForm.bedId}
            onChange={(e) => setAdmitForm({ ...admitForm, bedId: e.target.value })}
            options={availableBeds.map((b) => ({
              value: b.id,
              label: `${b.wardName} • Rm ${b.roomNumber} • Bed ${b.bedNumber} (${formatINR(b.dailyRate)}/day)`,
            }))}
          />
          <ClayTextarea
            label="Admission Diagnosis *"
            required
            value={admitForm.admissionDiagnosis}
            onChange={(e) => setAdmitForm({ ...admitForm, admissionDiagnosis: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setAdmitOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={admitMut.isPending}>Admit & Allocate Bed</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* Bed Transfer Modal */}
      <ClayModal open={Boolean(transferTarget)} onClose={() => setTransferTarget(null)} title="Transfer Patient Bed">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            transferMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClaySelect
            label="Target Available Bed"
            value={transferBedId}
            onChange={(e) => setTransferBedId(e.target.value)}
            options={availableBeds.map((b) => ({ value: b.id, label: `${b.wardName} • Bed ${b.bedNumber}` }))}
          />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setTransferTarget(null)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={transferMut.isPending}>Confirm Transfer</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* Discharge Modal */}
      <ClayModal open={Boolean(dischargeTarget)} onClose={() => setDischargeTarget(null)} title="Discharge Inpatient">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dischargeMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClayTextarea
            label="Discharge Summary & Follow-up Advice"
            required
            value={dischargeNotes}
            onChange={(e) => setDischargeNotes(e.target.value)}
            placeholder="Condition at discharge, medications, follow-up date..."
          />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setDischargeTarget(null)}>Cancel</ClayButton>
            <ClayButton type="submit" variant="danger" loading={dischargeMut.isPending}>Finalize Discharge & Bill</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* Nursing Note Modal */}
      <ClayModal open={Boolean(nurseModalAdm)} onClose={() => setNurseModalAdm(null)} title="Record Nursing Observation">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addNurseNoteMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClaySelect
            label="Note Type"
            value={nurseNote.noteType}
            onChange={(e) => setNurseNote({ ...nurseNote, noteType: e.target.value })}
            options={[
              { value: 'OBSERVATION', label: 'Nursing Observation' },
              { value: 'CARE_PLAN', label: 'Care Plan' },
              { value: 'HANDOVER', label: 'Shift Handover' },
              { value: 'ESCALATION', label: 'Clinical Escalation' },
            ]}
          />
          <ClayTextarea
            label="Content *"
            required
            value={nurseNote.content}
            onChange={(e) => setNurseNote({ ...nurseNote, content: e.target.value })}
          />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setNurseModalAdm(null)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={addNurseNoteMut.isPending}>Save Note</ClayButton>
          </div>
        </form>
      </ClayModal>

      {/* MAR Modal */}
      <ClayModal open={Boolean(marModalAdm)} onClose={() => setMarModalAdm(null)} title="Medication Administration Record (MAR)">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addMarMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClaySelect
            label="Authorized Medication Order *"
            value={marForm.prescriptionItemId}
            onChange={(e) => setMarForm({ ...marForm, prescriptionItemId: e.target.value })}
            options={(marModalAdm?.rxItems || []).map((ri) => ({
              value: ri.id,
              label: `${ri.medicineName} — ${ri.dosage} (${ri.frequency})`,
            }))}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ClayInput label="Dose Given" required value={marForm.doseGiven} onChange={(e) => setMarForm({ ...marForm, doseGiven: e.target.value })} />
            <ClaySelect
              label="Status"
              value={marForm.status}
              onChange={(e) => setMarForm({ ...marForm, status: e.target.value })}
              options={[
                { value: 'GIVEN', label: 'GIVEN' },
                { value: 'HELD', label: 'HELD' },
                { value: 'REFUSED', label: 'REFUSED' },
                { value: 'MISSED', label: 'MISSED' },
              ]}
            />
          </div>
          <ClayInput label="Notes" value={marForm.notes} onChange={(e) => setMarForm({ ...marForm, notes: e.target.value })} />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setMarModalAdm(null)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={addMarMut.isPending}>Record MAR</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={wardOpen} onClose={() => setWardOpen(false)} title="Create Hospital Ward">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createWardMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <ClayInput label="Ward Code *" required value={newWard.code} onChange={(e) => setNewWard({ ...newWard, code: e.target.value })} />
          <ClayInput label="Ward Name *" required value={newWard.name} onChange={(e) => setNewWard({ ...newWard, name: e.target.value })} />
          <ClaySelect
            label="Ward Type"
            value={newWard.wardType}
            onChange={(e) => setNewWard({ ...newWard, wardType: e.target.value })}
            options={[
              { value: 'GENERAL', label: 'GENERAL' },
              { value: 'ICU', label: 'ICU' },
              { value: 'NICU', label: 'NICU' },
              { value: 'PRIVATE', label: 'PRIVATE' },
              { value: 'MATERNITY', label: 'MATERNITY' },
              { value: 'EMERGENCY', label: 'EMERGENCY' },
            ]}
          />
          <ClayInput label="Floor" value={newWard.floor} onChange={(e) => setNewWard({ ...newWard, floor: e.target.value })} />
          <ClayInput label="Daily Rate (INR) *" type="number" required value={newWard.dailyRate} onChange={(e) => setNewWard({ ...newWard, dailyRate: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setWardOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createWardMut.isPending}>Save Ward</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={roomOpen} onClose={() => setRoomOpen(false)} title="Add Ward Room">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRoomMut.mutate();
          }}
          className="space-y-3"
        >
          <ClaySelect label="Ward *" value={newRoom.wardId} onChange={(e) => setNewRoom({ ...newRoom, wardId: e.target.value })} options={wards.map((w) => ({ value: w.id, label: w.name }))} />
          <ClayInput label="Room Number *" required value={newRoom.roomNumber} onChange={(e) => setNewRoom({ ...newRoom, roomNumber: e.target.value })} />
          <ClayInput label="Room Type *" required value={newRoom.roomType} onChange={(e) => setNewRoom({ ...newRoom, roomType: e.target.value })} />
          <ClayInput label="Daily Rate (INR)" type="number" value={newRoom.dailyRate} onChange={(e) => setNewRoom({ ...newRoom, dailyRate: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setRoomOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createRoomMut.isPending}>Save Room</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={bedOpen} onClose={() => setBedOpen(false)} title="Add Inpatient Bed">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createBedMut.mutate();
          }}
          className="space-y-3"
        >
          <ClaySelect label="Room *" value={newBed.roomId} onChange={(e) => setNewBed({ ...newBed, roomId: e.target.value })} options={allRooms.map((r) => ({ value: r.id, label: `${r.wardName} — Rm ${r.roomNumber}` }))} />
          <ClayInput label="Bed Number *" required value={newBed.bedNumber} onChange={(e) => setNewBed({ ...newBed, bedNumber: e.target.value })} />
          <ClayInput label="Daily Rate (INR)" type="number" value={newBed.dailyRate} onChange={(e) => setNewBed({ ...newBed, dailyRate: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setBedOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createBedMut.isPending}>Save Bed</ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}

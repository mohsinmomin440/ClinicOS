import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import { CalendarPlus, CheckCircle2, Play, XCircle, Ticket } from 'lucide-react';
import { api } from '@/services/api';
import { formatDateTime, formatINR, getApiErrorMessage } from '@/utils/cn';
import { useUiStore } from '@/store/useUiStore';
import { APPOINTMENT_TYPES } from '@clinicos/shared';
import {
  ClayCard,
  ClayButton,
  ClayInput,
  ClaySelect,
  ClayBadge,
  ClayTabs,
  ClayModal,
  ClayTableContainer,
  statusTone,
} from '@/components/clay';
import { PageHeader, SkeletonTable, EmptyState } from '@/components/ui/States';

export function Appointments() {
  const queryClient = useQueryClient();
  const { addToast } = useUiStore();
  const [tab, setTab] = useState('list');
  const [modalOpen, setModalOpen] = useState(false);

  const [booking, setBooking] = useState({
    patientId: '',
    doctorId: '',
    date: new Date().toISOString().slice(0, 10),
    selectedSlot: '',
    type: 'CONSULTATION',
    reason: '',
  });

  const { data: appointments = [], isLoading } = useQuery({
    queryKey: ['appointments'],
    queryFn: async () => (await api.get('/appointments?limit=100')).data.data,
  });

  const { data: queue = [] } = useQuery({
    queryKey: ['queue'],
    queryFn: async () => (await api.get('/appointments/queue')).data.data,
  });

  const { data: patients = [] } = useQuery({
    queryKey: ['patients-select'],
    queryFn: async () => (await api.get('/patients?limit=100')).data.data,
  });

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors-select'],
    queryFn: async () => (await api.get('/doctors?limit=50&activeOnly=true')).data.data,
  });

  const { data: slotData } = useQuery({
    queryKey: ['slots', booking.doctorId, booking.date],
    enabled: Boolean(modalOpen && booking.doctorId && booking.date),
    queryFn: async () =>
      (await api.get(`/doctors/${booking.doctorId}/available-slots?date=${booking.date}`)).data.data,
  });

  const bookMut = useMutation({
    mutationFn: () =>
      api.post('/appointments', {
        patientId: booking.patientId,
        doctorId: booking.doctorId,
        scheduledStart: booking.selectedSlot,
        type: booking.type,
        reason: booking.reason,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['slots'] });
      setModalOpen(false);
      addToast({ title: 'Appointment Booked', message: `${res.data.data.appointmentNo} confirmed.` });
    },
    onError: (err) => addToast({ title: 'Booking Failed', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const checkInMut = useMutation({
    mutationFn: (id) => api.post(`/appointments/${id}/check-in`),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      queryClient.invalidateQueries({ queryKey: ['opd'] });
      addToast({
        title: 'Checked In',
        message: `Issued Queue Token ${res.data.data.queueToken.tokenCode}`,
      });
    },
    onError: (err) => addToast({ title: 'Check-In Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/appointments/${id}/status`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      addToast({ title: 'Status Updated', message: 'Appointment status updated.' });
    },
    onError: (err) => addToast({ title: 'Update Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const calendarEvents = appointments.map((a) => ({
    id: a.id,
    title: `${a.patient.firstName} ${a.patient.lastName} • Dr. ${a.doctor.user.lastName}`,
    start: a.scheduledStart,
    end: a.scheduledEnd,
    backgroundColor: a.status === 'CANCELLED' ? '#e11d48' : '#0ea5a4',
    borderColor: 'transparent',
  }));

  const columns = [
    {
      key: 'appointmentNo',
      header: 'Appt #',
      render: (r) => <span className="font-bold text-xs">{r.appointmentNo}</span>,
    },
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
      header: 'Doctor & Dept',
      render: (r) => (
        <div>
          <p className="font-semibold">Dr. {r.doctor.user.firstName} {r.doctor.user.lastName}</p>
          <p className="text-xs text-clay-muted">{r.department?.name} • {formatINR(r.consultationFee)}</p>
        </div>
      ),
    },
    {
      key: 'scheduledStart',
      header: 'Date & Time',
      render: (r) => <span className="text-xs font-medium">{formatDateTime(r.scheduledStart)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div className="flex flex-col gap-1 items-start">
          <ClayBadge tone={statusTone(r.status)}>{r.status}</ClayBadge>
          {r.queueToken && <ClayBadge tone="teal">{r.queueToken.tokenCode}</ClayBadge>}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {['REQUESTED', 'CONFIRMED'].includes(r.status) && (
            <ClayButton size="sm" variant="softTeal" onClick={() => checkInMut.mutate(r.id)}>
              <CheckCircle2 className="w-3.5 h-3.5" /> Check-In
            </ClayButton>
          )}
          {r.status === 'WAITING' && (
            <ClayButton size="sm" variant="primary" onClick={() => statusMut.mutate({ id: r.id, status: 'IN_PROGRESS' })}>
              <Play className="w-3.5 h-3.5" /> Start
            </ClayButton>
          )}
          {['REQUESTED', 'CONFIRMED', 'WAITING'].includes(r.status) && (
            <ClayButton size="sm" variant="danger" onClick={() => statusMut.mutate({ id: r.id, status: 'CANCELLED' })}>
              <XCircle className="w-3.5 h-3.5" /> Cancel
            </ClayButton>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Appointments & Queue"
        subtitle="Double-booking protected scheduling, FullCalendar views & live OPD queue tokens"
        actions={
          <ClayButton
            onClick={() => {
              setBooking((b) => ({
                ...b,
                patientId: patients[0]?.id || '',
                doctorId: doctors[0]?.id || '',
                selectedSlot: '',
              }));
              setModalOpen(true);
            }}
          >
            <CalendarPlus className="w-4 h-4" /> Book Appointment
          </ClayButton>
        }
      />

      <ClayTabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { value: 'list', label: 'Appointments List' },
          { value: 'calendar', label: 'Daily / Weekly / Monthly Calendar' },
          { value: 'queue', label: `Waiting Queue (${queue.length})` },
        ]}
      />

      {tab === 'list' &&
        (isLoading ? (
          <SkeletonTable rows={5} />
        ) : (
          <ClayTableContainer
            columns={columns}
            rows={appointments}
            renderMobileCard={(r) => (
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-clay-navy">{r.patient.firstName} {r.patient.lastName}</p>
                    <p className="text-xs text-clay-muted">
                      Dr. {r.doctor.user.firstName} {r.doctor.user.lastName} • {formatDateTime(r.scheduledStart)}
                    </p>
                  </div>
                  <ClayBadge tone={statusTone(r.status)}>{r.status}</ClayBadge>
                </div>
                <div className="flex flex-wrap gap-2">
                  {['REQUESTED', 'CONFIRMED'].includes(r.status) && (
                    <ClayButton size="sm" variant="softTeal" onClick={() => checkInMut.mutate(r.id)}>
                      Check-In
                    </ClayButton>
                  )}
                  {['REQUESTED', 'CONFIRMED', 'WAITING'].includes(r.status) && (
                    <ClayButton size="sm" variant="danger" onClick={() => statusMut.mutate({ id: r.id, status: 'CANCELLED' })}>
                      Cancel
                    </ClayButton>
                  )}
                </div>
              </div>
            )}
          />
        ))}

      {tab === 'calendar' && (
        <ClayCard className="overflow-x-auto">
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
            initialView="timeGridWeek"
            headerToolbar={{
              left: 'prev,next today',
              center: 'title',
              right: 'dayGridMonth,timeGridWeek,timeGridDay',
            }}
            height="auto"
            events={calendarEvents}
          />
        </ClayCard>
      )}

      {tab === 'queue' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {!queue.length ? (
            <ClayCard className="sm:col-span-2 lg:col-span-3">
              <EmptyState icon={Ticket} title="No active queue tokens today" description="Check in a patient from the Appointments List or OPD Reception to issue a token." />
            </ClayCard>
          ) : (
            queue.map((tok) => {
              const p = tok.appointment?.patient || tok.patientVisit?.patient;
              return (
                <ClayCard key={tok.id} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <ClayBadge tone="teal">{tok.tokenCode}</ClayBadge>
                    <ClayBadge tone={statusTone(tok.status)}>{tok.status}</ClayBadge>
                  </div>
                  <p className="text-base font-bold text-clay-navy">
                    {p?.firstName} {p?.lastName} ({p?.uhid})
                  </p>
                  <p className="text-xs text-clay-muted">
                    Dr. {tok.doctor?.user?.firstName} {tok.doctor?.user?.lastName} • {tok.department?.name}
                  </p>
                </ClayCard>
              );
            })
          )}
        </div>
      )}

      <ClayModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Book Doctor Appointment"
        subtitle="Real-time slot validation checks schedule, leaves, holidays & existing bookings"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            bookMut.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <ClaySelect
              label="Patient *"
              value={booking.patientId}
              onChange={(e) => setBooking({ ...booking, patientId: e.target.value })}
              options={patients.map((p) => ({ value: p.id, label: `${p.firstName} ${p.lastName} (${p.uhid})` }))}
            />
            <ClaySelect
              label="Doctor *"
              value={booking.doctorId}
              onChange={(e) => setBooking({ ...booking, doctorId: e.target.value, selectedSlot: '' })}
              options={doctors.map((d) => ({
                value: d.id,
                label: `Dr. ${d.user.firstName} ${d.user.lastName} (${d.specialization})`,
              }))}
            />
            <ClayInput
              label="Date *"
              type="date"
              required
              value={booking.date}
              onChange={(e) => setBooking({ ...booking, date: e.target.value, selectedSlot: '' })}
            />
            <ClaySelect
              label="Appointment Type"
              value={booking.type}
              onChange={(e) => setBooking({ ...booking, type: e.target.value })}
              options={APPOINTMENT_TYPES.map((t) => ({ value: t, label: t }))}
            />
          </div>

          <div>
            <p className="text-xs font-bold text-clay-navy mb-2">Available Slots</p>
            {slotData?.isHoliday ? (
              <p className="text-xs text-rose-600 font-semibold">Hospital Holiday: {slotData.holidayName}</p>
            ) : !slotData?.slots?.length ? (
              <p className="text-xs text-clay-muted">No schedule slots available on selected date.</p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 max-h-44 overflow-y-auto p-1">
                {slotData.slots.map((slot) => {
                  const selected = booking.selectedSlot === slot.scheduledStart;
                  return (
                    <button
                      key={slot.startTime}
                      type="button"
                      disabled={!slot.available}
                      onClick={() => setBooking({ ...booking, selectedSlot: slot.scheduledStart })}
                      className={`px-2.5 py-2 rounded-xl text-xs font-bold transition-all ${
                        !slot.available
                          ? 'bg-slate-200/60 dark:bg-slate-800/50 text-slate-400 line-through cursor-not-allowed'
                          : selected
                            ? 'clay-pill-active text-white'
                            : 'clay-card-sm text-clay-navy hover:text-teal-600'
                      }`}
                    >
                      {slot.startTime}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <ClayInput
            label="Reason / Chief Complaint"
            placeholder="Brief reason for visit..."
            value={booking.reason}
            onChange={(e) => setBooking({ ...booking, reason: e.target.value })}
          />

          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </ClayButton>
            <ClayButton type="submit" disabled={!booking.selectedSlot} loading={bookMut.isPending}>
              Confirm Booking
            </ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}

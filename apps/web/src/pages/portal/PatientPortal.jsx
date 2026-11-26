import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Calendar, Pill, FlaskConical, Receipt, Plus, FileDown } from 'lucide-react';
import { api } from '@/services/api';
import { formatDate, formatDateTime, formatINR, getApiErrorMessage } from '@/utils/cn';
import { useUiStore } from '@/store/useUiStore';
import {
  ClayCard,
  ClayStatCard,
  ClayButton,
  ClayBadge,
  ClayModal,
  ClaySelect,
  ClayInput,
  statusTone,
} from '@/components/clay';
import { PageHeader, SkeletonCard } from '@/components/ui/States';

export function PatientPortal({ section = 'summary' }) {
  const queryClient = useQueryClient();
  const { addToast } = useUiStore();
  const [bookOpen, setBookOpen] = useState(false);
  const [booking, setBooking] = useState({
    doctorId: '',
    date: new Date().toISOString().slice(0, 10),
    selectedSlot: '',
    reason: '',
  });

  const { data: summary, isLoading } = useQuery({
    queryKey: ['portal', 'summary'],
    queryFn: async () => (await api.get('/portal/summary')).data.data,
  });

  const { data: myAppointments = [] } = useQuery({
    queryKey: ['portal', 'appointments'],
    queryFn: async () => (await api.get('/portal/appointments')).data.data,
  });

  const { data: myPrescriptions = [] } = useQuery({
    queryKey: ['portal', 'prescriptions'],
    queryFn: async () => (await api.get('/portal/prescriptions')).data.data,
  });

  const { data: myLabs = [] } = useQuery({
    queryKey: ['portal', 'labs'],
    queryFn: async () => (await api.get('/portal/lab-reports')).data.data,
  });

  const { data: myInvoices = [] } = useQuery({
    queryKey: ['portal', 'invoices'],
    queryFn: async () => (await api.get('/portal/invoices')).data.data,
  });

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors-portal'],
    queryFn: async () => (await api.get('/doctors?activeOnly=true')).data.data,
  });

  const { data: slotData } = useQuery({
    queryKey: ['portal-slots', booking.doctorId, booking.date],
    enabled: Boolean(bookOpen && booking.doctorId && booking.date),
    queryFn: async () =>
      (await api.get(`/doctors/${booking.doctorId}/available-slots?date=${booking.date}`)).data.data,
  });

  const bookMut = useMutation({
    mutationFn: () =>
      api.post('/portal/appointments', {
        doctorId: booking.doctorId,
        scheduledStart: booking.selectedSlot,
        reason: booking.reason,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portal'] });
      setBookOpen(false);
      addToast({ title: 'Appointment Confirmed', message: 'Your doctor booking is confirmed.' });
    },
    onError: (err) => addToast({ title: 'Booking Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const cancelMut = useMutation({
    mutationFn: (id) => api.post(`/portal/appointments/${id}/cancel`, {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portal'] });
      addToast({ title: 'Appointment Cancelled' });
    },
  });

  const openPdf = async (endpoint) => {
    try {
      const res = await api.get(endpoint, { responseType: 'blob' });
      window.open(URL.createObjectURL(res.data), '_blank');
    } catch (err) {
      addToast({ title: 'PDF Unavailable', message: getApiErrorMessage(err), type: 'warning' });
    }
  };

  if (isLoading) return <SkeletonCard count={4} />;

  const patient = summary?.patient;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Welcome, ${patient?.firstName || 'Patient'} ${patient?.lastName || ''}`}
        subtitle={`UHID: ${patient?.uhid || '-'} • Self-Service Patient Health Portal`}
        actions={
          <ClayButton
            onClick={() => {
              setBooking((b) => ({ ...b, doctorId: doctors[0]?.id || '', selectedSlot: '' }));
              setBookOpen(true);
            }}
          >
            <Plus className="w-4 h-4" /> Book Appointment
          </ClayButton>
        }
      />

      {section === 'summary' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <ClayStatCard label="Upcoming Appointments" value={summary?.upcomingAppointments?.length || 0} tone="sky" icon={Calendar} />
          <ClayStatCard label="Active Prescriptions" value={summary?.prescriptionsCount || 0} tone="teal" icon={Pill} />
          <ClayStatCard label="Verified Lab Reports" value={summary?.verifiedReportsCount || 0} tone="lavender" icon={FlaskConical} />
          <ClayStatCard label="Outstanding Balance" value={formatINR(summary?.outstandingBalance || 0)} tone="emerald" icon={Receipt} />
        </div>
      )}

      {(section === 'summary' || section === 'appointments') && (
        <ClayCard className="space-y-3">
          <h3 className="text-base font-bold text-clay-navy">My Appointments</h3>
          {myAppointments.map((a) => (
            <div key={a.id} className="clay-card-sm p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-sm text-clay-navy">
                  {a.appointmentNo} — Dr. {a.doctor.user.firstName} {a.doctor.user.lastName}
                </p>
                <p className="text-xs text-clay-muted">
                  {a.department?.name} • {formatDateTime(a.scheduledStart)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <ClayBadge tone={statusTone(a.status)}>{a.status}</ClayBadge>
                {['REQUESTED', 'CONFIRMED'].includes(a.status) && (
                  <ClayButton size="sm" variant="danger" onClick={() => cancelMut.mutate(a.id)}>
                    Cancel
                  </ClayButton>
                )}
              </div>
            </div>
          ))}
        </ClayCard>
      )}

      {(section === 'summary' || section === 'prescriptions') && (
        <ClayCard className="space-y-3">
          <h3 className="text-base font-bold text-clay-navy">My Prescriptions</h3>
          {myPrescriptions.map((rx) => (
            <div key={rx.id} className="clay-card-sm p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-sm text-clay-navy">{rx.rxNumber} — Dr. {rx.doctor.user.firstName} {rx.doctor.user.lastName}</p>
                <p className="text-xs text-clay-muted">
                  {rx.items.map((i) => `${i.medicineName} (${i.dosage})`).join(', ')}
                </p>
              </div>
              <ClayButton size="sm" variant="secondary" onClick={() => openPdf(`/prescriptions/${rx.id}/pdf`)}>
                <FileDown className="w-3.5 h-3.5" /> PDF
              </ClayButton>
            </div>
          ))}
        </ClayCard>
      )}

      {(section === 'summary' || section === 'labs') && (
        <ClayCard className="space-y-3">
          <h3 className="text-base font-bold text-clay-navy">Verified Laboratory Reports</h3>
          {myLabs.map((lo) => (
            <div key={lo.id} className="clay-card-sm p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-sm text-clay-navy">{lo.report?.reportNumber || lo.orderNumber}</p>
                <p className="text-xs text-clay-muted">
                  Verified: {formatDate(lo.report?.verifiedAt)} • Tests: {lo.items.map((i) => i.testNameSnapshot).join(', ')}
                </p>
              </div>
              <ClayButton size="sm" variant="secondary" onClick={() => openPdf(`/laboratory/orders/${lo.id}/report/pdf`)}>
                <FileDown className="w-3.5 h-3.5" /> Download Report
              </ClayButton>
            </div>
          ))}
        </ClayCard>
      )}

      {(section === 'summary' || section === 'invoices') && (
        <ClayCard className="space-y-3">
          <h3 className="text-base font-bold text-clay-navy">My Invoices & Payments</h3>
          {myInvoices.map((inv) => (
            <div key={inv.id} className="clay-card-sm p-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-sm text-clay-navy">{inv.invoiceNumber}</p>
                <p className="text-xs text-clay-muted">
                  Total: {formatINR(inv.totalAmount)} • Paid: {formatINR(inv.paidAmount)} • Balance: {formatINR(inv.balanceDue)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <ClayBadge tone={statusTone(inv.paymentStatus)}>{inv.paymentStatus}</ClayBadge>
                <ClayButton size="sm" variant="secondary" onClick={() => openPdf(`/billing/invoices/${inv.id}/pdf`)}>
                  <FileDown className="w-3.5 h-3.5" /> Receipt PDF
                </ClayButton>
              </div>
            </div>
          ))}
        </ClayCard>
      )}

      <ClayModal open={bookOpen} onClose={() => setBookOpen(false)} title="Book Doctor Appointment">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            bookMut.mutate();
          }}
          className="space-y-3.5"
        >
          <ClaySelect
            label="Select Doctor"
            value={booking.doctorId}
            onChange={(e) => setBooking({ ...booking, doctorId: e.target.value, selectedSlot: '' })}
            options={doctors.map((d) => ({
              value: d.id,
              label: `Dr. ${d.user.firstName} ${d.user.lastName} (${d.specialization} • ${formatINR(d.consultationFee)})`,
            }))}
          />
          <ClayInput
            label="Preferred Date"
            type="date"
            value={booking.date}
            onChange={(e) => setBooking({ ...booking, date: e.target.value, selectedSlot: '' })}
          />
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-40 overflow-y-auto">
            {(slotData?.slots || []).map((s) => (
              <button
                key={s.startTime}
                type="button"
                disabled={!s.available}
                onClick={() => setBooking({ ...booking, selectedSlot: s.scheduledStart })}
                className={`px-2 py-2 rounded-xl text-xs font-bold ${
                  !s.available
                    ? 'bg-slate-200/50 text-slate-400 line-through'
                    : booking.selectedSlot === s.scheduledStart
                      ? 'clay-pill-active text-white'
                      : 'clay-card-sm text-clay-navy'
                }`}
              >
                {s.startTime}
              </button>
            ))}
          </div>
          <ClayInput label="Reason" value={booking.reason} onChange={(e) => setBooking({ ...booking, reason: e.target.value })} />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setBookOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" disabled={!booking.selectedSlot} loading={bookMut.isPending}>Book Slot</ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}

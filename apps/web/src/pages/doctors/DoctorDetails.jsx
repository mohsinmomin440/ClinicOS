import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Save, CalendarOff } from 'lucide-react';
import { api } from '@/services/api';
import { formatDate, formatINR, getApiErrorMessage } from '@/utils/cn';
import { useUiStore } from '@/store/useUiStore';
import { ClayCard, ClayButton, ClayInput, ClayBadge } from '@/components/clay';
import { PageHeader, SkeletonTable } from '@/components/ui/States';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function DoctorDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { addToast } = useUiStore();

  const [schedules, setSchedules] = useState([]);
  const [leaveForm, setLeaveForm] = useState({ startDate: '', endDate: '', reason: '' });

  const { data: doctor, isLoading } = useQuery({
    queryKey: ['doctor', id],
    queryFn: async () => (await api.get(`/doctors/${id}`)).data.data,
  });

  useEffect(() => {
    if (doctor?.schedules) {
      setSchedules(
        DAYS.map((name, dayOfWeek) => {
          const found = doctor.schedules.find((s) => s.dayOfWeek === dayOfWeek);
          return (
            found || {
              dayOfWeek,
              startTime: '09:00',
              endTime: '17:00',
              slotDurationMinutes: doctor.appointmentDuration || 15,
              isActive: false,
            }
          );
        })
      );
    }
  }, [doctor]);

  const saveSchedMut = useMutation({
    mutationFn: () =>
      api.put(`/doctors/${id}/schedules`, {
        schedules: schedules.filter((s) => s.isActive),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctor', id] });
      addToast({ title: 'Schedule Updated', message: 'Doctor availability hours updated.' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const addLeaveMut = useMutation({
    mutationFn: () => api.post(`/doctors/${id}/leaves`, leaveForm),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctor', id] });
      setLeaveForm({ startDate: '', endDate: '', reason: '' });
      addToast({ title: 'Leave Recorded', message: 'Slot booking engine updated for leave period.' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  if (isLoading || !doctor) return <SkeletonTable rows={5} />;

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Dr. ${doctor.user.firstName} ${doctor.user.lastName}`}
        subtitle={`${doctor.specialization} • ${doctor.department?.name} • Fee: ${formatINR(doctor.consultationFee)}`}
        actions={
          <ClayButton variant="secondary" size="sm" onClick={() => navigate('/doctors')}>
            <ArrowLeft className="w-4 h-4" /> Back
          </ClayButton>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <ClayCard className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-clay-navy">Weekly Shift Timings</h3>
            <ClayButton size="sm" loading={saveSchedMut.isPending} onClick={() => saveSchedMut.mutate()}>
              <Save className="w-4 h-4" /> Save Schedule
            </ClayButton>
          </div>
          <div className="space-y-2.5">
            {schedules.map((s, idx) => (
              <div key={s.dayOfWeek} className="clay-card-sm p-3 flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-sm font-bold text-clay-navy min-w-[120px]">
                  <input
                    type="checkbox"
                    checked={s.isActive}
                    onChange={(e) => {
                      const next = [...schedules];
                      next[idx] = { ...s, isActive: e.target.checked };
                      setSchedules(next);
                    }}
                    className="w-4 h-4 accent-teal-600"
                  />
                  {DAYS[s.dayOfWeek]}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="time"
                    value={s.startTime}
                    onChange={(e) => {
                      const next = [...schedules];
                      next[idx] = { ...s, startTime: e.target.value };
                      setSchedules(next);
                    }}
                    className="clay-inset px-2.5 py-1.5 rounded-xl text-xs"
                  />
                  <span className="text-xs text-clay-muted">to</span>
                  <input
                    type="time"
                    value={s.endTime}
                    onChange={(e) => {
                      const next = [...schedules];
                      next[idx] = { ...s, endTime: e.target.value };
                      setSchedules(next);
                    }}
                    className="clay-inset px-2.5 py-1.5 rounded-xl text-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        </ClayCard>

        <ClayCard className="space-y-4">
          <h3 className="text-base font-bold text-clay-navy flex items-center gap-2">
            <CalendarOff className="w-4 h-4 text-rose-500" /> Leave & Unavailability
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addLeaveMut.mutate();
            }}
            className="space-y-3"
          >
            <ClayInput
              label="From Date/Time"
              type="datetime-local"
              required
              value={leaveForm.startDate}
              onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
            />
            <ClayInput
              label="To Date/Time"
              type="datetime-local"
              required
              value={leaveForm.endDate}
              onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
            />
            <ClayInput
              label="Reason"
              required
              value={leaveForm.reason}
              onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
            />
            <ClayButton type="submit" size="sm" loading={addLeaveMut.isPending} className="w-full">
              Record Leave
            </ClayButton>
          </form>

          <div className="space-y-2 pt-2 border-t border-slate-200/50 dark:border-slate-700/50">
            {doctor.leaves?.map((l) => (
              <div key={l.id} className="clay-card-sm p-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="font-bold">{formatDate(l.startDate)} – {formatDate(l.endDate)}</span>
                  <ClayBadge tone="amber">{l.status}</ClayBadge>
                </div>
                <p className="text-clay-muted mt-1">{l.reason}</p>
              </div>
            ))}
          </div>
        </ClayCard>
      </div>
    </div>
  );
}

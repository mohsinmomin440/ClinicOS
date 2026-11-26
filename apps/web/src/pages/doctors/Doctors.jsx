import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Stethoscope, Plus, CalendarClock } from 'lucide-react';
import { api } from '@/services/api';
import { formatINR, getApiErrorMessage } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { PERMISSIONS } from '@clinicos/shared';
import {
  ClayCard,
  ClayButton,
  ClayInput,
  ClaySelect,
  ClayBadge,
  ClayModal,
} from '@/components/clay';
import { PageHeader, SkeletonCard, EmptyState } from '@/components/ui/States';

export function Doctors() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    departmentId: '',
    specialization: '',
    qualification: 'MBBS, MD',
    registrationNo: '',
    experienceYears: 5,
    consultationFee: 700,
    appointmentDuration: 15,
    phone: '',
  });

  const { data: doctors = [], isLoading } = useQuery({
    queryKey: ['doctors'],
    queryFn: async () => (await api.get('/doctors?limit=50')).data.data,
  });

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get('/admin/departments?activeOnly=true')).data.data,
  });

  const createMut = useMutation({
    mutationFn: (payload) => api.post('/doctors', payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctors'] });
      setModalOpen(false);
      addToast({ title: 'Doctor Added', message: 'Doctor profile and default schedule created.' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Doctors & Schedules"
        subtitle="Manage specialist profiles, consultation fees, weekly schedules & availability"
        actions={
          hasPermission(PERMISSIONS.DOCTORS_MANAGE) && (
            <ClayButton
              onClick={() => {
                setForm((f) => ({ ...f, departmentId: departments[0]?.id || '' }));
                setModalOpen(true);
              }}
            >
              <Plus className="w-4 h-4" /> Add Doctor
            </ClayButton>
          )
        }
      />

      {isLoading ? (
        <SkeletonCard count={3} />
      ) : !doctors.length ? (
        <ClayCard>
          <EmptyState icon={Stethoscope} title="No doctors configured" />
        </ClayCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {doctors.map((doc) => (
            <ClayCard key={doc.id} className="flex flex-col justify-between gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl clay-pill-active flex items-center justify-center text-white font-bold shrink-0">
                    Dr
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-clay-navy truncate">
                      Dr. {doc.user.firstName} {doc.user.lastName}
                    </h3>
                    <p className="text-xs font-semibold text-teal-600 truncate">{doc.specialization}</p>
                    <p className="text-[11px] text-clay-muted truncate">{doc.qualification}</p>
                  </div>
                </div>
                <ClayBadge tone={doc.isActive ? 'mint' : 'red'}>
                  {doc.isActive ? 'Active' : 'Inactive'}
                </ClayBadge>
              </div>

              <div className="clay-card-sm p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-clay-muted">Department</span>
                  <span className="font-semibold text-clay-navy">{doc.department?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-clay-muted">Consultation Fee</span>
                  <span className="font-bold text-teal-600">{formatINR(doc.consultationFee)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-clay-muted">Slot Duration</span>
                  <span className="font-semibold">{doc.appointmentDuration} mins</span>
                </div>
              </div>

              <ClayButton
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => navigate(`/doctors/${doc.id}`)}
              >
                <CalendarClock className="w-4 h-4" /> Profile & Weekly Schedule
              </ClayButton>
            </ClayCard>
          ))}
        </div>
      )}

      <ClayModal open={modalOpen} onClose={() => setModalOpen(false)} title="Create Doctor Profile">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMut.mutate(form);
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
        >
          <ClayInput
            label="First Name *"
            required
            value={form.firstName}
            onChange={(e) => setForm({ ...form, firstName: e.target.value })}
          />
          <ClayInput
            label="Last Name *"
            required
            value={form.lastName}
            onChange={(e) => setForm({ ...form, lastName: e.target.value })}
          />
          <ClayInput
            label="Email *"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <ClaySelect
            label="Department *"
            value={form.departmentId}
            onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
            options={departments.map((d) => ({ value: d.id, label: d.name }))}
          />
          <ClayInput
            label="Specialization *"
            required
            value={form.specialization}
            onChange={(e) => setForm({ ...form, specialization: e.target.value })}
          />
          <ClayInput
            label="Qualification *"
            required
            value={form.qualification}
            onChange={(e) => setForm({ ...form, qualification: e.target.value })}
          />
          <ClayInput
            label="Registration No *"
            required
            value={form.registrationNo}
            onChange={(e) => setForm({ ...form, registrationNo: e.target.value })}
          />
          <ClayInput
            label="Consultation Fee (INR) *"
            type="number"
            required
            value={form.consultationFee}
            onChange={(e) => setForm({ ...form, consultationFee: e.target.value })}
          />
          <ClayInput
            label="Slot Duration (Minutes)"
            type="number"
            value={form.appointmentDuration}
            onChange={(e) => setForm({ ...form, appointmentDuration: e.target.value })}
          />
          <ClayInput
            label="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </ClayButton>
            <ClayButton type="submit" loading={createMut.isPending}>
              Create Doctor
            </ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Search, Users, Eye, AlertTriangle } from 'lucide-react';
import { api } from '@/services/api';
import { formatDate, getApiErrorMessage } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { PERMISSIONS, BLOOD_GROUPS, GENDERS } from '@clinicos/shared';
import {
  ClayCard,
  ClayButton,
  ClayInput,
  ClaySelect,
  ClayBadge,
  ClayModal,
  ClayTableContainer,
  statusTone,
} from '@/components/clay';
import { PageHeader, SkeletonTable, EmptyState, ErrorState } from '@/components/ui/States';

const EMPTY_PATIENT = {
  firstName: '',
  lastName: '',
  dateOfBirth: '1995-01-01',
  gender: 'FEMALE',
  phone: '',
  email: '',
  address: '',
  bloodGroup: 'UNKNOWN',
  emergencyContactName: '',
  emergencyContactPhone: '',
  allergiesSummary: '',
  medicalHistorySummary: '',
  createPortalAccount: false,
  portalPassword: '',
};

export function Patients() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_PATIENT);
  const [duplicateMatches, setDuplicateMatches] = useState([]);
  const [formError, setFormError] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patients', { search, page }],
    queryFn: async () => {
      const res = await api.get(`/patients?page=${page}&limit=15&search=${encodeURIComponent(search)}`);
      return res.data;
    },
  });

  const registerMut = useMutation({
    mutationFn: (payload) => api.post('/patients', payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['patients'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      addToast({
        title: 'Patient Registered',
        message: `Assigned UHID ${res.data.data.uhid}`,
      });
      setModalOpen(false);
      setForm(EMPTY_PATIENT);
      setDuplicateMatches([]);
      setFormError('');
    },
    onError: (err) => {
      const details = err?.response?.data?.details;
      if (err?.response?.data?.code === 'POSSIBLE_DUPLICATE_PATIENT' && details?.duplicates) {
        setDuplicateMatches(details.duplicates);
        setFormError(err.response.data.message);
      } else {
        setFormError(getApiErrorMessage(err));
      }
    },
  });

  const rows = data?.data || [];
  const meta = data?.meta;

  const columns = [
    {
      key: 'uhid',
      header: 'UHID',
      render: (r) => <ClayBadge tone="teal">{r.uhid}</ClayBadge>,
    },
    {
      key: 'name',
      header: 'Patient Name',
      render: (r) => (
        <div>
          <p className="font-bold text-clay-navy">
            {r.firstName} {r.lastName}
          </p>
          <p className="text-xs text-clay-muted">{r.email || 'No email'}</p>
        </div>
      ),
    },
    { key: 'phone', header: 'Phone' },
    {
      key: 'gender',
      header: 'Gender / Blood',
      render: (r) => (
        <span className="text-xs font-medium">
          {r.gender} • {r.bloodGroup.replace('_POS', '+').replace('_NEG', '-')}
        </span>
      ),
    },
    {
      key: 'registeredAt',
      header: 'Registered',
      render: (r) => <span className="text-xs">{formatDate(r.registeredAt)}</span>,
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
        <ClayButton size="sm" variant="secondary" onClick={() => navigate(`/patients/${r.id}`)}>
          <Eye className="w-3.5 h-3.5" /> Profile
        </ClayButton>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Patient Directory"
        subtitle="UHID registry, duplicate-safe registration, medical records & documents"
        actions={
          hasPermission(PERMISSIONS.PATIENTS_CREATE) && (
            <ClayButton
              onClick={() => {
                setDuplicateMatches([]);
                setFormError('');
                setModalOpen(true);
              }}
            >
              <UserPlus className="w-4 h-4" /> Register Patient
            </ClayButton>
          )
        }
      />

      <ClayCard padding="p-4">
        <ClayInput
          icon={Search}
          placeholder="Search by UHID (CLN-2026-...), name, phone or email..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </ClayCard>

      {isLoading ? (
        <SkeletonTable rows={6} />
      ) : isError ? (
        <ErrorState message="Unable to fetch patients." onRetry={refetch} />
      ) : (
        <ClayTableContainer
          columns={columns}
          rows={rows}
          meta={meta}
          onPageChange={setPage}
          emptyState={
            <EmptyState
              icon={Users}
              title="No matching patients"
              description="Try searching with a different UHID, name, or phone number, or register a new patient."
            />
          }
          renderMobileCard={(r) => (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-clay-navy">
                    {r.firstName} {r.lastName}
                  </p>
                  <p className="text-xs text-clay-muted">{r.phone}</p>
                </div>
                <ClayBadge tone="teal">{r.uhid}</ClayBadge>
              </div>
              <div className="flex items-center justify-between pt-1">
                <ClayBadge tone={statusTone(r.status)}>{r.status}</ClayBadge>
                <ClayButton size="sm" variant="secondary" onClick={() => navigate(`/patients/${r.id}`)}>
                  View Profile
                </ClayButton>
              </div>
            </div>
          )}
        />
      )}

      <ClayModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Register New Patient"
        subtitle="Server generates a unique UHID and captures DPDP clinical consent"
        maxWidth="max-w-2xl"
      >
        {formError && (
          <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 space-y-2">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {formError}
            </p>
            {duplicateMatches.length > 0 && (
              <div className="space-y-1.5">
                {duplicateMatches.map((dup) => (
                  <div key={dup.id} className="flex items-center justify-between bg-white/70 dark:bg-slate-900/50 p-2 rounded-xl">
                    <span>
                      <strong>{dup.firstName} {dup.lastName}</strong> ({dup.uhid}) • {dup.phone}
                    </span>
                    <ClayButton size="sm" variant="secondary" onClick={() => navigate(`/patients/${dup.id}`)}>
                      Open Existing
                    </ClayButton>
                  </div>
                ))}
                <ClayButton
                  size="sm"
                  variant="primary"
                  onClick={() => registerMut.mutate({ ...form, confirmDuplicateProceed: true })}
                >
                  Confirm Not Duplicate & Register New UHID
                </ClayButton>
              </div>
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            registerMut.mutate(form);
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
            label="Date of Birth *"
            type="date"
            required
            value={form.dateOfBirth}
            onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
          />
          <ClaySelect
            label="Gender *"
            value={form.gender}
            onChange={(e) => setForm({ ...form, gender: e.target.value })}
            options={GENDERS.map((g) => ({ value: g, label: g }))}
          />
          <ClayInput
            label="Phone Number *"
            required
            placeholder="+91 98450 00000"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <ClayInput
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <ClaySelect
            label="Blood Group"
            value={form.bloodGroup}
            onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
            options={BLOOD_GROUPS.map((bg) => ({ value: bg, label: bg.replace('_POS', ' +').replace('_NEG', ' -') }))}
          />
          <ClayInput
            label="Emergency Contact Name"
            value={form.emergencyContactName}
            onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
          />
          <ClayInput
            label="Emergency Contact Phone"
            value={form.emergencyContactPhone}
            onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
          />
          <ClayInput
            label="Address"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
          <ClayInput
            label="Allergies"
            placeholder="e.g. Penicillin, Sulfa"
            value={form.allergiesSummary}
            onChange={(e) => setForm({ ...form, allergiesSummary: e.target.value })}
          />
          <ClayInput
            label="Medical History Summary"
            placeholder="Chronic conditions, prior surgeries..."
            value={form.medicalHistorySummary}
            onChange={(e) => setForm({ ...form, medicalHistorySummary: e.target.value })}
          />

          <div className="sm:col-span-2 clay-card-sm p-3 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-bold text-clay-navy cursor-pointer">
              <input
                type="checkbox"
                checked={form.createPortalAccount}
                onChange={(e) => setForm({ ...form, createPortalAccount: e.target.checked })}
                className="w-4 h-4 accent-teal-600"
              />
              Create Patient Portal Login (requires patient email)
            </label>
            {form.createPortalAccount && (
              <ClayInput
                label="Portal Password (min 8 chars) *"
                type="password"
                required
                minLength={8}
                value={form.portalPassword}
                onChange={(e) => setForm({ ...form, portalPassword: e.target.value })}
              />
            )}
          </div>

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </ClayButton>
            <ClayButton type="submit" loading={registerMut.isPending}>
              Register Patient & Generate UHID
            </ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}

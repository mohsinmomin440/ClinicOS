import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Check, X } from 'lucide-react';
import { api } from '@/services/api';
import { formatDate, getApiErrorMessage } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { PERMISSIONS } from '@clinicos/shared';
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
import { PageHeader } from '@/components/ui/States';

export function StaffHR() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();
  const [tab, setTab] = useState('directory');
  const [staffOpen, setStaffOpen] = useState(false);
  const [form, setForm] = useState({ fullName: '', jobTitle: '', departmentId: '', phone: '', email: '' });
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftForm, setShiftForm] = useState({ staffId: '', shiftDate: new Date().toISOString().slice(0, 10), startTime: '08:00', endTime: '16:00', shiftType: 'MORNING' });
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({ staffId: '', leaveType: 'CASUAL', startDate: '', endDate: '', reason: '' });

  const { data: staff = [] } = useQuery({
    queryKey: ['staff', 'list'],
    queryFn: async () => (await api.get('/staff?limit=50')).data.data,
  });
  const { data: shifts = [] } = useQuery({
    queryKey: ['staff', 'shifts'],
    queryFn: async () => (await api.get('/staff/shifts')).data.data,
  });
  const { data: attendance = [] } = useQuery({
    queryKey: ['staff', 'attendance'],
    queryFn: async () => (await api.get('/staff/attendance')).data.data,
  });
  const { data: leaves = [] } = useQuery({
    queryKey: ['staff', 'leaves'],
    queryFn: async () => (await api.get('/staff/leaves')).data.data,
  });
  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get('/admin/departments')).data.data,
  });

  const addStaffMut = useMutation({
    mutationFn: () => api.post('/staff', form),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff'] });
      setStaffOpen(false);
      addToast({ title: 'Staff Profile Added' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const markPresentMut = useMutation({
    mutationFn: (staffId) =>
      api.post('/staff/attendance', {
        staffId,
        date: new Date().toISOString().slice(0, 10),
        status: 'PRESENT',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff', 'attendance'] });
      addToast({ title: 'Attendance Marked' });
    },
  });

  const reviewLeaveMut = useMutation({
    mutationFn: ({ id, status }) => api.patch(`/staff/leaves/${id}/review`, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff', 'leaves'] });
      addToast({ title: 'Leave Reviewed' });
    },
  });

  const createShiftMut = useMutation({
    mutationFn: () => api.post('/staff/shifts', shiftForm),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff', 'shifts'] });
      setShiftOpen(false);
      addToast({ title: 'Shift Scheduled' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createLeaveMut = useMutation({
    mutationFn: () => api.post('/staff/leaves', leaveForm),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['staff', 'leaves'] });
      setLeaveOpen(false);
      addToast({ title: 'Leave Request Submitted' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Staff & HR Operations"
        subtitle="Staff profiles, shift rosters, attendance & leave approvals (isolated from clinical EMR)"
        actions={
          <div className="flex flex-wrap gap-2">
            {staff.length > 0 && (
              <ClayButton
                variant="secondary"
                onClick={() => {
                  setLeaveForm({ staffId: staff[0]?.id || '', leaveType: 'CASUAL', startDate: '', endDate: '', reason: '' });
                  setLeaveOpen(true);
                }}
              >
                <Plus className="w-4 h-4" /> Request Leave
              </ClayButton>
            )}
            {hasPermission(PERMISSIONS.STAFF_MANAGE) && (
              <>
                {staff.length > 0 && (
                  <ClayButton
                    variant="secondary"
                    onClick={() => {
                      setShiftForm((s) => ({ ...s, staffId: staff[0]?.id || '' }));
                      setShiftOpen(true);
                    }}
                  >
                    <Plus className="w-4 h-4" /> Schedule Shift
                  </ClayButton>
                )}
                <ClayButton
                  onClick={() => {
                    setForm({ fullName: '', jobTitle: '', departmentId: departments[0]?.id || '', phone: '', email: '' });
                    setStaffOpen(true);
                  }}
                >
                  <Plus className="w-4 h-4" /> Add Staff Member
                </ClayButton>
              </>
            )}
          </div>
        }
      />

      <ClayTabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { value: 'directory', label: `Staff Directory (${staff.length})` },
          { value: 'attendance', label: `Attendance (${attendance.length})` },
          { value: 'shifts', label: `Shifts (${shifts.length})` },
          { value: 'leaves', label: `Leave Requests (${leaves.length})` },
        ]}
      />

      {tab === 'directory' && (
        <ClayTableContainer
          columns={[
            { key: 'employeeCode', header: 'Code', render: (r) => <ClayBadge tone="teal">{r.employeeCode}</ClayBadge> },
            { key: 'fullName', header: 'Name', render: (r) => <span className="font-bold">{r.fullName}</span> },
            { key: 'jobTitle', header: 'Role / Title' },
            { key: 'department', header: 'Department', render: (r) => r.department?.name || '-' },
            { key: 'phone', header: 'Contact' },
            {
              key: 'actions',
              header: 'Attendance',
              render: (r) =>
                hasPermission(PERMISSIONS.HR_ATTENDANCE_MANAGE) && (
                  <ClayButton size="sm" variant="secondary" onClick={() => markPresentMut.mutate(r.id)}>
                    Mark Present Today
                  </ClayButton>
                ),
            },
          ]}
          rows={staff}
        />
      )}

      {tab === 'attendance' && (
        <ClayTableContainer
          columns={[
            { key: 'staff', header: 'Staff', render: (r) => <span className="font-bold">{r.staff.fullName}</span> },
            { key: 'date', header: 'Date', render: (r) => formatDate(r.date) },
            { key: 'status', header: 'Status', render: (r) => <ClayBadge tone={statusTone(r.status)}>{r.status}</ClayBadge> },
          ]}
          rows={attendance}
        />
      )}

      {tab === 'shifts' && (
        <ClayTableContainer
          columns={[
            { key: 'staff', header: 'Staff', render: (r) => <span className="font-bold">{r.staff.fullName}</span> },
            { key: 'shiftDate', header: 'Date', render: (r) => formatDate(r.shiftDate) },
            { key: 'shiftType', header: 'Shift', render: (r) => <ClayBadge tone="lavender">{r.shiftType}</ClayBadge> },
            { key: 'time', header: 'Window', render: (r) => `${r.startTime} - ${r.endTime}` },
          ]}
          rows={shifts}
        />
      )}

      {tab === 'leaves' && (
        <div className="space-y-3">
          {leaves.map((l) => (
            <ClayCard key={l.id} className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-clay-navy">{l.staff.fullName} — {l.leaveType}</p>
                <p className="text-xs text-clay-muted">
                  {formatDate(l.startDate)} to {formatDate(l.endDate)} • {l.reason}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <ClayBadge tone={statusTone(l.status)}>{l.status}</ClayBadge>
                {l.status === 'PENDING' && hasPermission(PERMISSIONS.HR_LEAVE_APPROVE) && (
                  <>
                    <ClayButton size="sm" onClick={() => reviewLeaveMut.mutate({ id: l.id, status: 'APPROVED' })}>
                      <Check className="w-3.5 h-3.5" /> Approve
                    </ClayButton>
                    <ClayButton size="sm" variant="danger" onClick={() => reviewLeaveMut.mutate({ id: l.id, status: 'REJECTED' })}>
                      <X className="w-3.5 h-3.5" /> Reject
                    </ClayButton>
                  </>
                )}
              </div>
            </ClayCard>
          ))}
        </div>
      )}

      <ClayModal open={staffOpen} onClose={() => setStaffOpen(false)} title="Add Staff Profile">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addStaffMut.mutate();
          }}
          className="space-y-3"
        >
          <ClayInput label="Full Name *" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          <ClayInput label="Job Title *" required value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} />
          <ClaySelect label="Department" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} options={departments.map((d) => ({ value: d.id, label: d.name }))} />
          <ClayInput label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <ClayInput label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setStaffOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={addStaffMut.isPending}>Create Staff</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={shiftOpen} onClose={() => setShiftOpen(false)} title="Schedule Staff Shift">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createShiftMut.mutate();
          }}
          className="space-y-3"
        >
          <ClaySelect label="Staff *" value={shiftForm.staffId} onChange={(e) => setShiftForm({ ...shiftForm, staffId: e.target.value })} options={staff.map((s) => ({ value: s.id, label: `${s.fullName} (${s.employeeCode})` }))} />
          <ClayInput label="Date *" type="date" required value={shiftForm.shiftDate} onChange={(e) => setShiftForm({ ...shiftForm, shiftDate: e.target.value })} />
          <ClaySelect
            label="Shift Type"
            value={shiftForm.shiftType}
            onChange={(e) => setShiftForm({ ...shiftForm, shiftType: e.target.value })}
            options={[
              { value: 'MORNING', label: 'MORNING' },
              { value: 'AFTERNOON', label: 'AFTERNOON' },
              { value: 'NIGHT', label: 'NIGHT' },
              { value: 'GENERAL', label: 'GENERAL' },
            ]}
          />
          <div className="grid grid-cols-2 gap-3">
            <ClayInput label="Start Time" type="time" required value={shiftForm.startTime} onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })} />
            <ClayInput label="End Time" type="time" required value={shiftForm.endTime} onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setShiftOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createShiftMut.isPending}>Save Shift</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={leaveOpen} onClose={() => setLeaveOpen(false)} title="Submit Leave Request">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createLeaveMut.mutate();
          }}
          className="space-y-3"
        >
          <ClaySelect label="Staff *" value={leaveForm.staffId} onChange={(e) => setLeaveForm({ ...leaveForm, staffId: e.target.value })} options={staff.map((s) => ({ value: s.id, label: s.fullName }))} />
          <ClayInput label="Leave Type *" required value={leaveForm.leaveType} onChange={(e) => setLeaveForm({ ...leaveForm, leaveType: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <ClayInput label="Start Date *" type="date" required value={leaveForm.startDate} onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })} />
            <ClayInput label="End Date *" type="date" required value={leaveForm.endDate} onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })} />
          </div>
          <ClayInput label="Reason *" required value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setLeaveOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createLeaveMut.isPending}>Submit Request</ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}

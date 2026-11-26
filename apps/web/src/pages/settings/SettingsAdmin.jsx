import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Settings, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { api } from '@/services/api';
import { formatDate, formatDateTime, formatINR, getApiErrorMessage } from '@/utils/cn';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { PERMISSIONS, ALL_ROLES, CHARGE_CATEGORIES } from '@clinicos/shared';
import {
  ClayCard,
  ClayButton,
  ClayInput,
  ClaySelect,
  ClayBadge,
  ClayTabs,
  ClayModal,
  ClayTableContainer,
} from '@/components/clay';
import { PageHeader } from '@/components/ui/States';

export function SettingsAdmin() {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuthStore();
  const { addToast } = useUiStore();
  const [tab, setTab] = useState('hospital');

  const [hospitalForm, setHospitalForm] = useState({
    hospitalName: '',
    address: '',
    phone: '',
    email: '',
    uhidPrefix: 'CLN',
    defaultSlotMinutes: 15,
    gstNumber: '',
  });

  const [userOpen, setUserOpen] = useState(false);
  const [newUser, setNewUser] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    roleNames: ['RECEPTIONIST'],
  });

  const [deptOpen, setDeptOpen] = useState(false);
  const [newDept, setNewDept] = useState({ code: '', name: '', floor: '' });
  const [serviceOpen, setServiceOpen] = useState(false);
  const [newService, setNewService] = useState({ code: '', name: '', category: 'CONSULTATION', unitPrice: 500, taxRate: 0 });
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [newHoliday, setNewHoliday] = useState({ date: '', name: '', description: '' });

  const { data: settingsData } = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: async () => (await api.get('/admin/settings')).data.data,
  });

  useEffect(() => {
    if (settingsData?.tenant) {
      setHospitalForm({
        hospitalName: settingsData.tenant.name || '',
        address: settingsData.tenant.address || '',
        phone: settingsData.tenant.phone || '',
        email: settingsData.tenant.email || '',
        uhidPrefix: settingsData.settings?.uhidPrefix || 'CLN',
        defaultSlotMinutes: settingsData.settings?.defaultSlotMinutes || 15,
        gstNumber: settingsData.settings?.gstNumber || '',
      });
    }
  }, [settingsData]);

  const { data: users = [] } = useQuery({
    queryKey: ['admin', 'users'],
    enabled: hasPermission(PERMISSIONS.ADMIN_USERS_MANAGE),
    queryFn: async () => (await api.get('/admin/users?limit=50')).data.data,
  });

  const { data: rolesData } = useQuery({
    queryKey: ['admin', 'roles'],
    enabled: hasPermission(PERMISSIONS.ADMIN_USERS_MANAGE),
    queryFn: async () => (await api.get('/admin/roles')).data.data,
  });

  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: async () => (await api.get('/admin/departments')).data.data,
  });

  const { data: services = [] } = useQuery({
    queryKey: ['admin', 'services'],
    queryFn: async () => (await api.get('/admin/services')).data.data,
  });

  const { data: holidays = [] } = useQuery({
    queryKey: ['admin', 'holidays'],
    queryFn: async () => (await api.get('/admin/holidays')).data.data,
  });

  const { data: auditLogs = [] } = useQuery({
    queryKey: ['admin', 'audit'],
    enabled: hasPermission(PERMISSIONS.ADMIN_AUDIT_READ),
    queryFn: async () => (await api.get('/admin/audit-logs?limit=50')).data.data,
  });

  const saveSettingsMut = useMutation({
    mutationFn: () => api.put('/admin/settings', hospitalForm),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'settings'] });
      addToast({ title: 'Settings Saved' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createUserMut = useMutation({
    mutationFn: () => api.post('/admin/users', newUser),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      setUserOpen(false);
      addToast({ title: 'User Account Created' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const toggleUserActiveMut = useMutation({
    mutationFn: ({ id, isActive }) => api.patch(`/admin/users/${id}`, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] });
      addToast({ title: 'User Status Updated' });
    },
  });

  const createDeptMut = useMutation({
    mutationFn: () => api.post('/admin/departments', newDept),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['departments'] });
      setDeptOpen(false);
      addToast({ title: 'Department Created' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createServiceMut = useMutation({
    mutationFn: () => api.post('/admin/services', newService),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'services'] });
      setServiceOpen(false);
      setNewService({ code: '', name: '', category: 'CONSULTATION', unitPrice: 500, taxRate: 0 });
      addToast({ title: 'Hospital Service Added' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const createHolidayMut = useMutation({
    mutationFn: () => api.post('/admin/holidays', newHoliday),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'holidays'] });
      setHolidayOpen(false);
      setNewHoliday({ date: '', name: '', description: '' });
      addToast({ title: 'Hospital Holiday Added' });
    },
    onError: (err) => addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' }),
  });

  const deleteHolidayMut = useMutation({
    mutationFn: (id) => api.delete(`/admin/holidays/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'holidays'] });
      addToast({ title: 'Holiday Removed' });
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Administration & Settings"
        subtitle="Hospital configuration, users, 11-role RBAC matrix, departments, services & audit trail"
      />

      <ClayTabs
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { value: 'hospital', label: 'Hospital Settings' },
          ...(hasPermission(PERMISSIONS.ADMIN_USERS_MANAGE)
            ? [
                { value: 'users', label: `Users (${users.length})` },
                { value: 'roles', label: `Roles & RBAC (${rolesData?.roles?.length || 0})` },
              ]
            : []),
          { value: 'departments', label: `Departments (${departments.length})` },
          { value: 'services', label: `Services (${services.length})` },
          { value: 'holidays', label: `Holidays (${holidays.length})` },
          ...(hasPermission(PERMISSIONS.ADMIN_AUDIT_READ)
            ? [{ value: 'audit', label: `Audit Logs (${auditLogs.length})` }]
            : []),
        ]}
      />

      {tab === 'hospital' && (
        <ClayCard className="max-w-3xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveSettingsMut.mutate();
            }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
          >
            <ClayInput label="Hospital Name" value={hospitalForm.hospitalName} onChange={(e) => setHospitalForm({ ...hospitalForm, hospitalName: e.target.value })} />
            <ClayInput label="Email" value={hospitalForm.email} onChange={(e) => setHospitalForm({ ...hospitalForm, email: e.target.value })} />
            <ClayInput label="Phone" value={hospitalForm.phone} onChange={(e) => setHospitalForm({ ...hospitalForm, phone: e.target.value })} />
            <ClayInput label="UHID Prefix" value={hospitalForm.uhidPrefix} onChange={(e) => setHospitalForm({ ...hospitalForm, uhidPrefix: e.target.value })} />
            <ClayInput label="Default Slot (mins)" type="number" value={hospitalForm.defaultSlotMinutes} onChange={(e) => setHospitalForm({ ...hospitalForm, defaultSlotMinutes: e.target.value })} />
            <ClayInput label="GST Number" value={hospitalForm.gstNumber} onChange={(e) => setHospitalForm({ ...hospitalForm, gstNumber: e.target.value })} />
            <ClayInput label="Address" containerClassName="sm:col-span-2" value={hospitalForm.address} onChange={(e) => setHospitalForm({ ...hospitalForm, address: e.target.value })} />
            {hasPermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE) && (
              <div className="sm:col-span-2 flex justify-end">
                <ClayButton type="submit" loading={saveSettingsMut.isPending}>
                  <Settings className="w-4 h-4" /> Save Configuration
                </ClayButton>
              </div>
            )}
          </form>
        </ClayCard>
      )}

      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <ClayButton onClick={() => setUserOpen(true)}>
              <Plus className="w-4 h-4" /> Create User
            </ClayButton>
          </div>
          <ClayTableContainer
            columns={[
              { key: 'name', header: 'Name', render: (u) => <span className="font-bold">{u.firstName} {u.lastName}</span> },
              { key: 'email', header: 'Email' },
              {
                key: 'roles',
                header: 'Roles',
                render: (u) => (
                  <div className="flex flex-wrap gap-1">
                    {u.roles.map((r) => <ClayBadge key={r.id} tone="teal">{r.name}</ClayBadge>)}
                  </div>
                ),
              },
              { key: 'isActive', header: 'Status', render: (u) => <ClayBadge tone={u.isActive ? 'mint' : 'red'}>{u.isActive ? 'ACTIVE' : 'DISABLED'}</ClayBadge> },
              {
                key: 'actions',
                header: 'Actions',
                render: (u) => (
                  <ClayButton
                    size="sm"
                    variant="secondary"
                    onClick={() => toggleUserActiveMut.mutate({ id: u.id, isActive: !u.isActive })}
                  >
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </ClayButton>
                ),
              },
            ]}
            rows={users}
          />
        </div>
      )}

      {tab === 'roles' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rolesData?.roles?.map((r) => (
            <ClayCard key={r.id} className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-clay-navy">{r.displayName}</h4>
                <ClayBadge tone="teal">{r.userCount} users</ClayBadge>
              </div>
              <p className="text-xs text-clay-muted">{r.permissions.length} granted module permissions</p>
              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {r.permissions.slice(0, 14).map((p) => (
                  <span key={p} className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold">
                    {p}
                  </span>
                ))}
              </div>
            </ClayCard>
          ))}
        </div>
      )}

      {tab === 'departments' && (
        <div className="space-y-4">
          {hasPermission(PERMISSIONS.ADMIN_DEPARTMENTS_MANAGE) && (
            <div className="flex justify-end">
              <ClayButton onClick={() => setDeptOpen(true)}>
                <Plus className="w-4 h-4" /> Add Department
              </ClayButton>
            </div>
          )}
          <ClayTableContainer
            columns={[
              { key: 'code', header: 'Code', render: (d) => <ClayBadge tone="teal">{d.code}</ClayBadge> },
              { key: 'name', header: 'Department Name', render: (d) => <span className="font-bold">{d.name}</span> },
              { key: 'floor', header: 'Location' },
              { key: 'doctors', header: 'Doctors', render: (d) => d._count?.doctors ?? 0 },
              { key: 'staff', header: 'Staff', render: (d) => d._count?.staff ?? 0 },
            ]}
            rows={departments}
          />
        </div>
      )}

      {tab === 'services' && (
        <div className="space-y-4">
          {hasPermission(PERMISSIONS.ADMIN_SERVICES_MANAGE) && (
            <div className="flex justify-end">
              <ClayButton onClick={() => setServiceOpen(true)}>
                <Plus className="w-4 h-4" /> Add Service
              </ClayButton>
            </div>
          )}
          <ClayTableContainer
            columns={[
              { key: 'code', header: 'Code', render: (s) => <ClayBadge tone="sky">{s.code}</ClayBadge> },
              { key: 'name', header: 'Service Name', render: (s) => <span className="font-bold">{s.name}</span> },
              { key: 'category', header: 'Category' },
              { key: 'unitPrice', header: 'Price', render: (s) => formatINR(s.unitPrice) },
            ]}
            rows={services}
          />
        </div>
      )}

      {tab === 'holidays' && (
        <div className="space-y-4">
          {hasPermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE) && (
            <div className="flex justify-end">
              <ClayButton onClick={() => setHolidayOpen(true)}>
                <Plus className="w-4 h-4" /> Add Hospital Holiday
              </ClayButton>
            </div>
          )}
          <ClayTableContainer
            columns={[
              { key: 'date', header: 'Date', render: (h) => <ClayBadge tone="amber">{formatDate(h.date)}</ClayBadge> },
              { key: 'name', header: 'Holiday', render: (h) => <span className="font-bold">{h.name}</span> },
              { key: 'description', header: 'Notes', render: (h) => h.description || '-' },
              {
                key: 'actions',
                header: 'Remove',
                render: (h) =>
                  hasPermission(PERMISSIONS.ADMIN_SETTINGS_MANAGE) && (
                    <ClayButton size="sm" variant="danger" onClick={() => deleteHolidayMut.mutate(h.id)}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </ClayButton>
                  ),
              },
            ]}
            rows={holidays}
          />
        </div>
      )}

      {tab === 'audit' && (
        <ClayTableContainer
          columns={[
            { key: 'createdAt', header: 'Time', render: (a) => <span className="text-xs">{formatDateTime(a.createdAt)}</span> },
            { key: 'module', header: 'Module', render: (a) => <ClayBadge tone="lavender">{a.module}</ClayBadge> },
            { key: 'action', header: 'Action', render: (a) => <span className="font-bold text-xs flex items-center gap-1"><ShieldAlert className="w-3.5 h-3.5 text-teal-600" /> {a.action}</span> },
            { key: 'actor', header: 'User', render: (a) => (a.user ? `${a.user.firstName} ${a.user.lastName}` : 'System') },
            { key: 'resourceType', header: 'Resource' },
          ]}
          rows={auditLogs}
        />
      )}

      <ClayModal open={userOpen} onClose={() => setUserOpen(false)} title="Create Staff / Admin Account">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createUserMut.mutate();
          }}
          className="space-y-3"
        >
          <ClayInput label="First Name *" required value={newUser.firstName} onChange={(e) => setNewUser({ ...newUser, firstName: e.target.value })} />
          <ClayInput label="Last Name *" required value={newUser.lastName} onChange={(e) => setNewUser({ ...newUser, lastName: e.target.value })} />
          <ClayInput label="Email *" type="email" required value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} />
          <ClayInput label="Password *" type="password" required minLength={8} value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
          <ClaySelect
            label="Role"
            value={newUser.roleNames[0]}
            onChange={(e) => setNewUser({ ...newUser, roleNames: [e.target.value] })}
            options={ALL_ROLES.map((r) => ({ value: r, label: r }))}
          />
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setUserOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createUserMut.isPending}>Create Account</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={deptOpen} onClose={() => setDeptOpen(false)} title="Create Department">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createDeptMut.mutate();
          }}
          className="space-y-3"
        >
          <ClayInput label="Code *" required value={newDept.code} onChange={(e) => setNewDept({ ...newDept, code: e.target.value })} />
          <ClayInput label="Name *" required value={newDept.name} onChange={(e) => setNewDept({ ...newDept, name: e.target.value })} />
          <ClayInput label="Floor" value={newDept.floor} onChange={(e) => setNewDept({ ...newDept, floor: e.target.value })} />
          <div className="flex justify-end gap-2">
            <ClayButton variant="secondary" onClick={() => setDeptOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createDeptMut.isPending}>Create</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={serviceOpen} onClose={() => setServiceOpen(false)} title="Add Billable Hospital Service">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createServiceMut.mutate();
          }}
          className="grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <ClayInput label="Code *" required value={newService.code} onChange={(e) => setNewService({ ...newService, code: e.target.value })} />
          <ClayInput label="Service Name *" required value={newService.name} onChange={(e) => setNewService({ ...newService, name: e.target.value })} />
          <ClaySelect
            label="Category"
            value={newService.category}
            onChange={(e) => setNewService({ ...newService, category: e.target.value })}
            options={CHARGE_CATEGORIES.map((c) => ({ value: c, label: c }))}
          />
          <ClayInput label="Unit Price (INR) *" type="number" step="0.01" required value={newService.unitPrice} onChange={(e) => setNewService({ ...newService, unitPrice: e.target.value })} />
          <ClayInput label="Tax Rate (%)" type="number" step="0.01" value={newService.taxRate} onChange={(e) => setNewService({ ...newService, taxRate: e.target.value })} />
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setServiceOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createServiceMut.isPending}>Save Service</ClayButton>
          </div>
        </form>
      </ClayModal>

      <ClayModal open={holidayOpen} onClose={() => setHolidayOpen(false)} title="Add Hospital Holiday">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createHolidayMut.mutate();
          }}
          className="space-y-3"
        >
          <ClayInput label="Date *" type="date" required value={newHoliday.date} onChange={(e) => setNewHoliday({ ...newHoliday, date: e.target.value })} />
          <ClayInput label="Holiday Name *" required value={newHoliday.name} onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })} />
          <ClayInput label="Description" value={newHoliday.description} onChange={(e) => setNewHoliday({ ...newHoliday, description: e.target.value })} />
          <div className="flex justify-end gap-2 pt-2">
            <ClayButton variant="secondary" onClick={() => setHolidayOpen(false)}>Cancel</ClayButton>
            <ClayButton type="submit" loading={createHolidayMut.isPending}>Add Holiday</ClayButton>
          </div>
        </form>
      </ClayModal>
    </div>
  );
}

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Shield, KeyRound, Laptop, Trash2 } from 'lucide-react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { formatDateTime, getApiErrorMessage } from '@/utils/cn';
import { ClayCard, ClayInput, ClayButton, ClayBadge } from '@/components/clay';
import { PageHeader } from '@/components/ui/States';

export function Profile() {
  const { user, saveThemePreference } = useAuthStore();
  const { theme, addToast } = useUiStore();
  const queryClient = useQueryClient();

  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '' });

  const { data: sessions = [] } = useQuery({
    queryKey: ['auth-sessions'],
    queryFn: async () => {
      const res = await api.get('/auth/sessions');
      return res.data.data;
    },
  });

  const changePwdMut = useMutation({
    mutationFn: (payload) => api.post('/auth/change-password', payload),
    onSuccess: () => {
      setPwdForm({ currentPassword: '', newPassword: '' });
      queryClient.invalidateQueries({ queryKey: ['auth-sessions'] });
      addToast({ title: 'Password Changed', message: 'Your password was updated and other sessions revoked.' });
    },
    onError: (err) => {
      addToast({ title: 'Error', message: getApiErrorMessage(err), type: 'warning' });
    },
  });

  const revokeSessionMut = useMutation({
    mutationFn: (id) => api.delete(`/auth/sessions/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['auth-sessions'] });
      addToast({ title: 'Session Revoked', message: 'Selected refresh session was terminated.' });
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader title="My Profile & Security" subtitle="Manage preferences, password, and active login sessions" />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ClayCard className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl clay-pill-active flex items-center justify-center text-white font-bold">
              {user?.firstName?.[0]}
              {user?.lastName?.[0]}
            </div>
            <div>
              <h3 className="text-lg font-bold text-clay-navy">
                {user?.firstName} {user?.lastName}
              </h3>
              <p className="text-xs text-clay-muted">{user?.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {user?.roles?.map((r) => (
              <ClayBadge key={r} tone="teal">
                <Shield className="w-3 h-3" /> {r}
              </ClayBadge>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-200/50 dark:border-slate-700/50">
            <p className="text-xs font-bold text-clay-navy mb-2">Persisted UI Theme Preference</p>
            <div className="flex gap-2">
              <ClayButton
                size="sm"
                variant={theme === 'light' ? 'primary' : 'secondary'}
                onClick={() => saveThemePreference('light')}
              >
                Light Claymorphism
              </ClayButton>
              <ClayButton
                size="sm"
                variant={theme === 'dark' ? 'primary' : 'secondary'}
                onClick={() => saveThemePreference('dark')}
              >
                Dark Navy Slate
              </ClayButton>
            </div>
          </div>
        </ClayCard>

        <ClayCard>
          <div className="flex items-center gap-2 mb-4">
            <KeyRound className="w-4 h-4 text-teal-600" />
            <h3 className="text-base font-bold text-clay-navy">Change Password</h3>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              changePwdMut.mutate(pwdForm);
            }}
            className="space-y-3"
          >
            <ClayInput
              label="Current Password"
              type="password"
              required
              value={pwdForm.currentPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
            />
            <ClayInput
              label="New Password (min 8 chars)"
              type="password"
              required
              minLength={8}
              value={pwdForm.newPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
            />
            <ClayButton type="submit" loading={changePwdMut.isPending}>
              Update Password
            </ClayButton>
          </form>
        </ClayCard>
      </div>

      <ClayCard>
        <div className="flex items-center gap-2 mb-3">
          <Laptop className="w-4 h-4 text-sky-600" />
          <h3 className="text-base font-bold text-clay-navy">Active Sessions ({sessions.length})</h3>
        </div>
        <div className="space-y-2">
          {sessions.map((s) => (
            <div key={s.id} className="clay-card-sm px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-clay-navy truncate">
                  IP: {s.ipAddress || 'Local'} • {s.userAgent?.slice(0, 70) || 'Browser'}
                </p>
                <p className="text-[11px] text-clay-muted">
                  Started: {formatDateTime(s.createdAt)} • Expires: {formatDateTime(s.expiresAt)}
                </p>
              </div>
              <ClayButton
                size="sm"
                variant="danger"
                onClick={() => revokeSessionMut.mutate(s.id)}
              >
                <Trash2 className="w-3.5 h-3.5" /> Revoke
              </ClayButton>
            </div>
          ))}
        </div>
      </ClayCard>
    </div>
  );
}

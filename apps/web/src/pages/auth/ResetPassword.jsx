import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { Lock, ArrowLeft } from 'lucide-react';
import { api } from '@/services/api';
import { getApiErrorMessage } from '@/utils/cn';
import { ClayCard, ClayInput, ClayButton } from '@/components/clay';

export function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [token, setToken] = useState(params.get('token') || '');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await api.post('/auth/reset-password', { token, newPassword });
      setDone(true);
      setTimeout(() => navigate('/login'), 1500);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <ClayCard className="w-full max-w-md space-y-4">
        <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-600 hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
        </Link>
        <h2 className="text-xl font-extrabold text-clay-navy">Set New Password</h2>
        {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}
        {done ? (
          <p className="text-sm font-semibold text-emerald-600">Password reset! Redirecting to login...</p>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <ClayInput
              label="Reset Token"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
            <ClayInput
              label="New Password (min 8 chars)"
              type="password"
              required
              minLength={8}
              icon={Lock}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <ClayButton type="submit" loading={loading} className="w-full">
              Reset Password
            </ClayButton>
          </form>
        )}
      </ClayCard>
    </div>
  );
}

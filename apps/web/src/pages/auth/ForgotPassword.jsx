import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft } from 'lucide-react';
import { api } from '@/services/api';
import { getApiErrorMessage } from '@/utils/cn';
import { ClayCard, ClayInput, ClayButton } from '@/components/clay';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/auth/forgot-password', { email });
      setStatus(res.data?.data);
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
        <div>
          <h2 className="text-xl font-extrabold text-clay-navy">Reset Password</h2>
          <p className="text-xs text-clay-muted mt-1">
            Enter your registered email to request a time-limited reset token.
          </p>
        </div>

        {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

        {status ? (
          <div className="clay-card-sm p-4 space-y-2 text-xs">
            <p className="font-bold text-teal-700 dark:text-teal-300">Reset request processed.</p>
            <p className="text-clay-muted">
              SMTP Status: <strong>{status.emailDelivery?.status}</strong>
            </p>
            {status.devResetTokenPreview && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800">
                <p className="font-semibold mb-1">SMTP unconfigured in dev — Reset Link:</p>
                <Link
                  to={`/reset-password?token=${status.devResetTokenPreview}`}
                  className="text-teal-700 dark:text-teal-300 underline break-all"
                >
                  Open Reset Form with Token
                </Link>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <ClayInput
              label="Registered Email"
              type="email"
              required
              icon={Mail}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@clinicos.dev"
            />
            <ClayButton type="submit" loading={loading} className="w-full">
              Send Reset Instructions
            </ClayButton>
          </form>
        )}
      </ClayCard>
    </div>
  );
}

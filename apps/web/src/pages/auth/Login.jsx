import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { HeartPulse, Lock, Mail, Moon, Sun, ShieldCheck } from 'lucide-react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { getApiErrorMessage } from '@/utils/cn';
import { ROLES } from '@clinicos/shared';
import { ClayCard, ClayButton, ClayInput, ClayIconButton } from '@/components/clay';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const DEV_ACCOUNTS = [
  { label: 'Super Admin', email: 'admin@clinicos.dev' },
  { label: 'Doctor', email: 'dr.ananya@clinicos.dev' },
  { label: 'Reception', email: 'reception@clinicos.dev' },
  { label: 'Lab Tech', email: 'lab@clinicos.dev' },
  { label: 'Pharmacist', email: 'pharmacy@clinicos.dev' },
  { label: 'Nurse', email: 'nurse@clinicos.dev' },
  { label: 'Billing', email: 'billing@clinicos.dev' },
  { label: 'Patient Portal', email: 'patient@clinicos.dev' },
];

export function Login() {
  const { login } = useAuthStore();
  const { theme, toggleTheme } = useUiStore();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState('');
  const [hospitalName, setHospitalName] = useState('ClinicOS Hospital Platform');

  useEffect(() => {
    api
      .get('/auth/setup-status')
      .then((res) => {
        if (res.data?.data?.needsSetup) {
          navigate('/setup', { replace: true });
        } else if (res.data?.data?.hospitalName) {
          setHospitalName(res.data.data.hospitalName);
        }
      })
      .catch(() => {});
  }, [navigate]);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values) => {
    setServerError('');
    try {
      const user = await login(values);
      const isPatientOnly = user.roles?.includes(ROLES.PATIENT) && user.roles?.length === 1;
      navigate(isPatientOnly ? '/portal' : '/dashboard');
    } catch (err) {
      setServerError(getApiErrorMessage(err, 'Unable to sign in'));
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left Brand Showcase Card */}
        <ClayCard className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-[#0f4c5c] via-[#0c6b70] to-[#08918a] text-white border-none">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center">
                <HeartPulse className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight">ClinicOS</h1>
                <p className="text-xs text-teal-100">Care. Manage. Heal.</p>
              </div>
            </div>

            <h2 className="text-3xl font-extrabold leading-tight mb-4">
              Connected Hospital Operations in Real Time
            </h2>
            <p className="text-sm text-teal-50/90 leading-relaxed">
              Unified OPD, IPD, Laboratory, Pharmacy, Inventory, Nursing MAR, Billing, Insurance, and Patient Care Portal backed by PostgreSQL & Socket.IO.
            </p>
          </div>

          <div className="clay-card-sm bg-white/10 border-white/20 text-white p-4 mt-8">
            <div className="flex items-center gap-2 text-xs font-bold mb-1">
              <ShieldCheck className="w-4 h-4 text-teal-200" />
              Role-Based Access & Audit Logging
            </div>
            <p className="text-xs text-teal-50/80">
              {hospitalName} • Tenant-Isolated Architecture
            </p>
          </div>
        </ClayCard>

        {/* Right Sign-In Form */}
        <ClayCard className="flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2.5 lg:hidden">
                <div className="w-10 h-10 rounded-2xl clay-pill-active flex items-center justify-center">
                  <HeartPulse className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="text-lg font-extrabold text-clay-navy">ClinicOS</div>
                  <div className="text-[11px] text-clay-muted">Care. Manage. Heal.</div>
                </div>
              </div>
              <div className="hidden lg:block">
                <h2 className="text-2xl font-extrabold text-clay-navy">Welcome Back</h2>
                <p className="text-xs text-clay-muted mt-0.5">Sign in to your hospital workspace</p>
              </div>
              <ClayIconButton title="Toggle theme" onClick={toggleTheme}>
                {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </ClayIconButton>
            </div>

            {serverError && (
              <div className="mb-4 p-3 rounded-2xl bg-rose-100/90 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-200">
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <ClayInput
                label="Email Address"
                type="email"
                icon={Mail}
                placeholder="admin@clinicos.dev"
                error={errors.email?.message}
                {...register('email')}
              />

              <ClayInput
                label="Password"
                type="password"
                icon={Lock}
                placeholder="Enter your password"
                error={errors.password?.message}
                {...register('password')}
              />

              <div className="flex items-center justify-between text-xs">
                <span className="text-clay-muted">Session protected by JWT & rotating cookies</span>
                <Link to="/forgot-password" className="font-semibold text-teal-600 hover:underline">
                  Forgot password?
                </Link>
              </div>

              <ClayButton type="submit" loading={isSubmitting} className="w-full">
                Sign In to ClinicOS
              </ClayButton>
            </form>
          </div>

          {import.meta.env.VITE_ENABLE_DEMO_LOGIN === 'true' && (
            <div className="mt-6 pt-4 border-t border-slate-200/60 dark:border-slate-700/60">
              <p className="text-[11px] font-bold uppercase tracking-wider text-clay-muted mb-2">
                Dev Seed Quick-Fill (Password: ClinicOS@2026!)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {DEV_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setValue('email', acc.email);
                      setValue('password', 'ClinicOS@2026!');
                    }}
                    className="clay-card-sm px-2.5 py-1 text-[11px] font-semibold text-clay-navy hover:text-teal-600 rounded-xl"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </ClayCard>
      </div>
    </div>
  );
}

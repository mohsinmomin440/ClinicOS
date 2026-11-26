import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HeartPulse, Building2, ShieldCheck, ArrowRight } from 'lucide-react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { getApiErrorMessage } from '@/utils/cn';
import { ClayCard, ClayButton, ClayInput } from '@/components/clay';

export function SetupHospital() {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    hospitalName: '',
    legalName: '',
    registrationNo: '',
    address: '',
    phone: '',
    email: '',
    uhidPrefix: 'CLN',
    gstNumber: '',
    adminFirstName: '',
    adminLastName: '',
    adminEmail: '',
    adminPassword: '',
    includeStandardDepartments: true,
  });

  useEffect(() => {
    api
      .get('/auth/setup-status')
      .then((res) => {
        if (!res.data?.data?.needsSetup) {
          navigate('/login', { replace: true });
        }
      })
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [navigate]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/auth/setup', form);
      const { accessToken, user } = res.data.data;
      setAuth({ accessToken, user });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Setup failed'));
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <ClayCard className="max-w-sm w-full text-center space-y-2">
          <div className="w-8 h-8 rounded-full border-4 border-teal-500 border-t-transparent animate-spin mx-auto" />
          <p className="text-sm font-bold text-clay-navy">Checking ClinicOS Environment...</p>
        </ClayCard>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <ClayCard className="lg:col-span-4 bg-gradient-to-br from-[#0f4c5c] via-[#0c6b70] to-[#08918a] text-white border-none flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <div className="w-11 h-11 rounded-2xl bg-white/15 flex items-center justify-center">
                <HeartPulse className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold">ClinicOS</h1>
                <p className="text-[11px] text-teal-100">Live Hospital Setup</p>
              </div>
            </div>
            <h2 className="text-2xl font-extrabold leading-tight mb-3">
              Initialize Your Live Hospital
            </h2>
            <p className="text-xs text-teal-50/90 leading-relaxed">
              This database has zero fake records. Enter your real clinic or hospital details and create your Super Admin account to launch operations.
            </p>
          </div>
          <div className="rounded-2xl bg-slate-950/25 border border-white/20 text-white p-3.5 mt-6 text-xs space-y-1 shadow-inner">
            <p className="font-bold flex items-center gap-1.5 text-white">
              <ShieldCheck className="w-4 h-4 text-teal-200 shrink-0" /> Clean Production Bootstrap
            </p>
            <p className="text-teal-50/90 leading-relaxed">
              Creates your tenant, 11 RBAC roles, permissions & initial administrator securely.
            </p>
          </div>
        </ClayCard>

        <ClayCard className="lg:col-span-8">
          <div className="flex items-center gap-2 mb-4">
            <Building2 className="w-5 h-5 text-teal-600" />
            <h2 className="text-lg font-extrabold text-clay-navy">Hospital & Administrator Details</h2>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-2xl bg-rose-100/90 dark:bg-rose-950/60 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <ClayInput
                label="Hospital / Clinic Name *"
                required
                placeholder="e.g. Lifeline Multispeciality Hospital"
                value={form.hospitalName}
                onChange={(e) => setForm({ ...form, hospitalName: e.target.value })}
              />
              <ClayInput
                label="Legal Entity Name"
                placeholder="e.g. Lifeline Healthcare Pvt Ltd"
                value={form.legalName}
                onChange={(e) => setForm({ ...form, legalName: e.target.value })}
              />
              <ClayInput
                label="Registration No"
                placeholder="Clinical Establishment Reg No"
                value={form.registrationNo}
                onChange={(e) => setForm({ ...form, registrationNo: e.target.value })}
              />
              <ClayInput
                label="Hospital Phone"
                placeholder="+91 ..."
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
              <ClayInput
                label="Official Hospital Email"
                type="email"
                placeholder="contact@yourhospital.com"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-2.5">
                <ClayInput
                  label="UHID Prefix *"
                  required
                  maxLength={8}
                  value={form.uhidPrefix}
                  onChange={(e) => setForm({ ...form, uhidPrefix: e.target.value })}
                />
                <ClayInput
                  label="GSTIN"
                  placeholder="Optional"
                  value={form.gstNumber}
                  onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
                />
              </div>
              <ClayInput
                label="Hospital Address"
                containerClassName="sm:col-span-2"
                placeholder="Street, City, State, Pincode"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </div>

            <div className="pt-3 border-t border-slate-200/60 dark:border-slate-700/60">
              <p className="text-xs font-bold uppercase tracking-wider text-clay-muted mb-3">
                Super Administrator Account
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <ClayInput
                  label="Admin First Name *"
                  required
                  value={form.adminFirstName}
                  onChange={(e) => setForm({ ...form, adminFirstName: e.target.value })}
                />
                <ClayInput
                  label="Admin Last Name *"
                  required
                  value={form.adminLastName}
                  onChange={(e) => setForm({ ...form, adminLastName: e.target.value })}
                />
                <ClayInput
                  label="Admin Login Email *"
                  type="email"
                  required
                  placeholder="admin@yourhospital.com"
                  value={form.adminEmail}
                  onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                />
                <ClayInput
                  label="Admin Password (min 8 chars) *"
                  type="password"
                  required
                  minLength={8}
                  value={form.adminPassword}
                  onChange={(e) => setForm({ ...form, adminPassword: e.target.value })}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-clay-navy cursor-pointer">
              <input
                type="checkbox"
                checked={form.includeStandardDepartments}
                onChange={(e) => setForm({ ...form, includeStandardDepartments: e.target.checked })}
                className="w-4 h-4 accent-teal-600"
              />
              Initialize core hospital departments (General Medicine, Pathology & Lab, Pharmacy, Administration)
            </label>

            <ClayButton type="submit" loading={submitting} className="w-full">
              Launch Clean Live Hospital <ArrowRight className="w-4 h-4" />
            </ClayButton>
          </form>
        </ClayCard>
      </div>
    </div>
  );
}

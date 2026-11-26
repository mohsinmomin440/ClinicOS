import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Users,
  CalendarCheck,
  BedDouble,
  IndianRupee,
  CalendarPlus,
  UserPlus,
  FilePlus2,
  Receipt,
  ArrowRight,
  Zap,
  Building2,
  Activity,
  HeartPulse,
  FlaskConical,
  Pill,
} from 'lucide-react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/useAuthStore';
import { formatINR, formatTime } from '@/utils/cn';
import { ROLES } from '@clinicos/shared';
import {
  ClayCard,
  ClayStatCard,
  ClayChartCard,
  ClayBadge,
  statusTone,
} from '@/components/clay';
import { SkeletonCard, ErrorState } from '@/components/ui/States';

function getGreeting() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

function HospitalIllustration() {
  return (
    <svg viewBox="0 0 220 110" className="w-full max-w-[200px] h-24 mx-auto my-2" aria-hidden="true">
      <rect x="42" y="24" width="136" height="74" rx="10" fill="#dbeafe" stroke="#93c5fd" strokeWidth="1.5" />
      <rect x="78" y="10" width="64" height="88" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
      <rect x="102" y="18" width="16" height="5" rx="2" fill="#0ea5a4" />
      <rect x="107.5" y="12.5" width="5" height="16" rx="2" fill="#0ea5a4" />
      {/* Windows */}
      {[36, 52, 68].map((y) => (
        <g key={y}>
          <rect x="88" y={y} width="10" height="9" rx="2" fill="#7dd3fc" />
          <rect x="105" y={y} width="10" height="9" rx="2" fill="#7dd3fc" />
          <rect x="122" y={y} width="10" height="9" rx="2" fill="#7dd3fc" />
          <rect x="52" y={y} width="10" height="9" rx="2" fill="#93c5fd" />
          <rect x="158" y={y} width="10" height="9" rx="2" fill="#93c5fd" />
        </g>
      ))}
      <rect x="102" y="83" width="16" height="15" rx="3" fill="#0f766e" />
      {/* Trees */}
      <circle cx="26" cy="82" r="12" fill="#4ade80" />
      <rect x="24" cy="90" y="90" width="4" height="8" fill="#78350f" />
      <circle cx="194" cy="82" r="12" fill="#4ade80" />
      <rect x="192" y="90" width="4" height="8" fill="#78350f" />
    </svg>
  );
}

export function Dashboard() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [range, setRange] = useState('1M');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['dashboard', 'overview', selectedDate, range],
    queryFn: async () => {
      const res = await api.get(`/dashboard/overview?date=${selectedDate}&range=${range}`);
      return res.data.data;
    },
  });

  const primaryRole = user?.roles?.[0];
  const roleEndpoint =
    primaryRole === ROLES.DOCTOR
      ? 'doctor'
      : primaryRole === ROLES.LAB_TECHNICIAN
        ? 'lab'
        : primaryRole === ROLES.PHARMACIST
          ? 'pharmacy'
          : primaryRole === ROLES.BILLING_STAFF
            ? 'billing'
            : primaryRole === ROLES.RECEPTIONIST
              ? 'reception'
              : null;

  const { data: roleStats } = useQuery({
    queryKey: ['dashboard', 'role', roleEndpoint, selectedDate],
    enabled: Boolean(roleEndpoint),
    queryFn: async () => {
      const res = await api.get(`/dashboard/role/${roleEndpoint}?date=${selectedDate}`);
      return res.data.data;
    },
  });

  const greetingName =
    user?.roles?.includes(ROLES.DOCTOR) || user?.roles?.includes(ROLES.SUPER_ADMIN)
      ? `Dr. ${user?.lastName || user?.firstName}`
      : user?.firstName || 'User';

  if (isLoading) {
    return (
      <div className="space-y-5">
        <SkeletonCard count={4} />
      </div>
    );
  }

  if (isError) {
    return <ErrorState message="Failed to load live dashboard analytics." onRetry={refetch} />;
  }

  const kpis = data?.kpis || {};
  const series = data?.analyticsSeries || [];
  const upcoming = data?.upcomingAppointments || [];
  const hospital = data?.hospitalOverview || {};

  const quickActions = [
    {
      label: 'Book Appointment',
      icon: CalendarPlus,
      tone: 'bg-sky-100 text-sky-600 dark:bg-sky-900/50 dark:text-sky-300',
      onClick: () => navigate('/appointments'),
    },
    {
      label: 'Add Patient',
      icon: UserPlus,
      tone: 'bg-teal-100 text-teal-600 dark:bg-teal-900/50 dark:text-teal-300',
      onClick: () => navigate('/patients'),
    },
    {
      label: 'Add Prescription',
      icon: FilePlus2,
      tone: 'bg-cyan-100 text-cyan-600 dark:bg-cyan-900/50 dark:text-cyan-300',
      onClick: () => navigate('/prescriptions'),
    },
    {
      label: 'Generate Invoice',
      icon: Receipt,
      tone: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-300',
      onClick: () => navigate('/billing'),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Greeting + Date Selector Row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-clay-navy tracking-tight">
            {getGreeting()}, {greetingName}! <span aria-hidden="true">👋</span>
          </h1>
          <p className="text-xs sm:text-sm text-clay-muted mt-0.5">
            Here&apos;s what&apos;s happening at your hospital today.
          </p>
        </div>

        <label className="clay-card-sm inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-semibold text-clay-navy self-start sm:self-auto cursor-pointer">
          <CalendarCheck className="w-4 h-4 text-teal-600 shrink-0" />
          <input
            type="date"
            aria-label="Dashboard date selector"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="bg-transparent focus:outline-none text-xs sm:text-sm font-semibold text-clay-navy"
          />
        </label>
      </div>

      {/* Row 1: 4 Primary KPI Stat Cards matching reference */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <ClayStatCard
          label="Total Patients"
          value={Number(kpis.totalPatients || 0).toLocaleString('en-IN')}
          deltaText={`${kpis.activeAdmissions || 0} active IPD`}
          tone="teal"
          icon={Users}
          sparkPoints={[4, 7, 6, 9, 8, Math.max(kpis.totalPatients || 10, 10)]}
          onClick={() => navigate('/patients')}
        />
        <ClayStatCard
          label="Today's Appointments"
          value={Number(kpis.todayAppointments || 0).toLocaleString('en-IN')}
          deltaText={`${upcoming.length} upcoming`}
          tone="sky"
          icon={CalendarCheck}
          sparkPoints={[3, 5, 4, 8, 7, Math.max(kpis.todayAppointments || 6, 6)]}
          onClick={() => navigate('/appointments')}
        />
        <ClayStatCard
          label="Available Beds"
          value={`${kpis.availableBeds ?? 0}`}
          subValue={`/ ${kpis.totalBeds ?? 0}`}
          deltaText={`${kpis.occupiedBeds ?? 0} occupied`}
          tone="lavender"
          icon={BedDouble}
          sparkPoints={[8, 10, 9, 11, 10, Math.max(kpis.availableBeds || 12, 12)]}
          onClick={() => navigate('/ipd')}
        />
        <ClayStatCard
          label="Total Revenue"
          value={formatINR(kpis.totalRevenue || 0)}
          deltaText={`${kpis.pendingInvoices || 0} pending bills`}
          tone="emerald"
          icon={IndianRupee}
          sparkPoints={[12, 18, 15, 22, 20, 28]}
          onClick={() => navigate('/billing')}
        />
      </div>

      {/* Role-Specific Live Operational Strip */}
      {roleStats && (
        <ClayCard padding="p-4" className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl clay-pill-active flex items-center justify-center">
              <Activity className="w-4 h-4 text-white" />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-clay-muted">
                {primaryRole?.replace(/_/g, ' ')} Live Queue
              </p>
              <p className="text-sm font-bold text-clay-navy">Real-time department snapshot</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {primaryRole === ROLES.DOCTOR && (
              <>
                <ClayBadge tone="sky">Waiting: {roleStats.waitingQueue?.length || 0}</ClayBadge>
                <ClayBadge tone="mint">Completed Today: {roleStats.completedToday || 0}</ClayBadge>
                <ClayBadge tone="amber">Pending Lab Review: {roleStats.pendingVerificationLabs || 0}</ClayBadge>
              </>
            )}
            {primaryRole === ROLES.LAB_TECHNICIAN && (
              <>
                <ClayBadge tone="sky">New Orders: {roleStats.newOrders || 0}</ClayBadge>
                <ClayBadge tone="amber">Samples Pending: {roleStats.pendingSamples || 0}</ClayBadge>
                <ClayBadge tone="lavender">Awaiting Verification: {roleStats.awaitingVerification || 0}</ClayBadge>
              </>
            )}
            {primaryRole === ROLES.PHARMACIST && (
              <>
                <ClayBadge tone="sky">Signed Rx Queue: {roleStats.pendingPrescriptions || 0}</ClayBadge>
                <ClayBadge tone="amber">Expiring Batches: {roleStats.expiringBatches || 0}</ClayBadge>
                <ClayBadge tone="red">Low Stock: {roleStats.lowStockCount || 0}</ClayBadge>
                <ClayBadge tone="mint">Today Sales: {formatINR(roleStats.todaySales || 0)}</ClayBadge>
              </>
            )}
            {primaryRole === ROLES.BILLING_STAFF && (
              <>
                <ClayBadge tone="mint">Today Collections: {formatINR(roleStats.todayCollections || 0)}</ClayBadge>
                <ClayBadge tone="amber">Outstanding: {formatINR(roleStats.outstandingTotal || 0)}</ClayBadge>
              </>
            )}
            {primaryRole === ROLES.RECEPTIONIST && (
              <>
                <ClayBadge tone="sky">Waiting Tokens: {roleStats.waitingTokens || 0}</ClayBadge>
                <ClayBadge tone="mint">Active Doctors: {roleStats.activeDoctors || 0}</ClayBadge>
              </>
            )}
          </div>
        </ClayCard>
      )}

      {/* Row 2: Patient Analytics Chart (Left) + Quick Actions 2x2 Grid (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <ClayChartCard
          title="Patient Analytics"
          icon={Activity}
          className="lg:col-span-8"
          rightControl={
            <div className="clay-inset inline-flex items-center gap-1 p-1 rounded-2xl">
              {['1W', '1M', '3M', '1Y'].map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setRange(tf)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold transition-all ${
                    range === tf
                      ? 'clay-pill-active text-white'
                      : 'text-clay-muted hover:text-clay-navy'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          }
        >
          <div className="h-[240px] sm:h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="clinicosTealArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5a4" stopOpacity={0.38} />
                    <stop offset="95%" stopColor="#0ea5a4" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="4 4" stroke="rgba(148,163,184,0.22)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '14px',
                    background: '#0f4c5c',
                    border: 'none',
                    color: '#fff',
                    fontSize: '12px',
                    fontWeight: 700,
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="totalEncounters"
                  name="Patient Encounters"
                  stroke="#0ea5a4"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#clinicosTealArea)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </ClayChartCard>

        <ClayCard className="lg:col-span-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500" />
              <h3 className="text-base sm:text-lg font-bold text-clay-navy">Quick Actions</h3>
            </div>
            <Link
              to="/opd"
              className="clay-card-sm w-8 h-8 rounded-full flex items-center justify-center text-clay-muted hover:text-teal-600"
              aria-label="Open OPD Workspace"
            >
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 flex-1">
            {quickActions.map((act) => (
              <button
                key={act.label}
                type="button"
                onClick={act.onClick}
                className="clay-card-sm p-3.5 flex flex-col items-center justify-center text-center gap-2.5 hover:-translate-y-0.5 active:scale-[0.98] transition-all min-h-[104px]"
              >
                <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shadow-sm ${act.tone}`}>
                  <act.icon className="w-5 h-5" />
                </span>
                <span className="text-xs font-bold text-clay-navy leading-snug">{act.label}</span>
              </button>
            ))}
          </div>
        </ClayCard>
      </div>

      {/* Row 3: Upcoming Appointments + Hospital Overview + Care Banner */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-5">
        {/* Upcoming Appointments */}
        <ClayCard className="xl:col-span-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <CalendarCheck className="w-4 h-4 text-sky-500" />
              <h3 className="text-base font-bold text-clay-navy">Upcoming Appointments</h3>
            </div>
            <Link
              to="/appointments"
              className="text-xs font-bold text-teal-600 hover:underline inline-flex items-center gap-1"
            >
              View All <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {upcoming.length === 0 ? (
            <p className="text-xs text-clay-muted py-6 text-center">
              No upcoming appointments scheduled for this date.
            </p>
          ) : (
            <div className="space-y-2.5">
              {upcoming.slice(0, 4).map((appt) => (
                <div
                  key={appt.id}
                  onClick={() => navigate('/appointments')}
                  className="clay-card-sm px-3.5 py-2.5 flex items-center justify-between gap-2.5 cursor-pointer hover:brightness-[1.02]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full clay-pill-active flex items-center justify-center text-xs font-bold text-white shrink-0">
                      {appt.patient.firstName[0]}
                      {appt.patient.lastName[0]}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-clay-navy truncate">
                        {appt.patient.firstName} {appt.patient.lastName}
                      </p>
                      <p className="text-[11px] text-clay-muted truncate">
                        Dr. {appt.doctor?.user?.firstName} {appt.doctor?.user?.lastName}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold text-clay-navy hidden sm:inline md:hidden lg:inline">
                      {formatTime(appt.scheduledStart)}
                    </span>
                    <ClayBadge tone={statusTone(appt.status)}>{appt.status}</ClayBadge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </ClayCard>

        {/* Hospital Overview */}
        <ClayCard className="xl:col-span-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-500" />
              <h3 className="text-base font-bold text-clay-navy">Hospital Overview</h3>
            </div>
            <Link
              to="/ipd"
              className="text-clay-muted hover:text-teal-600"
              aria-label="Go to Wards and Beds"
            >
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <HospitalIllustration />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/50 dark:border-slate-700/50">
            <span className="text-xs sm:text-sm font-bold text-clay-navy truncate">
              {hospital.name}
            </span>
            <ClayBadge tone={hospital.isOperational ? 'mint' : 'amber'}>
              {hospital.isOperational ? 'Operational' : 'Restricted'}
            </ClayBadge>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-2 text-[11px] text-clay-muted">
            <span className="inline-flex items-center gap-1">
              <FlaskConical className="w-3.5 h-3.5 text-sky-500" /> {kpis.pendingLabOrders || 0} active lab orders
            </span>
            <span className="inline-flex items-center gap-1">
              <Pill className="w-3.5 h-3.5 text-amber-500" /> {kpis.pharmacyAlerts || 0} pharmacy alerts
            </span>
          </div>
        </ClayCard>

        {/* Featured Healthcare Banner */}
        <div className="clay-hero-banner p-5 md:col-span-2 xl:col-span-3 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center mb-3">
              <HeartPulse className="w-5 h-5 text-teal-200" />
            </div>
            <h3 className="text-xl font-extrabold leading-tight text-white">
              Your Health
              <br />
              Our Priority
            </h3>
            <p className="text-xs text-teal-50/90 mt-2 leading-relaxed">
              Advanced Care. Personalized for You across OPD, IPD, Diagnostics & Pharmacy.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/reports')}
            className="mt-4 self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-teal-900 text-xs font-bold shadow-md hover:brightness-95 transition-all"
          >
            View Analytics <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

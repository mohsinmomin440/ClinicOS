import { useEffect, useState } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  Calendar,
  Users,
  Stethoscope,
  FileText,
  Pill,
  Receipt,
  UserCog,
  BarChart3,
  Settings,
  FlaskConical,
  BedDouble,
  Package,
  ShieldCheck,
  Bell,
  Moon,
  Sun,
  Menu,
  X,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  User,
  Activity,
  HeartPulse,
  ClipboardPlus,
} from 'lucide-react';
import { useAuthStore } from '@/store/useAuthStore';
import { useUiStore } from '@/store/useUiStore';
import { useSocket } from '@/contexts/SocketContext';
import { api } from '@/services/api';
import { PERMISSIONS, ROLES } from '@clinicos/shared';
import {
  ClaySidebarItem,
  ClayIconButton,
  ClaySearchBar,
  ClayDropdown,
  ClayModal,
  ClayBadge,
  ClayButton,
} from '@/components/clay';
import { ToastViewport } from '@/components/ui/States';

function ClinicLogo({ collapsed }) {
  return (
    <Link to="/dashboard" className="flex items-center gap-3 px-2 py-1 select-none min-w-0">
      <div className="w-10 h-10 rounded-2xl clay-pill-active flex items-center justify-center shrink-0">
        <HeartPulse className="w-5 h-5 text-white" />
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <div className="text-lg font-extrabold text-clay-navy leading-tight tracking-tight truncate">
            ClinicOS
          </div>
          <div className="text-[11px] font-medium text-clay-muted truncate">Care. Manage. Heal.</div>
        </div>
      )}
    </Link>
  );
}

export function AppShell() {
  const { user, logout, hasPermission, saveThemePreference } = useAuthStore();
  const {
    theme,
    sidebarCollapsed,
    toggleSidebar,
    mobileDrawerOpen,
    setMobileDrawerOpen,
    searchModalOpen,
    setSearchModalOpen,
    unreadCount,
  } = useUiStore();
  const { isConnected } = useSocket();
  const location = useLocation();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState({ patients: [], doctors: [], appointments: [] });
  const [searching, setSearching] = useState(false);
  const [systemModalOpen, setSystemModalOpen] = useState(false);
  const [systemHealth, setSystemHealth] = useState(null);

  const isPatientPortalOnly =
    user?.roles?.includes(ROLES.PATIENT) && user?.roles?.length === 1;

  // Ctrl + K Global Search shortcut
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setSearchModalOpen]);

  // Debounced search query when search modal open
  useEffect(() => {
    if (!searchModalOpen || isPatientPortalOnly) return undefined;
    if (searchQuery.trim().length < 2) {
      setSearchResults({ patients: [], doctors: [], appointments: [] });
      return undefined;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.get(`/dashboard/search?q=${encodeURIComponent(searchQuery.trim())}`);
        setSearchResults(res.data?.data || { patients: [], doctors: [], appointments: [] });
      } catch {
        // ignore
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery, searchModalOpen, isPatientPortalOnly]);

  const openSystemDiagnostics = async () => {
    setSystemModalOpen(true);
    try {
      const res = await api.get('/system/integrations');
      setSystemHealth(res.data?.data);
    } catch {
      setSystemHealth(null);
    }
  };

  const staffNavItems = [
    { to: '/dashboard', label: 'Dashboard', icon: Home, show: true },
    {
      to: '/appointments',
      label: 'Appointments',
      icon: Calendar,
      show: hasPermission(PERMISSIONS.APPOINTMENTS_READ),
    },
    {
      to: '/patients',
      label: 'Patients',
      icon: Users,
      show: hasPermission(PERMISSIONS.PATIENTS_READ),
    },
    {
      to: '/doctors',
      label: 'Doctors',
      icon: Stethoscope,
      show: hasPermission(PERMISSIONS.DOCTORS_READ),
    },
    {
      to: '/opd',
      label: 'Medical Records',
      icon: FileText,
      show: hasPermission(PERMISSIONS.OPD_VIEW) || hasPermission(PERMISSIONS.EMR_READ),
    },
    {
      to: '/prescriptions',
      label: 'Prescriptions',
      icon: ClipboardPlus,
      show: hasPermission(PERMISSIONS.PRESCRIPTIONS_READ),
    },
    {
      to: '/laboratory',
      label: 'Laboratory',
      icon: FlaskConical,
      show: hasPermission(PERMISSIONS.LAB_ORDER_READ) || hasPermission(PERMISSIONS.LAB_CATALOG_READ),
    },
    {
      to: '/pharmacy',
      label: 'Pharmacy',
      icon: Pill,
      show: hasPermission(PERMISSIONS.PHARMACY_CATALOG_READ),
    },
    {
      to: '/ipd',
      label: 'IPD & Nursing',
      icon: BedDouble,
      show: hasPermission(PERMISSIONS.IPD_READ) || hasPermission(PERMISSIONS.NURSING_READ),
    },
    {
      to: '/billing',
      label: 'Billing',
      icon: Receipt,
      show: hasPermission(PERMISSIONS.BILLING_READ) || hasPermission(PERMISSIONS.INSURANCE_READ),
    },
    {
      to: '/inventory',
      label: 'Inventory',
      icon: Package,
      show: hasPermission(PERMISSIONS.INVENTORY_READ),
    },
    {
      to: '/staff',
      label: 'Staff',
      icon: UserCog,
      show: hasPermission(PERMISSIONS.STAFF_READ),
    },
    {
      to: '/reports',
      label: 'Analytics',
      icon: BarChart3,
      show: hasPermission(PERMISSIONS.REPORTS_VIEW),
    },
    {
      to: '/settings',
      label: 'Settings',
      icon: Settings,
      show: true,
    },
  ].filter((item) => item.show);

  const portalNavItems = [
    { to: '/portal', label: 'My Health Home', icon: Home },
    { to: '/portal/appointments', label: 'My Appointments', icon: Calendar },
    { to: '/portal/prescriptions', label: 'My Prescriptions', icon: Pill },
    { to: '/portal/lab-reports', label: 'My Lab Reports', icon: FlaskConical },
    { to: '/portal/invoices', label: 'My Invoices', icon: Receipt },
    { to: '/notifications', label: 'Notifications', icon: Bell },
    { to: '/profile', label: 'My Profile', icon: User },
  ];

  const navItems = isPatientPortalOnly ? portalNavItems : staffNavItems;

  const segments = location.pathname.split('/').filter(Boolean);
  const roleLabel = user?.roles?.[0]?.replace(/_/g, ' ') || 'Staff';
  const initials = `${user?.firstName?.[0] || 'C'}${user?.lastName?.[0] || 'O'}`.toUpperCase();

  const renderSidebarContent = (collapsed, onNavClick) => (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200/50 dark:border-slate-700/50">
        <ClinicLogo collapsed={collapsed} />
        {!onNavClick && (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:inline-flex clay-card-sm w-7 h-7 rounded-full items-center justify-center text-clay-muted hover:text-clay-navy shrink-0"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto py-4 space-y-1.5 pr-1">
        {navItems.map((item) => (
          <ClaySidebarItem
            key={item.to}
            to={item.to}
            icon={item.icon}
            label={item.label}
            collapsed={collapsed}
            onClick={onNavClick}
          />
        ))}
      </nav>

      {!collapsed && (
        <div className="mt-3 p-3.5 rounded-2xl bg-gradient-to-br from-sky-100/90 to-teal-100/70 dark:from-slate-800 dark:to-teal-950/60 border border-white/70 dark:border-slate-700/60 shadow-clay-sm">
          <div className="flex items-center gap-2 mb-1.5">
            <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-300 shrink-0" />
            <span className="text-xs font-bold text-clay-navy">Better Care,</span>
          </div>
          <p className="text-[11px] text-clay-muted mb-3">
            A Healthier Tomorrow • {isConnected ? 'Live Sync On' : 'Sync Reconnecting'}
          </p>
          <ClayButton
            size="sm"
            variant="secondary"
            className="w-full text-xs"
            onClick={openSystemDiagnostics}
          >
            System Status
          </ClayButton>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row gap-4 p-2.5 sm:p-4 lg:p-5 max-w-[2560px] mx-auto">
      {/* Desktop / Tablet Sidebar */}
      <aside
        className={`hidden md:flex flex-col clay-card p-3.5 shrink-0 sticky top-4 h-[calc(100vh-2rem)] transition-all duration-200 ${
          sidebarCollapsed ? 'w-20' : 'md:w-20 lg:w-64'
        }`}
      >
        <div className="hidden lg:flex flex-col h-full">
          {renderSidebarContent(sidebarCollapsed, null)}
        </div>
        <div className="flex lg:hidden flex-col h-full">
          {renderSidebarContent(true, null)}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-sm"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full clay-card rounded-none rounded-r-[28px] p-4 flex flex-col overflow-y-auto">
            <div className="flex justify-end mb-1">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="clay-card-sm p-2 rounded-full text-clay-navy"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderSidebarContent(false, () => setMobileDrawerOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 gap-4">
        {/* Floating Top Navigation */}
        <header className="clay-card-sm px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden clay-card-sm w-10 h-10 rounded-full flex items-center justify-center text-clay-navy shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            {!isPatientPortalOnly ? (
              <ClaySearchBar
                readOnly
                value=""
                onClick={() => setSearchModalOpen(true)}
                placeholder="Search patients, doctors... (Ctrl + K)"
                className="hidden sm:flex"
              />
            ) : (
              <div className="text-sm font-bold text-clay-navy truncate">Patient Care Portal</div>
            )}

            {!isPatientPortalOnly && (
              <ClayIconButton
                title="Search"
                className="sm:hidden"
                onClick={() => setSearchModalOpen(true)}
              >
                <Activity className="w-4 h-4" />
              </ClayIconButton>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <ClayIconButton
              title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
              onClick={() => {
                const next = theme === 'dark' ? 'light' : 'dark';
                saveThemePreference(next);
              }}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600" />
              )}
            </ClayIconButton>

            <ClayIconButton
              title="Notifications"
              badgeCount={unreadCount}
              onClick={() => navigate('/notifications')}
            >
              <Bell className="w-4 h-4" />
            </ClayIconButton>

            <ClayDropdown
              trigger={
                <button
                  type="button"
                  className="clay-card-sm flex items-center gap-2.5 pl-1.5 pr-2.5 py-1 rounded-full hover:brightness-[1.02] transition-all"
                >
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full clay-pill-active flex items-center justify-center text-xs font-bold text-white shrink-0">
                    {initials}
                  </div>
                  <div className="hidden sm:block text-left leading-tight">
                    <div className="text-xs font-bold text-clay-navy truncate max-w-[140px]">
                      {user?.roles?.includes(ROLES.DOCTOR) || user?.roles?.includes(ROLES.SUPER_ADMIN)
                        ? `Dr. ${user?.firstName} ${user?.lastName}`
                        : `${user?.firstName} ${user?.lastName}`}
                    </div>
                    <div className="text-[11px] text-clay-muted capitalize truncate max-w-[140px]">
                      {roleLabel.toLowerCase()}
                    </div>
                  </div>
                  <ChevronDown className="w-3.5 h-3.5 text-clay-muted hidden sm:block" />
                </button>
              }
            >
              <div className="px-3 py-2 border-b border-slate-200/50 dark:border-slate-700/50 mb-1">
                <p className="text-xs font-bold text-clay-navy truncate">{user?.email}</p>
                <p className="text-[11px] text-clay-muted">{user?.tenantName}</p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-clay-navy hover:bg-teal-50/70 dark:hover:bg-slate-800"
              >
                <User className="w-4 h-4" /> My Profile
              </button>
              <button
                type="button"
                onClick={() => navigate('/notifications')}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-clay-navy hover:bg-teal-50/70 dark:hover:bg-slate-800"
              >
                <Bell className="w-4 h-4" /> Notifications
              </button>
              {!isPatientPortalOnly && (
                <button
                  type="button"
                  onClick={() => navigate('/settings')}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-clay-navy hover:bg-teal-50/70 dark:hover:bg-slate-800"
                >
                  <Settings className="w-4 h-4" /> Settings
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/login');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 mt-1"
              >
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            </ClayDropdown>
          </div>
        </header>

        {/* Breadcrumbs */}
        <nav
          aria-label="Breadcrumb"
          className="hidden sm:flex items-center gap-1.5 text-xs text-clay-muted px-2"
        >
          <Link to={isPatientPortalOnly ? '/portal' : '/dashboard'} className="hover:text-teal-600 font-semibold">
            ClinicOS
          </Link>
          {segments.map((seg, i) => (
            <span key={seg + i} className="flex items-center gap-1.5">
              <span>/</span>
              <span className="capitalize font-medium text-clay-navy/80">
                {seg.replace(/-/g, ' ')}
              </span>
            </span>
          ))}
        </nav>

        {/* Main Page View */}
        <main className="flex-1 min-w-0 pb-6">
          <Outlet />
        </main>
      </div>

      {/* Ctrl + K Global Search Modal */}
      <ClayModal
        open={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        title="Global Hospital Search"
        subtitle="Find patients by UHID/name/phone, doctors, or appointments"
        maxWidth="max-w-xl"
      >
        <input
          autoFocus
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Type at least 2 characters (e.g. Sarah, CLN-2026, Cardiologist)..."
          className="clay-inset w-full px-4 py-3 rounded-2xl text-sm text-clay-navy focus:outline-none focus:ring-2 focus:ring-teal-500/40"
        />
        {searching && <p className="text-xs text-clay-muted">Searching database...</p>}

        {searchResults.patients?.length > 0 && (
          <div>
            <h4 className="text-xs font-bold uppercase text-clay-muted mb-2">Patients</h4>
            <div className="space-y-1.5">
              {searchResults.patients.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSearchModalOpen(false);
                    navigate(`/patients/${p.id}`);
                  }}
                  className="clay-card-sm w-full px-3.5 py-2.5 text-left flex items-center justify-between hover:brightness-[1.02]"
                >
                  <span className="text-sm font-bold text-clay-navy">
                    {p.firstName} {p.lastName}
                  </span>
                  <ClayBadge tone="teal">{p.uhid}</ClayBadge>
                </button>
              ))}
            </div>
          </div>
        )}

        {searchResults.doctors?.length > 0 && (
          <div>
            <h4 className="text-xs font-bold uppercase text-clay-muted mb-2">Doctors</h4>
            <div className="space-y-1.5">
              {searchResults.doctors.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSearchModalOpen(false);
                    navigate(`/doctors/${d.id}`);
                  }}
                  className="clay-card-sm w-full px-3.5 py-2.5 text-left flex items-center justify-between"
                >
                  <span className="text-sm font-bold text-clay-navy">
                    Dr. {d.user.firstName} {d.user.lastName}
                  </span>
                  <span className="text-xs text-clay-muted">{d.specialization}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {searchResults.appointments?.length > 0 && (
          <div>
            <h4 className="text-xs font-bold uppercase text-clay-muted mb-2">Appointments</h4>
            <div className="space-y-1.5">
              {searchResults.appointments.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    setSearchModalOpen(false);
                    navigate(`/appointments`);
                  }}
                  className="clay-card-sm w-full px-3.5 py-2.5 text-left flex items-center justify-between"
                >
                  <span className="text-sm font-semibold text-clay-navy">
                    {a.appointmentNo} — {a.patient.firstName} {a.patient.lastName}
                  </span>
                  <ClayBadge tone="sky">{a.status}</ClayBadge>
                </button>
              ))}
            </div>
          </div>
        )}
      </ClayModal>

      {/* System & Integration Diagnostics Modal */}
      <ClayModal
        open={systemModalOpen}
        onClose={() => setSystemModalOpen(false)}
        title="ClinicOS Infrastructure & Integration Status"
        subtitle="Live connectivity diagnostics reported directly from backend services"
        maxWidth="max-w-lg"
      >
        {!systemHealth ? (
          <p className="text-sm text-clay-muted">Loading live diagnostics...</p>
        ) : (
          <div className="space-y-2.5">
            {Object.entries(systemHealth.integrations || {}).map(([name, info]) => (
              <div
                key={name}
                className="clay-card-sm px-4 py-3 flex items-center justify-between gap-2"
              >
                <span className="text-sm font-bold text-clay-navy capitalize">{name}</span>
                <ClayBadge
                  tone={
                    ['CONNECTED', 'ACTIVE', 'CONFIGURED', 'LOCAL_FALLBACK'].includes(info.status)
                      ? 'mint'
                      : 'amber'
                  }
                >
                  {info.status}
                </ClayBadge>
              </div>
            ))}
          </div>
        )}
      </ClayModal>

      <ToastViewport />
    </div>
  );
}

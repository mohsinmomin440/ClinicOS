import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/store/useAuthStore';
import { SocketProvider } from '@/contexts/SocketContext';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { PERMISSIONS } from '@clinicos/shared';

import { Login } from '@/pages/auth/Login';
import { SetupHospital } from '@/pages/auth/SetupHospital';
import { ForgotPassword } from '@/pages/auth/ForgotPassword';
import { ResetPassword } from '@/pages/auth/ResetPassword';
import { Dashboard } from '@/pages/dashboard/Dashboard';
import { Notifications } from '@/pages/dashboard/Notifications';
import { Profile } from '@/pages/dashboard/Profile';
import { Patients } from '@/pages/patients/Patients';
import { PatientDetails } from '@/pages/patients/PatientDetails';
import { Doctors } from '@/pages/doctors/Doctors';
import { DoctorDetails } from '@/pages/doctors/DoctorDetails';
import { Appointments } from '@/pages/appointments/Appointments';
import { OpdWorkspace } from '@/pages/opd/OpdWorkspace';
import { Prescriptions } from '@/pages/prescriptions/Prescriptions';
import { Laboratory } from '@/pages/laboratory/Laboratory';
import { Pharmacy } from '@/pages/pharmacy/Pharmacy';
import { IpdAndNursing } from '@/pages/ipd/IpdAndNursing';
import { BillingAndInsurance } from '@/pages/billing/BillingAndInsurance';
import { Inventory } from '@/pages/inventory/Inventory';
import { StaffHR } from '@/pages/staff/StaffHR';
import { Reports } from '@/pages/reports/Reports';
import { SettingsAdmin } from '@/pages/settings/SettingsAdmin';
import { PatientPortal } from '@/pages/portal/PatientPortal';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AppRoutes() {
  const { bootstrap } = useAuthStore();

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  return (
    <Routes>
      <Route path="/setup" element={<SetupHospital />} />
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />

      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/notifications" element={<Notifications />} />
        <Route path="/profile" element={<Profile />} />

        <Route
          path="/patients"
          element={
            <ProtectedRoute permission={PERMISSIONS.PATIENTS_READ}>
              <Patients />
            </ProtectedRoute>
          }
        />
        <Route
          path="/patients/:id"
          element={
            <ProtectedRoute permission={PERMISSIONS.PATIENTS_READ}>
              <PatientDetails />
            </ProtectedRoute>
          }
        />

        <Route
          path="/doctors"
          element={
            <ProtectedRoute permission={PERMISSIONS.DOCTORS_READ}>
              <Doctors />
            </ProtectedRoute>
          }
        />
        <Route
          path="/doctors/:id"
          element={
            <ProtectedRoute permission={PERMISSIONS.DOCTORS_READ}>
              <DoctorDetails />
            </ProtectedRoute>
          }
        />

        <Route
          path="/appointments"
          element={
            <ProtectedRoute permission={PERMISSIONS.APPOINTMENTS_READ}>
              <Appointments />
            </ProtectedRoute>
          }
        />
        <Route
          path="/opd"
          element={
            <ProtectedRoute permission={PERMISSIONS.OPD_VIEW}>
              <OpdWorkspace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/prescriptions"
          element={
            <ProtectedRoute permission={PERMISSIONS.PRESCRIPTIONS_READ}>
              <Prescriptions />
            </ProtectedRoute>
          }
        />
        <Route
          path="/laboratory"
          element={
            <ProtectedRoute permission={PERMISSIONS.LAB_CATALOG_READ}>
              <Laboratory />
            </ProtectedRoute>
          }
        />
        <Route
          path="/pharmacy"
          element={
            <ProtectedRoute permission={PERMISSIONS.PHARMACY_CATALOG_READ}>
              <Pharmacy />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ipd"
          element={
            <ProtectedRoute permission={PERMISSIONS.IPD_READ}>
              <IpdAndNursing />
            </ProtectedRoute>
          }
        />
        <Route
          path="/billing"
          element={
            <ProtectedRoute permission={PERMISSIONS.BILLING_READ}>
              <BillingAndInsurance />
            </ProtectedRoute>
          }
        />
        <Route
          path="/inventory"
          element={
            <ProtectedRoute permission={PERMISSIONS.INVENTORY_READ}>
              <Inventory />
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff"
          element={
            <ProtectedRoute permission={PERMISSIONS.STAFF_READ}>
              <StaffHR />
            </ProtectedRoute>
          }
        />
        <Route
          path="/reports"
          element={
            <ProtectedRoute permission={PERMISSIONS.REPORTS_VIEW}>
              <Reports />
            </ProtectedRoute>
          }
        />
        <Route path="/settings" element={<SettingsAdmin />} />

        {/* Patient Portal Routes */}
        <Route path="/portal" element={<PatientPortal section="summary" />} />
        <Route path="/portal/appointments" element={<PatientPortal section="appointments" />} />
        <Route path="/portal/prescriptions" element={<PatientPortal section="prescriptions" />} />
        <Route path="/portal/lab-reports" element={<PatientPortal section="labs" />} />
        <Route path="/portal/invoices" element={<PatientPortal section="invoices" />} />
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SocketProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </SocketProvider>
    </QueryClientProvider>
  );
}

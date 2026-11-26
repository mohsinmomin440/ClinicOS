import { Navigate } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';
import { ClayCard } from '@/components/clay';
import { ROLES } from '@clinicos/shared';

export function ProtectedRoute({ children, permission }) {
  const { isAuthenticated, isBootstrapping, hasPermission, user } = useAuthStore();

  if (isBootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <ClayCard className="text-center space-y-2 max-w-xs w-full">
          <div className="w-8 h-8 rounded-full border-4 border-teal-500 border-t-transparent animate-spin mx-auto" />
          <p className="text-sm font-bold text-clay-navy">Loading ClinicOS Session...</p>
        </ClayCard>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const isPatientOnly = user?.roles?.includes(ROLES.PATIENT) && user?.roles?.length === 1;
  if (permission && !hasPermission(permission)) {
    return <Navigate to={isPatientOnly ? '/portal' : '/dashboard'} replace />;
  }

  return children;
}

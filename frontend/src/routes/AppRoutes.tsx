import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Loading } from '../components/ui';
import { useAuth } from '../features/auth/AuthContext';
import { AppLayout } from '../layouts/AppLayout';
import { LoginPage } from '../pages/LoginPage';
import type { Role } from '../types/api';

const DashboardPage = lazy(() => import('../pages/DashboardPage'));
const EventsPage = lazy(() => import('../pages/EventsPage'));
const EventFormPage = lazy(() => import('../pages/EventFormPage'));
const EventDetailsPage = lazy(() => import('../pages/EventDetailsPage'));
const GeofencePage = lazy(() => import('../pages/GeofencePage'));
const LiveQrPage = lazy(() => import('../pages/LiveQrPage'));
const AttendancePage = lazy(() => import('../pages/AttendancePage'));
const AttendanceDetailsPage = lazy(() => import('../pages/AttendanceDetailsPage'));
const ReportsPage = lazy(() => import('../pages/ReportsPage'));
const UsersPage = lazy(() => import('../pages/UsersPage'));
const AuditLogsPage = lazy(() => import('../pages/AuditLogsPage'));
const SettingsPage = lazy(() => import('../pages/SettingsPage'));
const AccountPage = lazy(() => import('../pages/AccountPage'));

function RequireAuth({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, initializing } = useAuth();
  const location = useLocation();
  if (initializing) return <Loading label="Restoring your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Forbidden />;
  return <>{children}</>;
}

function Forbidden() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-semibold">You don’t have access to this page</h1>
      <p className="mt-2 text-muted">This area is limited to administrators.</p>
    </div>
  );
}

function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted">Check the address, or use the navigation to continue.</p>
    </div>
  );
}

const ADMIN: Role[] = ['ADMIN'];

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth roles={['ADMIN', 'ORGANIZER']}>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Lazy><DashboardPage /></Lazy>} />
        <Route path="/events" element={<Lazy><EventsPage /></Lazy>} />
        <Route path="/events/new" element={<Lazy><EventFormPage /></Lazy>} />
        <Route path="/events/:id" element={<Lazy><EventDetailsPage /></Lazy>} />
        <Route path="/events/:id/edit" element={<Lazy><EventFormPage /></Lazy>} />
        <Route path="/events/:id/geofence" element={<Lazy><GeofencePage /></Lazy>} />
        <Route path="/events/:id/live-qr" element={<Lazy><LiveQrPage /></Lazy>} />
        <Route path="/attendance" element={<Lazy><AttendancePage /></Lazy>} />
        <Route path="/attendance/:id" element={<Lazy><AttendanceDetailsPage /></Lazy>} />
        <Route path="/reports" element={<Lazy><ReportsPage /></Lazy>} />
        <Route path="/users" element={<RequireAuth roles={ADMIN}><Lazy><UsersPage /></Lazy></RequireAuth>} />
        <Route path="/audit-logs" element={<RequireAuth roles={ADMIN}><Lazy><AuditLogsPage /></Lazy></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth roles={ADMIN}><Lazy><SettingsPage /></Lazy></RequireAuth>} />
        <Route path="/account" element={<Lazy><AccountPage /></Lazy>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}

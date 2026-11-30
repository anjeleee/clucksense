import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { useAppInstall } from './hooks/useAppInstall.js';
import { t } from './i18n/index.js';

const LandingPage = lazy(() => import('./pages/LandingPage.jsx'));
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'));
const TermsPage = lazy(() => import('./pages/TermsPage.jsx'));
const ChangePasswordPage = lazy(() => import('./pages/ChangePasswordPage.jsx'));
const ProtectedDashboardLayout = lazy(() =>
  import('./components/ProtectedDashboardLayout.jsx')
);
const LiveMonitoringPage = lazy(() => import('./pages/LiveMonitoringPage.jsx'));
const AlertsPage = lazy(() => import('./pages/AlertsPage.jsx'));
const MonitoringHistoryPage = lazy(() => import('./pages/MonitoringHistoryPage.jsx'));
const MyDutyPage = lazy(() => import('./pages/MyDutyPage.jsx'));
const UsersPage = lazy(() => import('./pages/UsersPage.jsx'));
const ManagerPage = lazy(() => import('./pages/ManagerPage.jsx'));
const SuperAdminPage = lazy(() => import('./pages/SuperAdminPage.jsx'));

function PageFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-paper text-base font-medium text-muted">
      {t('app.loadingSession')}
    </div>
  );
}

function RequireAuthLayout() {
  const { user, loading } = useAuth();

  if (loading) {
    return <PageFallback />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  return <ProtectedDashboardLayout />;
}

function AppRoutes() {
  const { user, loading, isSuperAdmin } = useAuth();
  const { isStandalone } = useAppInstall();
  const isManager = user?.role === 'manager';

  const rootElement = isStandalone ? (
    loading ? (
      <PageFallback />
    ) : (
      <Navigate
        to={user ? (user.mustChangePassword ? '/change-password' : '/dashboard') : '/login'}
        replace
      />
    )
  ) : (
    <LandingPage />
  );

  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Public Routes (never load Socket.IO or Recharts) */}
        <Route path="/" element={rootElement} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />

        {/* Authenticated Farm Workspace */}
        <Route element={<RequireAuthLayout />}>
          <Route path="/dashboard" element={<LiveMonitoringPage />} />
          <Route path="/live" element={<Navigate to="/dashboard" replace />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/history" element={<MonitoringHistoryPage />} />
          <Route path="/duty" element={<MyDutyPage />} />
          <Route
            path="/users"
            element={isSuperAdmin || isManager ? <UsersPage /> : <Navigate to="/dashboard" replace />}
          />
          <Route
            path="/manager"
            element={isManager ? <ManagerPage /> : <Navigate to="/dashboard" replace />}
          />
          <Route
            path="/super-admin"
            element={isSuperAdmin ? <SuperAdminPage /> : <Navigate to="/dashboard" replace />}
          />
        </Route>

        <Route
          path="*"
          element={<Navigate to={user ? '/dashboard' : '/'} replace />}
        />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  );
}

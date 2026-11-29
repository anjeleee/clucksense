import React from 'react';
import { Outlet } from 'react-router-dom';
import { SocketProvider } from '../context/SocketContext.jsx';
import { PreferencesProvider } from '../context/PreferencesContext.jsx';
import { AppShell } from './AppShell.jsx';

export default function ProtectedDashboardLayout() {
  return (
    <PreferencesProvider>
      <SocketProvider>
        <AppShell>
          <Outlet />
        </AppShell>
      </SocketProvider>
    </PreferencesProvider>
  );
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { formatManilaDateTime } from '../src/utils/manilaTime.js';
import { buildHistorySummaryLine, buildAlertsCsv } from '../src/utils/historySummary.js';
import { resolveMjpegStreamUrl, setStoredToken } from '../src/lib/api.js';
import { t, setLocale } from '../src/i18n/index.js';
import { BEHAVIOR_INFO, BEHAVIOR_TYPES, POSSIBLE_ANOMALY_TEXT } from '../src/constants/domain.js';
import { AuthProvider } from '../src/context/AuthContext.jsx';
import { PreferencesProvider } from '../src/context/PreferencesContext.jsx';
import { AppShell } from '../src/components/AppShell.jsx';
import { ConnectionBanner } from '../src/components/ConnectionBanner.jsx';
import { __resetInstallPromptForTests } from '../src/hooks/useAppInstall.js';
import { LiveClock } from '../src/components/LiveClock.jsx';
import { PreferencesModal } from '../src/components/PreferencesModal.jsx';
import { LandingPage } from '../src/pages/LandingPage.jsx';
import { LoginPage } from '../src/pages/LoginPage.jsx';
import { TermsPage } from '../src/pages/TermsPage.jsx';
import { LiveMonitoringPage } from '../src/pages/LiveMonitoringPage.jsx';
import AlertsPageDefault, { AlertsPage } from '../src/pages/AlertsPage.jsx';
import { MonitoringHistoryPage } from '../src/pages/MonitoringHistoryPage.jsx';
import { MyDutyPage } from '../src/pages/MyDutyPage.jsx';
import { UsersPage } from '../src/pages/UsersPage.jsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');

function listFilesRecursive(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

beforeAll(() => {
  globalThis.ResizeObserver = class ResizeObserver {
    constructor(callback) {
      this.callback = callback;
    }
    observe(target) {
      this.callback?.([{ target, contentRect: { width: 640, height: 256 } }]);
    }
    unobserve() {}
    disconnect() {}
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  setStoredToken(null);
  window.localStorage.clear();
  setLocale('en');
  __resetInstallPromptForTests();
  delete document.documentElement.dataset.displayMode;
});

describe('CluckSense unified DATUM + macOS SaaS UI redesign, tokens, Users pages, and PWA dashboard', () => {
  it('enforces single-file color tokens, zero em dashes, scoped glass navbar blur, zero forbidden SDKs, and generated brand icons', () => {
    const srcDir = path.join(frontendRoot, 'src');
    const tokensFile = path.normalize(path.join(srcDir, 'theme', 'tokens.js'));
    const indexCssFile = path.normalize(path.join(srcDir, 'index.css'));
    const allSrcFiles = listFilesRecursive(srcDir).filter((f) => /\.(js|jsx|ts|tsx|css)$/.test(f));

    for (const file of allSrcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content, `Unexpected em dash in ${file}`).not.toContain('\u2014');
      expect(content, `Forbidden Supabase SDK reference in ${file}`).not.toMatch(/@supabase\/supabase-js/i);

      if (path.normalize(file) !== indexCssFile) {
        expect(content, `Unexpected inline backdrop-filter outside .cs-glass-nav in ${file}`).not.toMatch(
          /backdrop-filter|backdrop-blur/i
        );
      }

      if (path.normalize(file) !== tokensFile) {
        const withoutComments = content
          .replace(/\/\*[\s\S]*?\*\//g, '')
          .replace(/\/\/.*$/gm, '');
        expect(
          withoutComments,
          `Hard-coded hex color found outside tokens.js in ${file}`
        ).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
        expect(
          withoutComments,
          `Hard-coded rgb/rgba color found outside tokens.js in ${file}`
        ).not.toMatch(/\brgba?\s*\(/);
      }
    }

    const indexCss = fs.readFileSync(indexCssFile, 'utf8');
    expect(indexCss).toContain('.cs-glass-nav');
    expect(indexCss).toContain('backdrop-filter: blur(');

    const indexHtml = fs.readFileSync(path.join(frontendRoot, 'index.html'), 'utf8');
    expect(indexHtml).not.toContain('\u2014');
    expect(indexHtml).toContain('lang="en"');
    expect(indexHtml).toContain('name="theme-color"');

    for (const iconName of [
      'favicon-32x32.png',
      'apple-touch-icon.png',
      'pwa-192x192.png',
      'pwa-512x512.png',
      'pwa-maskable-512x512.png'
    ]) {
      const stat = fs.statSync(path.join(frontendRoot, 'public', iconName));
      expect(stat.size).toBeGreaterThan(200);
    }
  });

  it('formats timestamptz strings in Asia/Manila time and allows only backend signed-ticket stream paths', () => {
    const manila = formatManilaDateTime('2026-11-28T07:15:30.000Z');
    expect(manila).toContain('3:15:30');
    expect(manila).toContain('PHT');
    expect(formatManilaDateTime(null)).toBe('N/A');

    expect(
      resolveMjpegStreamUrl('cam-1', 'rtsp://user:pw@192.168.1.10:554/stream')
    ).toBeNull();
    expect(
      resolveMjpegStreamUrl('cam-1', 'http://localhost:8001/streams/cam-1.mjpeg')
    ).toBeNull();
    expect(
      resolveMjpegStreamUrl('cam-1', '/api/cameras/cam-1/stream')
    ).toBeNull();
    expect(
      resolveMjpegStreamUrl('cam-1', '/api/cameras/other-cam/stream?ticket=abc')
    ).toBeNull();
    expect(
      resolveMjpegStreamUrl('cam-1', '/api/cameras/cam-1/stream?ticket=abc')
    ).toBe('/api/cameras/cam-1/stream?ticket=abc');
  });

  it('renders public Landing page with ARIA preview tabs, 4-step storyboard, behavior specs, focus-trapped mobile menu, and signed-in CTA', async () => {
    // Signed-out refresh returns 401
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ error: 'Not signed in' })
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <LandingPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('BEHAVIOR MONITORING FOR BROILER PENS')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /See the signs\.\s*Understand your flock\./i })
    ).toBeInTheDocument();
    expect(screen.getByText('behaviors flagged')).toBeInTheDocument();
    expect(screen.getByText('count per camera view')).toBeInTheDocument();
    expect(screen.getByText('access for staff')).toBeInTheDocument();
    expect(screen.getByText('Illustration with sample data, not real results.')).toBeInTheDocument();
    expect(screen.getByText('Sample alert')).toBeInTheDocument();
    expect(screen.getByText('Stream: Live')).toBeInTheDocument();
    expect(screen.getByText('Active alerts 1')).toBeInTheDocument();
    expect(screen.getAllByText('Possible isolation').length).toBeGreaterThanOrEqual(1);

    // Interactive bird marker selection on hero pen mockup
    fireEvent.click(screen.getByRole('button', { name: 'Normal #04' }));
    expect(screen.getByText('Normal flock activity')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Flagged #14' }));

    // Preview ARIA tabs keyboard navigation (ArrowRight, End, Home)
    const tabLive = screen.getByRole('tab', { name: '01 Live' });
    const tabAlerts = screen.getByRole('tab', { name: '02 Alerts' });
    const tabSms = screen.getByRole('tab', { name: '03 SMS' });
    expect(tabLive).toHaveAttribute('aria-selected', 'true');
    expect(tabLive).toHaveAttribute('tabindex', '0');
    expect(tabAlerts).toHaveAttribute('tabindex', '-1');

    fireEvent.keyDown(tabLive, { key: 'ArrowRight' });
    expect(tabAlerts).toHaveAttribute('aria-selected', 'true');
    expect(tabAlerts).toHaveAttribute('tabindex', '0');

    fireEvent.keyDown(tabAlerts, { key: 'End' });
    expect(tabSms).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getAllByText('CluckSense alert: Isolation on Camera 2 at 3:42 PM.').length
    ).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText('Optional, and only for staff on duty. The dashboard shows full details.')
    ).toBeInTheDocument();

    fireEvent.keyDown(tabSms, { key: 'Home' });
    expect(tabLive).toHaveAttribute('aria-selected', 'true');

    // Interactive connected 4-step workflow timeline (Monitor -> Detect -> Flag -> Review -> Back to step 1)
    expect(screen.getByText(/STEP 1 OF 4/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next step: 02 Detect/i }));
    expect(screen.getByRole('tab', { name: /02 Detect/i })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: /04 Review/i }));
    fireEvent.click(screen.getByRole('button', { name: /Back to step 1/i }));
    expect(screen.getByRole('tab', { name: /01 Monitor/i })).toHaveAttribute('aria-selected', 'true');

    // Interactive What it flags selector + unclassified note
    expect(screen.getAllByText('BEHAVIOR 01 // ISOLATION').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('BEHAVIOR 02 // PROLONGED INACTIVITY')).toBeInTheDocument();
    expect(screen.getByText('BEHAVIOR 03 // ERRATIC MOVEMENT')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Prolonged Inactivity/i }));
    expect(screen.getByText('STATIONARY ZONE · STILL TOO LONG')).toBeInTheDocument();
    expect(
      screen.getByText('Unclassified alerts are marked for a closer look.')
    ).toBeInTheDocument();

    // Interactive Built for farm teams rows (Dashboard layout, Phone mockup, Standalone alert)
    fireEvent.click(screen.getByRole('tab', { name: /View-only access for staff/i }));
    expect(screen.getByText('Staff Account Access')).toBeInTheDocument();
    expect(screen.getByText('Settings locked')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Works on a phone, installable to the home screen/i }));
    expect(screen.getByText('Daily Shift Status')).toBeInTheDocument();
    expect(screen.getByText('Home App')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Warning indicators, never a diagnosis/i }));
    expect(screen.getByText('Inspection Guidance')).toBeInTheDocument();

    // Closing CTA band and thesis credit removed; disclaimer & modal policy triggers intact
    expect(screen.queryByText('Sign in to monitor your farm cameras.')).not.toBeInTheDocument();
    expect(screen.queryByText(/thesis project of NU Lipa/i)).not.toBeInTheDocument();
    expect(
      screen.getByText('Warning indicators for closer physical inspection, not a diagnosis.')
    ).toBeInTheDocument();

    const banner = screen.getByRole('banner');
    expect(within(banner).queryByText('Asia/Manila')).not.toBeInTheDocument();
    expect(within(banner).queryByText(/Broiler Behavior Platform/i)).not.toBeInTheDocument();
    expect(within(banner).getByLabelText('CluckSense')).toBeInTheDocument();

    // Clicking Sign in in the header opens the native Sign-In modal directly over Landing
    fireEvent.click(within(banner).getByRole('button', { name: 'Sign in' }));
    expect(screen.getByLabelText(/^Username$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password$/i)).toBeInTheDocument();

    // Switching from Sign-In modal to Privacy Policy modal and back to Sign in
    const loginDialog = screen.getByLabelText(/^Username$/i).closest('dialog');
    fireEvent.click(within(loginDialog).getByRole('button', { name: 'Privacy Policy' }));
    expect(screen.getByText('Encryption & Secret Protection')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back to Sign in/i }));
    expect(screen.getByLabelText(/^Username$/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close sign in dialog' }));

    // Clicking Notice at Collection in the footer opens LegalModal on Notice at Collection tab
    fireEvent.click(screen.getByRole('button', { name: 'Notice at Collection' }));
    expect(screen.getByText('Account & Role Information')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close legal policy dialog' }));

    // Mobile menu tap-to-open & Esc to close
    const menuBtn = screen.getByRole('button', { name: /Menu/i });
    fireEvent.click(menuBtn);
    expect(menuBtn).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: 'Mobile menu' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false');

    unmount();

    // Signed-in visitor sees "Open dashboard" in header
    setStoredToken('signed-in-token');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('/api/auth/me')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            user: {
              id: 'u-1',
              username: 'staff01',
              role: 'staff',
              farmId: 'f-1',
              farmName: 'Laguna Farm',
              mustChangePassword: false
            }
          })
        };
      }
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({})
      };
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <AuthProvider>
          <LandingPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        within(screen.getByRole('banner')).getByRole('link', { name: 'Open dashboard' })
      ).toHaveAttribute('href', '/dashboard');
    });
  });

  it('renders redesigned Login page with Stay signed in defaults, lockout/auth aria-live errors, exact note, and redirects', async () => {
    render(<ConnectionBanner requireSocket={false} />);
    act(() => {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: false
      });
      window.dispatchEvent(new Event('offline'));
    });
    expect(screen.getByRole('status')).toHaveTextContent(/offline/i);
    act(() => {
      Object.defineProperty(window.navigator, 'onLine', {
        configurable: true,
        value: true
      });
      window.dispatchEvent(new Event('online'));
    });

    let loginStatus = 401;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('/api/auth/refresh')) {
        return {
          ok: false,
          status: 401,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ error: 'No refresh cookie' })
        };
      }
      if (loginStatus === 0) {
        throw new TypeError('Failed to fetch');
      }
      return {
        ok: false,
        status: loginStatus,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ error: 'Auth error' })
      };
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Use the username and password from your farm manager or the research team.'
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Forgot your password or need an account? Ask your farm manager or the research team.'
      )
    ).toBeInTheDocument();
    expect(
      screen.getAllByText('Warning indicators for closer physical inspection, not a diagnosis.')
        .length
    ).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('link', { name: /Back to home/i })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: 'Terms of Service' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Privacy Policy' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Notice at Collection' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /forgot password/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /sign up/i })).not.toBeInTheDocument();

    const usernameInput = screen.getByLabelText(/^Username$/i);
    const passwordInput = screen.getByLabelText(/^Password$/i);
    const stayCheckbox = screen.getByLabelText(/Stay signed in on this phone/i);

    expect(usernameInput).toHaveAttribute('autocomplete', 'username');
    expect(usernameInput).toHaveAttribute('spellcheck', 'false');
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');

    // Default ON for staff; shifts OFF automatically for untouched manager/admin username
    expect(stayCheckbox).toBeChecked();
    fireEvent.change(usernameInput, { target: { value: 'laguna_manager' } });
    expect(stayCheckbox).not.toBeChecked();
    fireEvent.change(usernameInput, { target: { value: 'staff01' } });
    expect(stayCheckbox).toBeChecked();

    // Show/hide password single icon-only button (no duplicate text word)
    const showPwBtn = screen.getByRole('button', { name: 'Show password' });
    expect(showPwBtn.textContent).toBe('');
    fireEvent.click(showPwBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');

    // 401 -> wrong credentials
    fireEvent.change(passwordInput, { target: { value: 'badpass1234' } });
    fireEvent.click(screen.getByRole('button', { name: /^Sign in$/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Wrong username or password. Check your spelling and try again.'
      );
    });

    // 423 -> 15-minute lockout
    loginStatus = 423;
    fireEvent.click(screen.getByRole('button', { name: /^Sign in$/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/locked for 15 minutes/i);
    });

    // 429 -> rate limit
    loginStatus = 429;
    fireEvent.click(screen.getByRole('button', { name: /^Sign in$/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Too many sign-in attempts. Please wait a few minutes and try again.'
      );
    });

    // Network failure
    loginStatus = 0;
    fireEvent.click(screen.getByRole('button', { name: /^Sign in$/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Cannot reach the CluckSense server right now. Check your connection and try again.'
      );
    });

    unmount();

    // Redirects to /change-password when mustChangePassword is true
    setStoredToken('pending-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        user: {
          id: 'u-1',
          username: 'staff01',
          role: 'staff',
          farmId: 'f-1',
          mustChangePassword: true
        }
      })
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/change-password" element={<div>Must Change Password View</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Must Change Password View')).toBeInTheDocument();
    });
  });

  it('renders public Terms, Privacy, and Notice at Collection tabs on /terms route', () => {
    render(
      <MemoryRouter initialEntries={['/terms']}>
        <TermsPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Terms of Service' })).toBeInTheDocument();
    expect(screen.getByText('Warning Indicators, Not Veterinary Diagnoses')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Privacy Policy' }));
    expect(screen.getByText('Encryption & Secret Protection')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Notice at Collection' }));
    expect(screen.getByText('Account & Role Information')).toBeInTheDocument();
  });

  it('renders Live Monitoring with shared StreamStatusPill, count label, and retry state', async () => {
    setStoredToken('fake-jwt-token');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('/api/auth/me')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            user: {
              id: 'u-1',
              username: 'laguna_staff_1',
              role: 'staff',
              farmId: 'f-1',
              farmName: 'Laguna Farm',
              farmLocation: 'Los Banos',
              mustChangePassword: false
            }
          })
        };
      }
      if (u.includes('/api/cameras') && !u.includes('/stream-ticket')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            cameras: [
              {
                id: '11111111-2222-3333-4444-555555555555',
                farmId: 'f-1',
                name: 'House 1 North Cam',
                locationLabel: 'House 1, North Pen',
                active: true,
                status: 'online'
              }
            ]
          })
        };
      }
      if (u.includes('/stream-ticket')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            ticket: 't-1',
            streamPath: '/api/cameras/11111111-2222-3333-4444-555555555555/stream?ticket=t-1'
          })
        };
      }
      if (u.includes('/api/live/count/')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            cameraId: '11111111-2222-3333-4444-555555555555',
            chickenCount: 446,
            timestamp: '2026-11-28T07:30:00.000Z'
          })
        };
      }
      if (u.includes('/api/alerts/simulate')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            alert: {
              id: 'a-sim-1',
              farmId: 'f-1',
              cameraId: '11111111-2222-3333-4444-555555555555',
              cameraName: 'House 1 North Cam',
              locationLabel: 'House 1, North Pen',
              trackId: 101,
              behaviorType: 'isolation',
              detectedAt: '2026-11-29T11:00:00.000Z',
              lastKnownX: 0.78,
              lastKnownY: 0.42,
              checkStatus: 'new',
              snapshotData: '/brand/sample-pen-camera.jpg'
            }
          })
        };
      }
      if (u.includes('/api/alerts')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            total: 1,
            totalPages: 1,
            alerts: [
              {
                id: 'a-1',
                farmId: 'f-1',
                cameraId: '11111111-2222-3333-4444-555555555555',
                cameraName: 'House 1 North Cam',
                locationLabel: 'House 1, North Pen',
                trackId: 101,
                behaviorType: 'isolation',
                detectedAt: '2026-11-28T07:31:00.000Z',
                lastKnownX: 0.42,
                lastKnownY: 0.55
              }
            ]
          })
        };
      }
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({})
      };
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <LiveMonitoringPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('446')).toBeInTheDocument();
    });

    expect(BEHAVIOR_TYPES).toEqual([
      'isolation',
      'prolonged_inactivity',
      'erratic_movement',
      'unclassified'
    ]);
    expect(screen.getByText('Chickens detected in the camera view')).toBeInTheDocument();
    expect(screen.getByText('Latest flagged bird needing inspection')).toBeInTheDocument();
    expect(screen.getAllByText('TRACK #101').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(POSSIBLE_ANOMALY_TEXT).length).toBeGreaterThanOrEqual(1);

    const streamImg = screen.getByAltText(/Live MJPEG video feed/i);
    fireEvent.error(streamImg);

    await waitFor(() => {
      expect(screen.getAllByText(/Stream unavailable, retrying/i).length).toBeGreaterThanOrEqual(1);
    });

    // Mock pen preview displays cleanly while real stream is offline, persists simulated alert & fires live notification, and toggles back to real retry state
    expect(screen.getByText(/Mock pen preview/i)).toBeInTheDocument();
    let mockEventPayload = null;
    const onMockAlert = (e) => {
      mockEventPayload = e.detail?.alert || null;
    };
    window.addEventListener('clucksense:mock-alert', onMockAlert);
    fireEvent.click(screen.getByRole('button', { name: 'Isolation' }));
    await waitFor(() => {
      expect(mockEventPayload?.id).toBe('a-sim-1');
    });
    window.removeEventListener('clucksense:mock-alert', onMockAlert);
    expect(mockEventPayload?.behaviorType).toBe('isolation');

    fireEvent.click(screen.getByRole('button', { name: /Mock pen: On/i }));
    expect(screen.getByRole('button', { name: /Retry now/i })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /Show mock pen/i })[0]);
    expect(screen.getByText(/Mock pen preview/i)).toBeInTheDocument();

    // Live camera feed Full screen toggle enters and exits cleanly
    const fsBtn = screen.getByRole('button', { name: /View live feed full screen/i });
    fireEvent.click(fsBtn);
    const exitFsBtn = screen.getByRole('button', { name: /Exit full screen live feed/i });
    expect(exitFsBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(exitFsBtn);
    expect(screen.getByRole('button', { name: /View live feed full screen/i })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('renders AlertsPage with snapshot viewer, team check status filters, and staff shift check form', async () => {
    setStoredToken('fake-jwt-token');
    const seenUrls = [];
    let lastCheckBody = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
      const u = String(url);
      seenUrls.push(u);
      if (u.includes('/api/auth/me')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            user: {
              id: 'u-1',
              username: 'laguna_staff_1',
              role: 'staff',
              farmId: 'f-1',
              farmName: 'Laguna Farm',
              mustChangePassword: false
            }
          })
        };
      }
      if (u.includes('/api/cameras')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            cameras: [{ id: 'cam-1', farmId: 'f-1', name: 'Camera 1', locationLabel: 'House 1' }]
          })
        };
      }
      if (u.includes('/api/alerts/a-1/check') && opts.method === 'PUT') {
        lastCheckBody = JSON.parse(opts.body);
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            alert: {
              id: 'a-1',
              farmId: 'f-1',
              cameraId: 'cam-1',
              cameraName: 'Camera 1',
              locationLabel: 'House 1',
              trackId: 22,
              chickenCount: 310,
              behaviorType: 'prolonged_inactivity',
              detectedAt: '2026-11-28T07:31:00.000Z',
              lastKnownX: 0.35,
              lastKnownY: 0.62,
              checkStatus: lastCheckBody.status,
              checkedByUsername: 'laguna_staff_1',
              checkedAtManila: 'Nov 28, 2026, 03:35:00 PM PHT',
              checkNote: lastCheckBody.note,
              snapshotData: '/brand/sample-pen-camera.jpg',
              hasSnapshot: true,
              trail: [
                { x: 0.34, y: 0.61 },
                { x: 0.35, y: 0.62 }
              ]
            }
          })
        };
      }
      if (u.includes('/api/alerts/simulate')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            alert: {
              id: 'a-sim-1',
              farmId: 'f-1',
              cameraId: '11111111-2222-3333-4444-555555555555',
              cameraName: 'House 1 North Cam',
              locationLabel: 'House 1, North Pen',
              trackId: 101,
              behaviorType: 'isolation',
              detectedAt: '2026-11-29T11:00:00.000Z',
              lastKnownX: 0.78,
              lastKnownY: 0.42,
              checkStatus: 'new',
              snapshotData: '/brand/sample-pen-camera.jpg'
            }
          })
        };
      }
      if (u.includes('/api/alerts')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            total: 1,
            uncheckedTotal: 1,
            totalPages: 1,
            alerts: [
              {
                id: 'a-1',
                farmId: 'f-1',
                cameraId: 'cam-1',
                cameraName: 'Camera 1',
                locationLabel: 'House 1',
                trackId: 22,
                chickenCount: 310,
                behaviorType: 'prolonged_inactivity',
                detectedAt: '2026-11-28T07:31:00.000Z',
                lastKnownX: 0.35,
                lastKnownY: 0.62,
                checkStatus: 'new',
                checkedByUsername: null,
                checkNote: null,
                snapshotData: '/brand/sample-pen-camera.jpg',
                hasSnapshot: true,
                trail: [
                  { x: 0.34, y: 0.61 },
                  { x: 0.35, y: 0.62 }
                ]
              }
            ]
          })
        };
      }
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({})
      };
    });

    render(
      <MemoryRouter initialEntries={['/alerts']}>
        <AuthProvider>
          <AlertsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/Possible prolonged inactivity/i).length).toBeGreaterThanOrEqual(1);
    });

    // Quick team status filter pills & zero legacy acknowledged params
    expect(screen.getByRole('button', { name: 'All alerts' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Checking' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Checked' })).toBeInTheDocument();
    expect(seenUrls.some((u) => u.includes('acknowledged='))).toBe(false);
    expect(AlertsPageDefault).toBe(AlertsPage);

    fireEvent.click(screen.getByRole('button', { name: 'Checking' }));
    await waitFor(() => {
      expect(seenUrls.some((u) => u.includes('checkStatus=checking'))).toBe(true);
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'View details' })[0]);
    expect(screen.getByText('Flagged Alert & Pen Location')).toBeInTheDocument();
    expect(screen.getByText(/CAPTURED SNAPSHOT/i)).toBeInTheDocument();
    expect(screen.getByText(/Team check status/i)).toBeInTheDocument();

    // Staff selects Checked + enters shift handoff note and saves via PUT /api/alerts/:id/check
    fireEvent.click(screen.getByRole('radio', { name: /Checked/i }));
    fireEvent.change(screen.getByLabelText(/Shift handoff note/i), {
      target: { value: 'Checked House 1 drinker line; bird is fine.' }
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save status' }));

    await waitFor(() => {
      expect(screen.getByText(/Team check status saved/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: 'Save status' })).not.toBeInTheDocument();
    expect(lastCheckBody).toEqual({
      status: 'checked',
      note: 'Checked House 1 drinker line; bird is fine.'
    });
  });

  it('assigns distinct bounding-box colors per behavior type and supports LiveClock and sound PreferencesModal', () => {
    const strokes = BEHAVIOR_TYPES.map((type) => BEHAVIOR_INFO[type].boxStroke);
    expect(new Set(strokes).size).toBe(BEHAVIOR_TYPES.length);

    const { unmount } = render(
      <PreferencesProvider>
        <LiveClock />
        <PreferencesModal open onClose={() => {}} />
      </PreferencesProvider>
    );

    expect(screen.getAllByText(/PHT/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Dashboard Preferences')).toBeInTheDocument();

    const soundSwitch = screen.getByLabelText(/Play sound for live alerts/i);
    expect(soundSwitch).toBeChecked();
    fireEvent.click(soundSwitch);
    expect(soundSwitch).not.toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: '24-hour' }));
    expect(screen.getByRole('button', { name: '24-hour' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: /Test sound/i }));
    unmount();
  });

  it('builds deterministic fixed-template history summaries and safe CSV exports without diagnoses or AI', () => {
    const line = buildHistorySummaryLine({
      periodLabel: 'Today',
      totalAlerts: 5,
      byType: [
        { behaviorType: 'isolation', label: 'Isolation', count: 3 },
        { behaviorType: 'prolonged_inactivity', label: 'Prolonged Inactivity', count: 2 },
        { behaviorType: 'erratic_movement', label: 'Erratic Movement', count: 0 }
      ],
      topCamera: { cameraId: 'cam-2', cameraName: 'Camera 2', count: 3 }
    });

    expect(line).toBe(
      'Today: 5 alerts (3 isolation, 2 prolonged inactivity). Most alerts came from Camera 2. Alerts are warning indicators for closer inspection.'
    );

    const csv = buildAlertsCsv([
      {
        detectedAt: '2026-11-28T07:15:30.000Z',
        cameraName: '=FormulaInjectCam',
        locationLabel: 'House 1, North Pen',
        behaviorLabel: 'Isolation',
        trackId: 101,
        chickenCount: 445,
        lastKnownX: 0.42,
        lastKnownY: 0.55
      }
    ]);
    expect(csv).toContain('Chickens Detected in Camera View');
    expect(csv).toContain("'=FormulaInjectCam");
    expect(csv).toContain('PHT');
    expect(csv).not.toContain('Inspected');
    expect(csv.toLowerCase()).not.toContain('total flock');
  });

  it('renders UsersPage with manager permission gate and super_admin governance controls (temp password, disable, audit log, masked test SMS)', async () => {
    setStoredToken('mgr-token');

    // 1. Manager view when managers_can_create_staff is FALSE
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('/api/auth/me')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            user: {
              id: 'u-mgr',
              username: 'laguna_manager',
              role: 'manager',
              farmId: 'f-1',
              farmName: 'Laguna Farm',
              managersCanCreateStaff: false,
              mustChangePassword: false
            }
          })
        };
      }
      if (u.includes('/api/users')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            managersCanCreateStaff: false,
            users: [
              {
                id: 'u-s1',
                username: 'staff01',
                role: 'staff',
                farmId: 'f-1',
                farmName: 'Laguna Farm',
                active: true,
                mustChangePassword: false,
                createdAt: '2026-11-28T07:00:00.000Z'
              }
            ]
          })
        };
      }
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({})
      };
    });

    const { unmount } = render(
      <MemoryRouter>
        <AuthProvider>
          <UsersPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('staff01')).toBeInTheDocument();
    });
    expect(screen.getByText(/Staff account creation is turned off/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Create staff/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Audit Log/i })).not.toBeInTheDocument();
    unmount();

    // 2. Super Admin view with masked mobile, Reset password, Disable, Delete all data, and Audit Log
    setStoredToken('admin-token');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url);
      if (u.includes('/api/auth/me')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            user: {
              id: 'u-admin',
              username: 'researcher_admin',
              role: 'super_admin',
              farmId: null,
              mustChangePassword: false
            }
          })
        };
      }
      if (u.includes('/api/farms')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            farms: [
              {
                id: 'f-1',
                name: 'Laguna Farm',
                locationLabel: 'Los Banos',
                smsDailyLimit: 20,
                smsEnabled: true,
                managersCanCreateStaff: false,
                active: true
              }
            ]
          })
        };
      }
      if (u.includes('/api/users')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            users: [
              {
                id: 'u-s1',
                username: 'staff01',
                role: 'staff',
                farmId: 'f-1',
                farmName: 'Laguna Farm',
                active: true,
                mustChangePassword: false,
                mobileMasked: '0917*****23',
                smsOptIn: true,
                createdAt: '2026-11-28T07:00:00.000Z'
              }
            ]
          })
        };
      }
      if (u.includes('/api/audit-logs')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            logs: [
              {
                id: 'log-1',
                actorUsername: 'researcher_admin',
                targetUsername: 'staff01',
                farmName: 'Laguna Farm',
                action: 'user_created',
                createdAt: '2026-11-28T07:00:00.000Z',
                createdAtManila: 'Nov 28, 2026, 03:00:00 PM PHT'
              }
            ]
          })
        };
      }
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({})
      };
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <UsersPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('0917*****23')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Create farm/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create manager/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create staff/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reset password/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Disable/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete all data for staff01/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Audit Log/i })).toBeInTheDocument();
  });

  it('renders Monitoring History charts & captions and My Duty toggle with role guards intact', async () => {
    setStoredToken('fake-jwt-token');

    let mockRole = 'staff';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts) => {
      const u = String(url);
      if (u.includes('/api/auth/me')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            user:
              mockRole === 'super_admin'
                ? {
                    id: 'u-admin',
                    username: 'researcher_admin',
                    role: 'super_admin',
                    farmId: null,
                    mustChangePassword: false
                  }
                : {
                    id: 'u-staff',
                    username: 'laguna_staff_1',
                    role: 'staff',
                    farmId: 'f-1',
                    farmName: 'Laguna Farm',
                    mustChangePassword: false
                  }
          })
        };
      }
      if (u.includes('/api/farms')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            farms: [
              { id: 'f-1', name: 'Laguna Broiler Research Farm' },
              { id: 'f-2', name: 'Batangas Partner Broiler Farm' }
            ]
          })
        };
      }
      if (u.includes('/api/cameras')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            cameras: [
              { id: 'cam-1', farmId: 'f-1', name: 'Camera 1' },
              { id: 'cam-2', farmId: 'f-1', name: 'Camera 2' }
            ]
          })
        };
      }
      if (u.includes('/api/stats/alerts-by-type')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            totalAlerts: 5,
            byType: [
              { behaviorType: 'isolation', label: 'Isolation', count: 3 },
              { behaviorType: 'prolonged_inactivity', label: 'Prolonged Inactivity', count: 2 },
              { behaviorType: 'erratic_movement', label: 'Erratic Movement', count: 0 },
              { behaviorType: 'unclassified', label: 'Unclassified', count: 0 }
            ],
            topCamera: { cameraId: 'cam-2', cameraName: 'Camera 2', count: 3 }
          })
        };
      }
      if (u.includes('/api/stats/alerts-over-time')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            timezone: 'Asia/Manila',
            totalAlerts: 5,
            perDay: [{ date: '2026-11-28', count: 5 }],
            perHourOfDay: Array.from({ length: 24 }, (_, hour) => ({
              hour,
              label: `${String(hour).padStart(2, '0')}:00`,
              count: hour === 15 ? 5 : 0
            }))
          })
        };
      }
      if (u.includes('/api/stats/alerts-by-camera')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            byCamera: [
              { cameraId: 'cam-1', farmId: 'f-1', cameraName: 'Camera 1', count: 2 },
              { cameraId: 'cam-2', farmId: 'f-1', cameraName: 'Camera 2', count: 3 }
            ],
            smsSummary: { sent: 4, failed: 1, skipped: 2 }
          })
        };
      }
      if (u.includes('/api/me/duty')) {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            userId: 'u-staff',
            farmId: 'f-1',
            dutyDate: '2026-11-28',
            onDuty: opts?.method === 'PUT'
          })
        };
      }
      if (u.includes('/api/me/sms')) {
        const parsedBody = opts?.body ? JSON.parse(opts.body) : {};
        if (opts?.method === 'PUT' && parsedBody.mobileNumber) {
          return {
            ok: true,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              userId: 'u-staff',
              farmId: 'f-1',
              hasMobile: true,
              mobileMasked: '0917*****34',
              smsOptIn: true
            })
          };
        }
        if (opts?.method === 'PUT' && parsedBody.smsOptIn === false) {
          return {
            ok: true,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              userId: 'u-staff',
              farmId: 'f-1',
              hasMobile: parsedBody.mobileNumber !== null,
              mobileMasked: parsedBody.mobileNumber === null ? null : '0917*****34',
              smsOptIn: false
            })
          };
        }
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({
            userId: 'u-staff',
            farmId: 'f-1',
            hasMobile: false,
            mobileMasked: null,
            smsOptIn: false
          })
        };
      }
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ alerts: [], totalPages: 1 })
      };
    });

    const { unmount } = render(
      <MemoryRouter>
        <AuthProvider>
          <MonitoringHistoryPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Shows how many alerts appeared for each behavior type.')
      ).toBeInTheDocument();
    });
    expect(screen.queryByLabelText(/^Farm$/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Alerts by Camera')).not.toBeInTheDocument();
    unmount();

    mockRole = 'super_admin';
    const { unmount: unmountAdmin } = render(
      <MemoryRouter>
        <AuthProvider>
          <MonitoringHistoryPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Alerts by Camera')).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/^Farm$/i)).toBeInTheDocument();
    expect(screen.getByLabelText('SMS delivery summary counts')).toHaveTextContent(
      'SMS sent:4SMS failed:1SMS skipped:2'
    );
    unmountAdmin();

    mockRole = 'staff';
    render(
      <AuthProvider>
        <MyDutyPage />
      </AuthProvider>
    );
    await waitFor(() => {
      expect(screen.getByLabelText(/I am on duty today/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/Optional SMS Alerts/i)).toBeInTheDocument();
    expect(screen.getByText(/What SMS alerts contain/i)).toBeInTheDocument();

    // Staff can voluntarily save own mobile number and opt out of SMS anytime
    const mobileField = screen.getByLabelText(/Add your mobile number/i);
    fireEvent.change(mobileField, { target: { value: '09175551234' } });
    fireEvent.click(screen.getByRole('button', { name: /Save & opt in/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/0917\*\*\*\*\*34/).length).toBeGreaterThanOrEqual(1);
    });
    const smsToggle = screen.getByLabelText(/Receive SMS alerts when I am on duty/i);
    expect(smsToggle).toBeChecked();
    fireEvent.click(smsToggle);
    await waitFor(() => {
      expect(smsToggle).not.toBeChecked();
    });

    setLocale('fil');
    expect(t('duty.toggleLabel')).toBe('I am on duty today');
  });

  it('adapts UI for standalone installed PWA mode, progressive install trigger, and mobile auto-landscape fullscreen', async () => {
    const originalMatchMedia = window.matchMedia;
    const originalInnerWidth = window.innerWidth;
    const originalInnerHeight = window.innerHeight;
    const originalOrientation = window.screen.orientation;

    try {
      // 1. Standalone installed PWA mode renders native bottom tab bar & app login without "Back to home"
      window.matchMedia = vi.fn((query) => ({
        matches: query.includes('display-mode: standalone'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn()
      }));

      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ error: 'Not signed in' })
      });

      const { unmount: unmountLogin } = render(
        <MemoryRouter initialEntries={['/login']}>
          <AuthProvider>
            <LoginPage />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(screen.getByText('CluckSense Mobile App')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Back to home/i })).not.toBeInTheDocument();
      expect(document.documentElement.dataset.displayMode).toBe('standalone');
      unmountLogin();

      setStoredToken('standalone-token');
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        const u = String(url);
        if (u.includes('/api/auth/me')) {
          return {
            ok: true,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              user: {
                id: 'u-1',
                username: 'batangas_staff_1',
                role: 'staff',
                farmId: 'f-1',
                farmName: 'Batangas Farm',
                mustChangePassword: false
              }
            })
          };
        }
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({})
        };
      });

      const { container: standaloneShell, unmount: unmountShell } = render(
        <MemoryRouter initialEntries={['/dashboard']}>
          <AuthProvider>
            <PreferencesProvider>
              <AppShell>
                <div>Workspace Body</div>
              </AppShell>
            </PreferencesProvider>
          </AuthProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getAllByText('Batangas Farm').length).toBeGreaterThanOrEqual(1);
      });
      expect(standaloneShell.querySelector('.cs-native-tab-bar')).toBeInTheDocument();
      expect(standaloneShell.querySelector('.cs-mobile-dock')).not.toBeInTheDocument();
      expect(screen.getByText('Prefs')).toBeInTheDocument();
      unmountShell();

      // 2. Browser mode keeps install button hidden until beforeinstallprompt fires
      setStoredToken(null);
      window.matchMedia = vi.fn((query) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn()
      }));
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: false,
        status: 401,
        headers: new Headers({ 'content-type': 'application/json' }),
        json: async () => ({ error: 'Not signed in' })
      });

      const { unmount: unmountLanding } = render(
        <MemoryRouter initialEntries={['/']}>
          <AuthProvider>
            <LandingPage />
          </AuthProvider>
        </MemoryRouter>
      );

      expect(screen.queryByRole('button', { name: /Install app/i })).not.toBeInTheDocument();

      const promptSpy = vi.fn().mockResolvedValue(undefined);
      act(() => {
        const evt = new Event('beforeinstallprompt');
        evt.preventDefault = vi.fn();
        evt.prompt = promptSpy;
        evt.userChoice = Promise.resolve({ outcome: 'accepted' });
        window.dispatchEvent(evt);
      });

      const installBtn = await screen.findByRole('button', { name: /Install app/i });
      fireEvent.click(installBtn);
      await waitFor(() => {
        expect(promptSpy).toHaveBeenCalledTimes(1);
      });
      await waitFor(() => {
        expect(screen.queryByRole('button', { name: /Install app/i })).not.toBeInTheDocument();
      });
      unmountLanding();

      // 3. Mobile Fullscreen triggers landscape orientation lock & unlocks on exit; falls back cleanly on iOS portrait
      setStoredToken('mobile-fs-token');
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 844 });
      window.matchMedia = vi.fn((query) => ({
        matches: query.includes('pointer: coarse'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn()
      }));

      const lockMock = vi.fn().mockResolvedValue(undefined);
      const unlockMock = vi.fn();
      Object.defineProperty(window.screen, 'orientation', {
        configurable: true,
        value: {
          lock: lockMock,
          unlock: unlockMock,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn()
        }
      });

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        const u = String(url);
        if (u.includes('/api/auth/me')) {
          return {
            ok: true,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              user: {
                id: 'u-1',
                username: 'batangas_staff_1',
                role: 'staff',
                farmId: 'f-1',
                farmName: 'Batangas Farm',
                mustChangePassword: false
              }
            })
          };
        }
        if (u.includes('/api/cameras') && !u.includes('/stream-ticket')) {
          return {
            ok: true,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              cameras: [
                {
                  id: '11111111-2222-3333-4444-555555555555',
                  farmId: 'f-1',
                  name: 'House 1 North Cam',
                  locationLabel: 'House 1, North Pen',
                  active: true,
                  status: 'online'
                }
              ]
            })
          };
        }
        if (u.includes('/stream-ticket')) {
          return {
            ok: true,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              ticket: 't-1',
              streamPath: '/api/cameras/11111111-2222-3333-4444-555555555555/stream?ticket=t-1'
            })
          };
        }
        if (u.includes('/api/live/count/')) {
          return {
            ok: true,
            headers: new Headers({ 'content-type': 'application/json' }),
            json: async () => ({
              cameraId: '11111111-2222-3333-4444-555555555555',
              chickenCount: 250,
              timestamp: '2026-11-30T07:30:00.000Z'
            })
          };
        }
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'application/json' }),
          json: async () => ({ total: 0, uncheckedTotal: 0, totalPages: 1, alerts: [] })
        };
      });

      const { container: liveContainer, unmount: unmountLive } = render(
        <MemoryRouter>
          <AuthProvider>
            <LiveMonitoringPage />
          </AuthProvider>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByText('250')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /View live feed full screen/i }));
      await waitFor(() => {
        expect(lockMock).toHaveBeenCalledWith('landscape');
      });
      await waitFor(() => {
        expect(
          liveContainer.querySelector('[data-fullscreen-mode="landscape-native"]')
        ).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('button', { name: /Exit full screen live feed/i }));
      expect(unlockMock).toHaveBeenCalled();

      // Simulate iOS Safari where screen.orientation.lock rejects -> rotated landscape fallback activates
      lockMock.mockRejectedValueOnce(new Error('Orientation lock unsupported'));
      fireEvent.click(screen.getByRole('button', { name: /View live feed full screen/i }));
      await waitFor(() => {
        expect(
          liveContainer.querySelector('[data-fullscreen-mode="landscape-fallback"]')
        ).toHaveClass('cs-fs-stage-rotated');
      });
      unmountLive();
    } finally {
      window.matchMedia = originalMatchMedia;
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
      Object.defineProperty(window.screen, 'orientation', {
        configurable: true,
        value: originalOrientation
      });
    }
  });
});

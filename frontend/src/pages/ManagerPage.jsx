import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Plus,
  Activity,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Video,
  Users,
  KeyRound
} from 'lucide-react';
import { apiRequest, withFarmQuery } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ModalDialog } from '../components/ModalDialog.jsx';
import {
  PageHeader,
  StatusBadge,
  InlineNotice,
  LoadingCard,
  EmptyState
} from '../components/ui.jsx';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import { formatManilaDateTime, formatManilaShort } from '../utils/manilaTime.js';
import { t } from '../i18n/index.js';

export function ManagerPage() {
  const { activeFarmId } = useAuth();
  const camCaptionId = useId();
  const staffCaptionId = useId();
  const rosterCaptionId = useId();
  const tabRefs = useRef([]);

  usePageMetadata({
    title: 'Farm Management | CluckSense'
  });

  const [activeTab, setActiveTab] = useState('cameras');

  const [cameras, setCameras] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const [managersCanCreateStaff, setManagersCanCreateStaff] = useState(false);
  const [tempPasswordNotice, setTempPasswordNotice] = useState('');
  const [rosterDate, setRosterDate] = useState('');
  const [roster, setRoster] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [testingCameraId, setTestingCameraId] = useState(null);

  // Camera modal state (RTSP input is write-only: never pre-filled or displayed)
  const [camModalOpen, setCamModalOpen] = useState(false);
  const [editingCamera, setEditingCamera] = useState(null);
  const [camForm, setCamForm] = useState({
    name: '',
    locationLabel: '',
    rtspUrl: '',
    active: true
  });
  const [camFormError, setCamFormError] = useState('');

  // Staff modal state (no mobile number fields: managers never read or set mobile numbers)
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [newStaffUsername, setNewStaffUsername] = useState('');
  const [staffFormError, setStaffFormError] = useState('');

  const tabs = [
    { id: 'cameras', label: `${t('manager.camerasTab')} (${cameras.length})` },
    { id: 'staff', label: `${t('manager.staffTab')} (${staffList.length})` },
    { id: 'roster', label: t('manager.rosterTab') }
  ];

  const loadAll = useCallback(async () => {
    if (!activeFarmId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const rosterQuery = rosterDate
        ? `/api/duty?date=${encodeURIComponent(rosterDate)}`
        : '/api/duty';

      const [camRes, staffRes, dutyRes] = await Promise.all([
        apiRequest(withFarmQuery('/api/cameras', activeFarmId)),
        apiRequest(withFarmQuery('/api/users', activeFarmId)),
        apiRequest(withFarmQuery(rosterQuery, activeFarmId))
      ]);

      setCameras(camRes.cameras || []);
      setStaffList(staffRes.users || []);
      setManagersCanCreateStaff(Boolean(staffRes.managersCanCreateStaff));
      setRoster(dutyRes.roster || []);
      setRosterDate((prev) => prev || dutyRes.dutyDate || '');
    } catch (err) {
      setError(err.message || 'Unable to load farm management data.');
    } finally {
      setLoading(false);
    }
  }, [activeFarmId, rosterDate]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function handleTabKeyDown(event, index) {
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      setActiveTab(tabs[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  async function handleTestCamera(cam) {
    setTestingCameraId(cam.id);
    setStatusNotice('');
    setError('');
    try {
      const res = await apiRequest(`/api/cameras/${cam.id}/test`, { method: 'POST' });
      setStatusNotice(
        res.reachable
          ? `${cam.name}: Connection OK (${res.latencyMs}ms)`
          : `${cam.name}: Stream endpoint unreachable, marked offline`
      );
      await loadAll();
    } catch (err) {
      setError(err.message || 'Camera connection test failed.');
    } finally {
      setTestingCameraId(null);
    }
  }

  function openAddCamera() {
    setEditingCamera(null);
    setCamFormError('');
    setCamForm({ name: '', locationLabel: '', rtspUrl: '', active: true });
    setCamModalOpen(true);
  }

  function openEditCamera(cam) {
    setEditingCamera(cam);
    setCamFormError('');
    setCamForm({
      name: cam.name,
      locationLabel: cam.locationLabel,
      rtspUrl: '',
      active: cam.active
    });
    setCamModalOpen(true);
  }

  async function handleSaveCamera(e) {
    e.preventDefault();
    setCamFormError('');
    try {
      if (editingCamera) {
        const body = {
          farmId: activeFarmId,
          name: camForm.name.trim(),
          locationLabel: camForm.locationLabel.trim(),
          active: camForm.active
        };
        if (camForm.rtspUrl.trim()) {
          body.rtspUrl = camForm.rtspUrl.trim();
        }
        await apiRequest(`/api/cameras/${editingCamera.id}`, { method: 'PUT', body });
      } else {
        await apiRequest('/api/cameras', {
          method: 'POST',
          body: {
            farmId: activeFarmId,
            name: camForm.name.trim(),
            locationLabel: camForm.locationLabel.trim(),
            rtspUrl: camForm.rtspUrl.trim(),
            active: camForm.active
          }
        });
      }
      setCamModalOpen(false);
      setCamForm({ name: '', locationLabel: '', rtspUrl: '', active: true });
      await loadAll();
    } catch (err) {
      setCamFormError(err.message || 'Unable to save camera.');
    }
  }

  async function handleDeleteCamera(cam) {
    try {
      await apiRequest(`/api/cameras/${cam.id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err) {
      setError(err.message || 'Unable to delete camera.');
    }
  }

  async function handleCreateStaff(e) {
    e.preventDefault();
    setStaffFormError('');
    try {
      const res = await apiRequest('/api/users', {
        method: 'POST',
        body: {
          username: newStaffUsername.trim(),
          role: 'staff'
        }
      });
      setStaffModalOpen(false);
      setNewStaffUsername('');
      setTempPasswordNotice(
        `Temporary password for ${res.user.username} (shown once, must be changed on first sign-in): ${res.temporaryPassword}`
      );
      await loadAll();
    } catch (err) {
      setStaffFormError(err.message || 'Unable to create staff account.');
    }
  }

  async function handleResetStaffPassword(staff) {
    setError('');
    setTempPasswordNotice('');
    try {
      const res = await apiRequest(`/api/users/${staff.id}/reset-password`, {
        method: 'POST'
      });
      setTempPasswordNotice(
        `New temporary password for ${res.user.username} (shown once): ${res.temporaryPassword}`
      );
      await loadAll();
    } catch (err) {
      setError(err.message || 'Unable to reset staff password.');
    }
  }

  async function handleToggleRosterMember(member) {
    try {
      await apiRequest('/api/duty', {
        method: 'PUT',
        body: {
          farmId: activeFarmId,
          dutyDate: rosterDate,
          userId: member.userId,
          onDuty: !member.onDuty
        }
      });
      await loadAll();
    } catch (err) {
      setError(err.message || 'Unable to update duty roster.');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="05 // FARM OPERATIONS"
        title={t('manager.title')}
        subtitle={t('manager.subtitle')}
      />

      {/* Accessible Section Tabs */}
      <div
        role="tablist"
        aria-label="Manager sections"
        className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1"
      >
        {tabs.map((tab, idx) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className="cs-tab-pill flex-none px-4 py-2 font-mono text-xs font-semibold whitespace-nowrap"
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {statusNotice && <InlineNotice tone="success">{statusNotice}</InlineNotice>}
      {error && <InlineNotice tone="error">{error}</InlineNotice>}

      {loading ? (
        <LoadingCard message="Loading farm management data..." />
      ) : (
        <>
          {/* 1. Cameras Section */}
          {activeTab === 'cameras' && (
            <section aria-label="Farm cameras" className="space-y-4">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={openAddCamera}
                  className="cs-btn-primary px-4 py-2.5 text-sm"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t('manager.addCamera')}</span>
                </button>
              </div>

              {cameras.length === 0 ? (
                <EmptyState
                  icon={Video}
                  title="No cameras registered"
                  body="No cameras have been registered for your farm yet. Add a pen camera to begin monitoring."
                />
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby={camCaptionId}
                  className="cs-card cs-table-wrapper"
                >
                  <table
                    className="cs-table text-left text-sm"
                    style={{
                      '--label-2': '"Location"',
                      '--label-3': '"Status"',
                      '--label-4': '"Last checked (PHT)"',
                      '--label-5': '"Actions"'
                    }}
                  >
                    <caption
                      id={camCaptionId}
                      className="border-b border-rule px-4 py-3 text-left text-xs font-semibold text-muted"
                    >
                      Farm cameras (<span className="font-mono text-charcoal">{cameras.length}</span>), stream
                      credentials stored encrypted and never shown
                    </caption>
                    <thead className="bg-ivory text-xs font-bold text-muted">
                      <tr>
                        <th scope="col" className="px-4 py-3">Camera</th>
                        <th scope="col" className="px-4 py-3">Location</th>
                        <th scope="col" className="px-4 py-3">Status</th>
                        <th scope="col" className="px-4 py-3">Last Checked (PHT)</th>
                        <th scope="col" className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule">
                      {cameras.map((cam) => (
                        <tr key={cam.id} className="hover:bg-ivory/60">
                          <th scope="row" className="px-4 py-3.5 font-semibold text-charcoal">
                            <span>{cam.name}</span>
                            <span className="block font-mono text-xs font-normal text-muted">
                              ID: {cam.id.slice(0, 8)}
                            </span>
                          </th>
                          <td className="px-4 py-3.5 text-charcoal">{cam.locationLabel}</td>
                          <td className="px-4 py-3.5">
                            <StatusBadge
                              tone={cam.active && cam.status === 'online' ? 'ok' : 'warning'}
                              icon={cam.active && cam.status === 'online' ? CheckCircle2 : AlertTriangle}
                            >
                              <span className="capitalize">
                                {cam.active ? cam.status : 'inactive'}
                              </span>
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-muted">
                            {formatManilaShort(cam.lastCheckedAt)}
                          </td>
                          <td className="px-4 py-3.5">
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={testingCameraId === cam.id}
                                onClick={() => handleTestCamera(cam)}
                                className="cs-btn-secondary px-3 py-1.5 text-xs disabled:opacity-60"
                              >
                                <Activity className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                                <span>
                                  {testingCameraId === cam.id
                                    ? t('manager.testingConnection')
                                    : t('manager.testConnection')}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditCamera(cam)}
                                className="cs-btn-secondary px-3 py-1.5 text-xs"
                              >
                                <Edit2 className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${cam.name}`}
                                onClick={() => handleDeleteCamera(cam)}
                                className="inline-flex items-center gap-1 rounded-[10px] border border-warningBorder bg-warningTint px-3 py-1.5 text-xs font-semibold text-charcoal hover:opacity-90"
                              >
                                <Trash2 className="h-3.5 w-3.5 text-warningText" aria-hidden="true" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* 2. Staff Accounts Section */}
          {activeTab === 'staff' && (
            <section aria-label="Farm staff accounts" className="space-y-4">
              {tempPasswordNotice && (
                <InlineNotice tone="success">
                  <span className="font-mono text-xs">{tempPasswordNotice}</span>
                </InlineNotice>
              )}

              {!managersCanCreateStaff ? (
                <InlineNotice tone="info">{t('users.managerCreationDisabled')}</InlineNotice>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setStaffFormError('');
                      setStaffModalOpen(true);
                    }}
                    className="cs-btn-primary px-4 py-2.5 text-sm"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>{t('manager.addStaff')}</span>
                  </button>
                </div>
              )}

              {staffList.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No staff accounts yet"
                  body="No view-only staff accounts have been assigned to this farm yet."
                />
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby={staffCaptionId}
                  className="cs-card cs-table-wrapper"
                >
                  <table
                    className="cs-table text-left text-sm"
                    style={{
                      '--label-2': '"Access level"',
                      '--label-3': '"Created (PHT)"',
                      '--label-4': '"Actions"'
                    }}
                  >
                    <caption
                      id={staffCaptionId}
                      className="border-b border-rule px-4 py-3 text-left text-xs font-semibold text-muted"
                    >
                      View-only farm staff accounts (
                      <span className="font-mono text-charcoal">{staffList.length}</span>)
                    </caption>
                    <thead className="bg-ivory text-xs font-bold text-muted">
                      <tr>
                        <th scope="col" className="px-4 py-3">Username</th>
                        <th scope="col" className="px-4 py-3">Access Level</th>
                        <th scope="col" className="px-4 py-3">Created (Asia/Manila)</th>
                        <th scope="col" className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-rule">
                      {staffList.map((st) => (
                        <tr key={st.id} className="hover:bg-ivory/60">
                          <th
                            scope="row"
                            className="px-4 py-3.5 font-mono text-sm font-semibold text-charcoal"
                          >
                            {st.username}
                          </th>
                          <td className="px-4 py-3.5 text-xs text-muted">
                            Staff · View-only (plus own duty toggle)
                          </td>
                          <td className="px-4 py-3.5 font-mono text-xs text-muted">
                            {formatManilaDateTime(st.createdAt)}
                          </td>
                          <td className="px-4 py-3.5">
                            <button
                              type="button"
                              aria-label={`Reset password for ${st.username}`}
                              onClick={() => handleResetStaffPassword(st)}
                              className="cs-btn-secondary px-3 py-1.5 text-xs"
                            >
                              <KeyRound className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                              <span>Reset password</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* 3. Duty Roster Section */}
          {activeTab === 'roster' && (
            <section aria-label="Farm duty roster" className="space-y-4">
              <div className="cs-card flex flex-wrap items-end justify-between gap-3 p-4">
                <div>
                  <h2 className="text-base font-bold text-charcoal">Daily Farm Duty Roster</h2>
                  <p className="text-xs text-muted">
                    Select an Asia/Manila date to review or assign on-duty farm personnel.
                  </p>
                </div>
                <div className="flex w-full min-w-0 flex-col gap-1.5 sm:w-auto">
                  <label htmlFor="mgr-roster-date" className="text-xs font-semibold text-muted">
                    Duty Date (PHT)
                  </label>
                  <input
                    id="mgr-roster-date"
                    name="rosterDate"
                    type="date"
                    value={rosterDate}
                    onChange={(e) => setRosterDate(e.target.value)}
                    className="cs-input font-mono text-sm"
                  />
                </div>
              </div>

              <div
                tabIndex={0}
                role="region"
                aria-labelledby={rosterCaptionId}
                className="cs-card cs-table-wrapper"
              >
                <table
                  className="cs-table text-left text-sm"
                  style={{
                    '--label-2': '"Role"',
                    '--label-3': '"Status"',
                    '--label-4': '"Toggle"'
                  }}
                >
                  <caption
                    id={rosterCaptionId}
                    className="border-b border-rule px-4 py-3 text-left text-xs font-semibold text-muted"
                  >
                    Roster for <span className="font-mono text-charcoal">{rosterDate}</span>
                  </caption>
                  <thead className="bg-ivory text-xs font-bold text-muted">
                    <tr>
                      <th scope="col" className="px-4 py-3">Username</th>
                      <th scope="col" className="px-4 py-3">Role</th>
                      <th scope="col" className="px-4 py-3">Duty Status</th>
                      <th scope="col" className="px-4 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {roster.map((m) => (
                      <tr key={m.userId} className="hover:bg-ivory/60">
                        <th
                          scope="row"
                          className="px-4 py-3.5 font-mono text-sm font-semibold text-charcoal"
                        >
                          {m.username}
                        </th>
                        <td className="px-4 py-3.5 text-xs capitalize text-muted">{m.role}</td>
                        <td className="px-4 py-3.5">
                          <StatusBadge
                            tone={m.onDuty ? 'ok' : 'neutral'}
                            icon={m.onDuty ? CheckCircle2 : Clock}
                          >
                            {m.onDuty ? 'On duty' : 'Off duty'}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3.5">
                          <button
                            type="button"
                            onClick={() => handleToggleRosterMember(m)}
                            className="cs-btn-secondary px-3 py-1.5 text-xs"
                          >
                            {m.onDuty ? 'Set off duty' : 'Set on duty'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* Camera Add/Edit Modal (Write-Only RTSP Input, Never Displayed) */}
      <ModalDialog
        open={camModalOpen}
        onClose={() => setCamModalOpen(false)}
        title={editingCamera ? 'Edit Camera' : 'Add Farm Camera'}
        subtitle="Stream credentials are encrypted at rest"
      >
        <form method="post" onSubmit={handleSaveCamera} className="space-y-4 text-sm">
          {camFormError && <InlineNotice tone="error">{camFormError}</InlineNotice>}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="mgr-cam-name" className="text-xs font-semibold text-muted">
              Camera Name <span aria-hidden="true">*</span>
            </label>
            <input
              id="mgr-cam-name"
              name="name"
              type="text"
              required
              value={camForm.name}
              onChange={(e) => setCamForm((s) => ({ ...s, name: e.target.value }))}
              className="cs-input text-sm"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="mgr-cam-loc" className="text-xs font-semibold text-muted">
              House / Pen Location <span aria-hidden="true">*</span>
            </label>
            <input
              id="mgr-cam-loc"
              name="locationLabel"
              type="text"
              required
              value={camForm.locationLabel}
              onChange={(e) => setCamForm((s) => ({ ...s, locationLabel: e.target.value }))}
              className="cs-input text-sm"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="mgr-cam-rtsp" className="text-xs font-semibold text-muted">
              Stream Source URL {editingCamera ? '(leave blank to keep current encrypted source)' : '*'}
            </label>
            <input
              id="mgr-cam-rtsp"
              name="rtspUrl"
              type="password"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required={!editingCamera}
              value={camForm.rtspUrl}
              onChange={(e) => setCamForm((s) => ({ ...s, rtspUrl: e.target.value }))}
              aria-describedby="mgr-cam-rtsp-help"
              className="cs-input font-mono text-sm"
            />
            <span id="mgr-cam-rtsp-help" className="text-xs text-muted">
              Write-only field: encrypted with AES-256-GCM on save and never shown again.
            </span>
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-charcoal">
            <input
              id="mgr-cam-active"
              type="checkbox"
              checked={camForm.active}
              onChange={(e) => setCamForm((s) => ({ ...s, active: e.target.checked }))}
              className="h-5 w-5"
            />
            <span>Camera active</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCamModalOpen(false)}
              className="cs-btn-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button type="submit" className="cs-btn-primary px-4 py-2 text-sm">
              Save Camera
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Create Staff Modal */}
      <ModalDialog
        open={staffModalOpen}
        onClose={() => setStaffModalOpen(false)}
        title="Add Farm Staff Account"
        subtitle="View-only pen monitoring access"
      >
        <form method="post" onSubmit={handleCreateStaff} className="space-y-4 text-sm">
          {staffFormError && <InlineNotice tone="error">{staffFormError}</InlineNotice>}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="mgr-staff-username" className="text-xs font-semibold text-muted">
              Generic Username <span aria-hidden="true">*</span>
            </label>
            <span className="text-xs text-muted">{t('users.usernameHint')}</span>
            <input
              id="mgr-staff-username"
              name="username"
              type="text"
              placeholder="staff01"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={newStaffUsername}
              onChange={(e) => setNewStaffUsername(e.target.value)}
              className="cs-input font-mono text-sm"
            />
          </div>

          <p className="rounded-[10px] border border-rule bg-ivory p-3 text-xs text-muted">
            A secure temporary password will be generated and shown once. The staff member must
            change it on first sign-in.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              className="cs-btn-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button type="submit" className="cs-btn-primary px-4 py-2 text-sm">
              Create Staff Account
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

export default ManagerPage;

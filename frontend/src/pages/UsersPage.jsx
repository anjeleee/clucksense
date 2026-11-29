import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  Plus,
  Edit2,
  KeyRound,
  UserX,
  UserCheck,
  Trash2,
  CheckCircle2,
  Lock,
  Send,
  Copy,
  Building2
} from 'lucide-react';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { ModalDialog } from '../components/ModalDialog.jsx';
import {
  PageHeader,
  StatusBadge,
  InlineNotice,
  LoadingCard
} from '../components/ui.jsx';
import { usePageMetadata } from '../hooks/usePageMetadata.js';
import { ROLE_LABELS } from '../constants/domain.js';
import { formatManilaDateTime } from '../utils/manilaTime.js';
import { t } from '../i18n/index.js';

const AUDIT_ACTION_LABELS = {
  user_created: 'Account created',
  user_disabled: 'Account disabled',
  user_enabled: 'Account enabled',
  password_reset: 'Password reset',
  password_changed: 'Password changed',
  user_data_deleted: 'Withdrawal data deleted',
  mobile_updated: 'Mobile updated',
  mobile_cleared: 'Mobile cleared',
  test_sms_sent: 'Test SMS sent',
  farm_created: 'Farm created',
  farm_updated: 'Farm updated'
};

export function UsersPage() {
  const { user, farms, isSuperAdmin, refreshFarms } = useAuth();
  const usersCaptionId = useId();
  const farmsCaptionId = useId();
  const auditCaptionId = useId();
  const tabRefs = useRef([]);

  usePageMetadata({
    title: 'Users & Accounts | CluckSense'
  });

  const [activeTab, setActiveTab] = useState('users');
  const [users, setUsers] = useState([]);
  const [managersCanCreateStaff, setManagersCanCreateStaff] = useState(
    Boolean(user?.managersCanCreateStaff)
  );
  const [auditLogs, setAuditLogs] = useState([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // One-time temporary password banner shown ONCE to the creator / admin
  const [tempPasswordInfo, setTempPasswordInfo] = useState(null);
  const [copiedTemp, setCopiedTemp] = useState(false);

  // Create Farm modal (super_admin only)
  const [farmModalOpen, setFarmModalOpen] = useState(false);
  const [editingFarm, setEditingFarm] = useState(null);
  const [farmForm, setFarmForm] = useState({
    name: '',
    locationLabel: '',
    smsDailyLimit: '20',
    smsEnabled: true,
    managersCanCreateStaff: false,
    active: true
  });
  const [farmFormError, setFarmFormError] = useState('');

  // Create Account modal (super_admin: manager/staff/super_admin; manager: staff only when enabled)
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [userForm, setUserForm] = useState({
    username: '',
    role: isSuperAdmin ? 'manager' : 'staff',
    farmId: farms[0]?.id || user?.farmId || '',
    mobileNumber: '',
    smsOptIn: false
  });
  const [userFormError, setUserFormError] = useState('');

  // Register Mobile Number + Send Test SMS modal (super_admin only)
  const [mobileTargetUser, setMobileTargetUser] = useState(null);
  const [replacementMobile, setReplacementMobile] = useState('');
  const [editOptIn, setEditOptIn] = useState(false);
  const [mobileFormError, setMobileFormError] = useState('');
  const [testSmsStatus, setTestSmsStatus] = useState('');
  const [sendingTestSms, setSendingTestSms] = useState(false);

  // Withdrawal "Delete all data for this account" modal (super_admin only)
  const [withdrawTargetUser, setWithdrawTargetUser] = useState(null);
  const [withdrawConfirmInput, setWithdrawConfirmInput] = useState('');
  const [withdrawError, setWithdrawError] = useState('');

  const adminTabs = [
    { id: 'users', label: `Users (${users.length})` },
    { id: 'farms', label: `Farms (${farms.length})` },
    { id: 'audit', label: `Audit Log (${auditLogs.length})` }
  ];

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/api/users');
      setUsers(res.users || []);
      if (!isSuperAdmin && typeof res.managersCanCreateStaff === 'boolean') {
        setManagersCanCreateStaff(res.managersCanCreateStaff);
      }
    } catch (err) {
      setError(err.message || 'Unable to load accounts.');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin]);

  const loadAuditLogs = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const res = await apiRequest('/api/audit-logs?limit=100');
      setAuditLogs(res.logs || []);
    } catch {
      setAuditLogs([]);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadUsers();
    if (isSuperAdmin) {
      loadAuditLogs();
    }
  }, [loadUsers, loadAuditLogs, isSuperAdmin]);

  function handleAdminTabKeyDown(event, index) {
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % adminTabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + adminTabs.length) % adminTabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = adminTabs.length - 1;

    if (nextIndex !== null) {
      event.preventDefault();
      setActiveTab(adminTabs[nextIndex].id);
      tabRefs.current[nextIndex]?.focus();
    }
  }

  function openAddFarm() {
    setEditingFarm(null);
    setFarmFormError('');
    setFarmForm({
      name: '',
      locationLabel: '',
      smsDailyLimit: '20',
      smsEnabled: true,
      managersCanCreateStaff: false,
      active: true
    });
    setFarmModalOpen(true);
  }

  function openEditFarm(farm) {
    setEditingFarm(farm);
    setFarmFormError('');
    setFarmForm({
      name: farm.name,
      locationLabel: farm.locationLabel,
      smsDailyLimit: String(farm.smsDailyLimit ?? 20),
      smsEnabled: farm.smsEnabled,
      managersCanCreateStaff: Boolean(farm.managersCanCreateStaff),
      active: farm.active
    });
    setFarmModalOpen(true);
  }

  async function handleSaveFarm(e) {
    e.preventDefault();
    setFarmFormError('');
    try {
      const payload = {
        name: farmForm.name.trim(),
        locationLabel: farmForm.locationLabel.trim(),
        smsDailyLimit: Number(farmForm.smsDailyLimit || 20),
        smsEnabled: farmForm.smsEnabled,
        managersCanCreateStaff: Boolean(farmForm.managersCanCreateStaff),
        active: farmForm.active
      };

      if (editingFarm) {
        await apiRequest(`/api/farms/${editingFarm.id}`, {
          method: 'PUT',
          body: payload
        });
        setNotice(`Updated farm ${payload.name}.`);
      } else {
        await apiRequest('/api/farms', {
          method: 'POST',
          body: payload
        });
        setNotice(`Created farm ${payload.name}.`);
      }

      setFarmModalOpen(false);
      await refreshFarms();
      await loadAuditLogs();
    } catch (err) {
      setFarmFormError(err.message || 'Unable to save farm.');
    }
  }

  function openCreateAccount(presetRole = null) {
    setUserFormError('');
    setUserForm({
      username: '',
      role: isSuperAdmin ? presetRole || 'staff' : 'staff',
      farmId: isSuperAdmin ? farms[0]?.id || '' : user?.farmId || '',
      mobileNumber: '',
      smsOptIn: false
    });
    setCreateUserOpen(true);
  }

  async function handleCreateAccount(e) {
    e.preventDefault();
    setUserFormError('');
    try {
      const body = {
        username: userForm.username.trim(),
        role: isSuperAdmin ? userForm.role : 'staff'
      };

      if (isSuperAdmin) {
        body.farmId = userForm.role === 'super_admin' ? null : userForm.farmId;
        if (userForm.mobileNumber.trim()) {
          body.mobileNumber = userForm.mobileNumber.trim();
          body.smsOptIn = Boolean(userForm.smsOptIn);
        }
      }

      const res = await apiRequest('/api/users', { method: 'POST', body });
      setCreateUserOpen(false);
      setCopiedTemp(false);
      setTempPasswordInfo({
        username: res.user.username,
        temporaryPassword: res.temporaryPassword,
        reason: 'Account created'
      });
      setNotice(
        res.user.mobileMasked
          ? `Created ${res.user.username} with masked mobile ${res.user.mobileMasked}.`
          : `Created account ${res.user.username}.`
      );
      await loadUsers();
      await loadAuditLogs();
    } catch (err) {
      setUserFormError(err.message || 'Unable to create account.');
    }
  }

  async function handleResetPassword(targetUser) {
    setError('');
    setNotice('');
    try {
      const res = await apiRequest(`/api/users/${targetUser.id}/reset-password`, {
        method: 'POST'
      });
      setCopiedTemp(false);
      setTempPasswordInfo({
        username: res.user.username,
        temporaryPassword: res.temporaryPassword,
        reason: 'Password reset'
      });
      setNotice(`Issued a new temporary password for ${res.user.username}.`);
      await loadUsers();
      await loadAuditLogs();
    } catch (err) {
      setError(err.message || 'Unable to reset password.');
    }
  }

  async function handleToggleDisableUser(targetUser) {
    setError('');
    setNotice('');
    try {
      const actionPath = targetUser.active ? 'disable' : 'enable';
      const res = await apiRequest(`/api/users/${targetUser.id}/${actionPath}`, {
        method: 'POST'
      });
      setNotice(
        res.user.active
          ? `Re-enabled account ${res.user.username}.`
          : `Disabled account ${res.user.username} and revoked active sessions.`
      );
      await loadUsers();
      await loadAuditLogs();
    } catch (err) {
      setError(err.message || 'Unable to update account status.');
    }
  }

  function openMobileModal(targetUser) {
    setMobileTargetUser(targetUser);
    setReplacementMobile('');
    setEditOptIn(Boolean(targetUser.smsOptIn));
    setMobileFormError('');
    setTestSmsStatus('');
  }

  async function handleSaveMobileSettings(e) {
    e.preventDefault();
    if (!mobileTargetUser) return;
    setMobileFormError('');
    setTestSmsStatus('');

    try {
      const body = {};
      if (replacementMobile.trim()) {
        body.mobileNumber = replacementMobile.trim();
        body.smsOptIn = Boolean(editOptIn);
      } else {
        body.smsOptIn = Boolean(editOptIn);
      }

      const res = await apiRequest(`/api/users/${mobileTargetUser.id}`, {
        method: 'PATCH',
        body
      });
      setReplacementMobile('');
      setMobileTargetUser(res.user);
      setEditOptIn(Boolean(res.user.smsOptIn));
      setNotice(
        `Updated ${res.user.username}: ${
          res.user.mobileMasked ? `masked number ${res.user.mobileMasked}` : 'no mobile number'
        }.`
      );
      await loadUsers();
      await loadAuditLogs();
    } catch (err) {
      setMobileFormError(err.message || 'Unable to save mobile number.');
    }
  }

  async function handleSendTestSms() {
    if (!mobileTargetUser) return;
    setSendingTestSms(true);
    setMobileFormError('');
    setTestSmsStatus('');
    try {
      const res = await apiRequest(`/api/users/${mobileTargetUser.id}/test-sms`, {
        method: 'POST'
      });
      setTestSmsStatus(res.message || `Test SMS dispatched to ${res.mobileMasked}.`);
      await loadAuditLogs();
    } catch (err) {
      setMobileFormError(err.message || 'Unable to send test SMS.');
    } finally {
      setSendingTestSms(false);
    }
  }

  async function handleClearMobile(targetUser) {
    setMobileFormError('');
    try {
      const res = await apiRequest(`/api/users/${targetUser.id}`, {
        method: 'PATCH',
        body: { mobileNumber: null }
      });
      setReplacementMobile('');
      setMobileTargetUser(res.user);
      setEditOptIn(false);
      setTestSmsStatus('');
      setNotice(`Cleared mobile number for ${targetUser.username} and turned off SMS opt-in.`);
      await loadUsers();
      await loadAuditLogs();
    } catch (err) {
      setMobileFormError(err.message || 'Unable to clear mobile number.');
    }
  }

  function openWithdrawModal(targetUser) {
    setWithdrawTargetUser(targetUser);
    setWithdrawConfirmInput('');
    setWithdrawError('');
  }

  async function handleWithdrawDelete(e) {
    e.preventDefault();
    if (!withdrawTargetUser) return;
    setWithdrawError('');
    try {
      await apiRequest(`/api/users/${withdrawTargetUser.id}/data`, {
        method: 'DELETE',
        body: { confirmUsername: withdrawConfirmInput.trim() }
      });
      setNotice(
        `Deleted all personal data for withdrawn account ${withdrawTargetUser.username}.`
      );
      setWithdrawTargetUser(null);
      setWithdrawConfirmInput('');
      await loadUsers();
      await loadAuditLogs();
    } catch (err) {
      setWithdrawError(err.message || 'Unable to delete account data.');
    }
  }

  async function handleCopyTempPassword() {
    if (!tempPasswordInfo?.temporaryPassword) return;
    try {
      await navigator.clipboard?.writeText(tempPasswordInfo.temporaryPassword);
      setCopiedTemp(true);
    } catch {
      setCopiedTemp(false);
    }
  }

  const displayedUsers =
    isSuperAdmin && roleFilter ? users.filter((u) => u.role === roleFilter) : users;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="06 // ADMINISTRATION & GOVERNANCE"
        title={t('users.title')}
        subtitle={isSuperAdmin ? t('users.superAdminSubtitle') : t('users.managerSubtitle')}
      />

      {/* Super Admin Section Tabs */}
      {isSuperAdmin && (
        <div
          role="tablist"
          aria-label="Account administration sections"
          className="flex flex-wrap items-center gap-2"
        >
          {adminTabs.map((tab, idx) => {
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
                onKeyDown={(e) => handleAdminTabKeyDown(e, idx)}
                className="cs-tab-pill flex-none px-3.5 py-2 font-mono text-xs font-semibold whitespace-nowrap"
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* One-Time Temporary Password Reveal Card */}
      {tempPasswordInfo && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[14px] border border-forest bg-sageSoft p-4 text-sm text-charcoal shadow-card space-y-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-bold text-charcoal">
                {tempPasswordInfo.reason} for{' '}
                <code className="font-mono text-forest">{tempPasswordInfo.username}</code>
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Shown once only. Share this temporary password securely; the user must change it on
                first sign-in.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTempPasswordInfo(null)}
              className="cs-btn-secondary px-3 py-1.5 text-xs"
            >
              Dismiss
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded-[10px] border border-rule bg-card px-3.5 py-2 font-mono text-base font-semibold text-charcoal">
              {tempPasswordInfo.temporaryPassword}
            </code>
            <button
              type="button"
              onClick={handleCopyTempPassword}
              className="cs-btn-secondary px-3.5 py-2 text-xs"
            >
              <Copy className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
              <span>{copiedTemp ? 'Copied' : 'Copy temporary password'}</span>
            </button>
          </div>
        </div>
      )}

      {notice && <InlineNotice tone="success">{notice}</InlineNotice>}
      {error && <InlineNotice tone="error">{error}</InlineNotice>}

      {/* TAB 1: USERS */}
      {(!isSuperAdmin || activeTab === 'users') && (
        <section aria-label="User accounts" className="space-y-4">
          {/* Manager permission banner when farms.managers_can_create_staff is FALSE */}
          {!isSuperAdmin && !managersCanCreateStaff && (
            <InlineNotice tone="info">{t('users.managerCreationDisabled')}</InlineNotice>
          )}

          {/* Action Bar */}
          <div className="cs-card flex flex-wrap items-center justify-between gap-3 p-4">
            <p className="text-xs leading-relaxed text-muted">
              {isSuperAdmin
                ? t('users.maskedNotice')
                : 'Managers view only their own farm staff and never see mobile numbers or SMS opt-in status.'}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              {isSuperAdmin && (
                <>
                  <label htmlFor="users-role-filter" className="visually-hidden">
                    Filter by role
                  </label>
                  <select
                    id="users-role-filter"
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="cs-input w-auto min-h-[44px] py-2 text-xs font-semibold"
                  >
                    <option value="">All roles</option>
                    <option value="manager">Managers only</option>
                    <option value="staff">Staff only</option>
                    <option value="super_admin">Researchers</option>
                  </select>

                  <button
                    type="button"
                    onClick={openAddFarm}
                    className="cs-btn-secondary px-3.5 py-2 text-xs"
                  >
                    Create farm
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateAccount('manager')}
                    className="cs-btn-primary px-3.5 py-2 text-xs"
                  >
                    Create manager
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateAccount('staff')}
                    className="cs-btn-secondary border-forest px-3.5 py-2 text-xs"
                  >
                    Create staff
                  </button>
                </>
              )}

              {!isSuperAdmin && managersCanCreateStaff && (
                <button
                  type="button"
                  onClick={() => openCreateAccount('staff')}
                  className="cs-btn-primary px-4 py-2 text-sm"
                >
                  Create staff
                </button>
              )}
            </div>
          </div>

          {loading ? (
            <LoadingCard message="Loading accounts..." />
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby={usersCaptionId}
              className="cs-card cs-table-wrapper"
            >
              <table
                className="cs-table text-left text-sm"
                style={{
                  '--label-2': '"Role"',
                  '--label-3': '"Status"',
                  '--label-4': isSuperAdmin ? '"Masked mobile"' : '"Created (PHT)"',
                  '--label-5': '"Actions"'
                }}
              >
                <caption
                  id={usersCaptionId}
                  className="border-b border-rule px-4 py-3 text-left text-xs font-semibold text-muted"
                >
                  Showing <span className="font-mono text-charcoal">{displayedUsers.length}</span> account(s)
                </caption>
                <thead className="bg-ivory text-xs font-bold text-muted">
                  <tr>
                    <th scope="col" className="px-4 py-3">Username</th>
                    <th scope="col" className="px-4 py-3">Role &amp; Farm</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                    {isSuperAdmin ? (
                      <th scope="col" className="px-4 py-3">Masked Mobile &amp; SMS</th>
                    ) : (
                      <th scope="col" className="px-4 py-3">Created (PHT)</th>
                    )}
                    <th scope="col" className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {displayedUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-ivory/60">
                      <th
                        scope="row"
                        className="px-4 py-3.5 font-mono text-sm font-semibold text-charcoal"
                      >
                        {u.username}
                      </th>
                      <td className="px-4 py-3.5 text-xs">
                        <span className="block font-semibold text-charcoal">
                          {ROLE_LABELS[u.role] || u.role}
                        </span>
                        <span className="block text-muted">
                          {u.farmName || 'Research team (all farms)'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          <StatusBadge
                            tone={u.active ? 'ok' : 'warning'}
                            icon={u.active ? CheckCircle2 : UserX}
                          >
                            {u.active ? 'Active' : 'Disabled'}
                          </StatusBadge>
                          {u.mustChangePassword && (
                            <StatusBadge tone="info">Temp password</StatusBadge>
                          )}
                          {u.lockedUntil && (
                            <StatusBadge tone="warning">Locked 15m</StatusBadge>
                          )}
                        </div>
                      </td>

                      {isSuperAdmin ? (
                        <td className="px-4 py-3.5 text-xs">
                          <span className="block font-mono font-medium text-charcoal">
                            {u.mobileMasked || 'Not registered'}
                          </span>
                          <span className="text-muted">
                            {u.smsOptIn ? 'SMS opt-in enabled' : 'SMS opt-out'}
                          </span>
                        </td>
                      ) : (
                        <td className="px-4 py-3.5 font-mono text-xs text-muted">
                          {formatManilaDateTime(u.createdAt)}
                        </td>
                      )}

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleResetPassword(u)}
                            className="cs-btn-secondary px-2.5 py-1.5 text-xs"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                            <span>Reset password</span>
                          </button>

                          {isSuperAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openMobileModal(u)}
                                className="cs-btn-secondary px-2.5 py-1.5 text-xs"
                              >
                                <Edit2 className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                                <span>Register mobile</span>
                              </button>

                              {u.id !== user?.id && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleDisableUser(u)}
                                    className="cs-btn-secondary px-2.5 py-1.5 text-xs"
                                  >
                                    {u.active ? (
                                      <>
                                        <UserX className="h-3.5 w-3.5 text-warningText" aria-hidden="true" />
                                        <span>Disable</span>
                                      </>
                                    ) : (
                                      <>
                                        <UserCheck className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                                        <span>Enable</span>
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    aria-label={`Delete all data for ${u.username}`}
                                    onClick={() => openWithdrawModal(u)}
                                    className="inline-flex items-center gap-1 rounded-[10px] border border-warningBorder bg-warningTint px-2.5 py-1.5 text-xs font-semibold text-charcoal hover:opacity-90"
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-warningText" aria-hidden="true" />
                                    <span>Delete all data</span>
                                  </button>
                                </>
                              )}
                            </>
                          )}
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

      {/* TAB 2: FARMS (super_admin only) */}
      {isSuperAdmin && activeTab === 'farms' && (
        <section aria-label="Farms management" className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openAddFarm}
              className="cs-btn-primary px-4 py-2.5 text-sm"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create farm</span>
            </button>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-labelledby={farmsCaptionId}
            className="cs-card cs-table-wrapper"
          >
            <table
              className="cs-table text-left text-sm"
              style={{
                '--label-2': '"Location"',
                '--label-3': '"Manager staff creation"',
                '--label-4': '"Daily SMS cap"',
                '--label-5': '"Actions"'
              }}
            >
              <caption
                id={farmsCaptionId}
                className="border-b border-rule px-4 py-3 text-left text-xs font-semibold text-muted"
              >
                Enrolled farms (<span className="font-mono text-charcoal">{farms.length}</span>)
              </caption>
              <thead className="bg-ivory text-xs font-bold text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3">Farm Name</th>
                  <th scope="col" className="px-4 py-3">Location</th>
                  <th scope="col" className="px-4 py-3">Managers Can Create Staff</th>
                  <th scope="col" className="px-4 py-3">Daily SMS Cap</th>
                  <th scope="col" className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {farms.map((farm) => (
                  <tr key={farm.id} className="hover:bg-ivory/60">
                    <th scope="row" className="px-4 py-3.5 font-semibold text-charcoal">
                      {farm.name}
                    </th>
                    <td className="px-4 py-3.5 text-xs text-muted">{farm.locationLabel}</td>
                    <td className="px-4 py-3.5">
                      <StatusBadge tone={farm.managersCanCreateStaff ? 'ok' : 'neutral'}>
                        {farm.managersCanCreateStaff ? 'Enabled' : 'Disabled (pilot default)'}
                      </StatusBadge>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-charcoal">
                      {farm.smsDailyLimit} / day
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => openEditFarm(farm)}
                        className="cs-btn-secondary px-3 py-1.5 text-xs"
                      >
                        <Edit2 className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                        <span>Edit settings</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: AUDIT LOG (super_admin only) */}
      {isSuperAdmin && activeTab === 'audit' && (
        <section aria-label="Account audit log" className="space-y-4">
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={auditCaptionId}
            className="cs-card cs-table-wrapper"
          >
            <table
              className="cs-table text-left text-sm"
              style={{
                '--label-2': '"Actor"',
                '--label-3': '"Action"',
                '--label-4': '"Target"',
                '--label-5': '"Farm"'
              }}
            >
              <caption
                id={auditCaptionId}
                className="border-b border-rule px-4 py-3 text-left text-xs font-semibold text-muted"
              >
                Account &amp; farm audit log (
                <span className="font-mono text-charcoal">{auditLogs.length}</span> entries, Asia/Manila)
              </caption>
              <thead className="bg-ivory text-xs font-bold text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3">When (PHT)</th>
                  <th scope="col" className="px-4 py-3">Performed By</th>
                  <th scope="col" className="px-4 py-3">Action</th>
                  <th scope="col" className="px-4 py-3">Target Account / Farm</th>
                  <th scope="col" className="px-4 py-3">Farm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-muted">
                      No audit events recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-ivory/60">
                      <th
                        scope="row"
                        className="px-4 py-3.5 whitespace-nowrap font-mono text-xs text-charcoal"
                      >
                        {log.createdAtManila || formatManilaDateTime(log.createdAt)}
                      </th>
                      <td className="px-4 py-3.5 font-mono text-xs text-charcoal">
                        {log.actorUsername}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-semibold text-charcoal">
                        {AUDIT_ACTION_LABELS[log.action] || log.action}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-charcoal">
                        {log.targetUsername}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-muted">{log.farmName || 'Global'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Create / Edit Farm Modal (super_admin only) */}
      <ModalDialog
        open={farmModalOpen}
        onClose={() => setFarmModalOpen(false)}
        title={editingFarm ? 'Edit Farm Settings' : 'Create Broiler Farm'}
        subtitle="Multi-farm isolation and SMS guardrails"
      >
        <form method="post" onSubmit={handleSaveFarm} className="space-y-4 text-sm">
          {farmFormError && <InlineNotice tone="error">{farmFormError}</InlineNotice>}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="u-farm-name" className="text-xs font-semibold text-muted">
              Farm Name <span aria-hidden="true">*</span>
            </label>
            <input
              id="u-farm-name"
              type="text"
              required
              value={farmForm.name}
              onChange={(e) => setFarmForm((s) => ({ ...s, name: e.target.value }))}
              className="cs-input text-sm"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="u-farm-loc" className="text-xs font-semibold text-muted">
              Location Label <span aria-hidden="true">*</span>
            </label>
            <input
              id="u-farm-loc"
              type="text"
              required
              value={farmForm.locationLabel}
              onChange={(e) => setFarmForm((s) => ({ ...s, locationLabel: e.target.value }))}
              className="cs-input text-sm"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="u-farm-sms-limit" className="text-xs font-semibold text-muted">
              Daily SMS Limit
            </label>
            <input
              id="u-farm-sms-limit"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={farmForm.smsDailyLimit}
              onChange={(e) => setFarmForm((s) => ({ ...s, smsDailyLimit: e.target.value }))}
              className="cs-input font-mono text-sm"
            />
          </div>

          <div className="space-y-2.5 border-t border-rule pt-3">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-charcoal">
              <input
                type="checkbox"
                checked={farmForm.managersCanCreateStaff}
                onChange={(e) =>
                  setFarmForm((s) => ({ ...s, managersCanCreateStaff: e.target.checked }))
                }
                className="h-5 w-5"
              />
              <span>Allow farm managers to create staff accounts</span>
            </label>
            <p className="text-xs text-muted">
              Default is off so only researchers create accounts during the pilot.
            </p>

            <label className="flex items-center gap-2.5 text-sm font-semibold text-charcoal">
              <input
                type="checkbox"
                checked={farmForm.smsEnabled}
                onChange={(e) => setFarmForm((s) => ({ ...s, smsEnabled: e.target.checked }))}
                className="h-5 w-5"
              />
              <span>SMS alerts enabled</span>
            </label>

            <label className="flex items-center gap-2.5 text-sm font-semibold text-charcoal">
              <input
                type="checkbox"
                checked={farmForm.active}
                onChange={(e) => setFarmForm((s) => ({ ...s, active: e.target.checked }))}
                className="h-5 w-5"
              />
              <span>Farm active</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFarmModalOpen(false)}
              className="cs-btn-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button type="submit" className="cs-btn-primary px-4 py-2 text-sm">
              Save Farm
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Create User Account Modal */}
      <ModalDialog
        open={createUserOpen}
        onClose={() => setCreateUserOpen(false)}
        title={isSuperAdmin ? 'Create Account' : 'Create Farm Staff Account'}
        subtitle="One-time temporary password generated automatically"
      >
        <form method="post" onSubmit={handleCreateAccount} className="space-y-4 text-sm">
          {userFormError && <InlineNotice tone="error">{userFormError}</InlineNotice>}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="u-new-username" className="text-xs font-semibold text-muted">
              Generic Username <span aria-hidden="true">*</span>
            </label>
            <span id="u-username-hint" className="text-xs text-muted">
              {t('users.usernameHint')}
            </span>
            <input
              id="u-new-username"
              type="text"
              placeholder="staff01"
              aria-describedby="u-username-hint"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              value={userForm.username}
              onChange={(e) => setUserForm((s) => ({ ...s, username: e.target.value }))}
              className="cs-input font-mono text-sm"
            />
          </div>

          {isSuperAdmin && (
            <>
              <fieldset className="space-y-2">
                <legend className="text-xs font-semibold text-muted">Role</legend>
                <div className="flex flex-wrap gap-3">
                  {[
                    { value: 'manager', label: 'Farm Manager' },
                    { value: 'staff', label: 'Farm Staff (View-only)' },
                    { value: 'super_admin', label: 'Super Admin (No farm)' }
                  ].map((opt) => (
                    <label
                      key={opt.value}
                      className="inline-flex items-center gap-2 text-xs font-semibold text-charcoal"
                    >
                      <input
                        type="radio"
                        name="createRole"
                        value={opt.value}
                        checked={userForm.role === opt.value}
                        onChange={() => setUserForm((s) => ({ ...s, role: opt.value }))}
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {userForm.role !== 'super_admin' && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="u-new-farm" className="text-xs font-semibold text-muted">
                    Assigned Farm <span aria-hidden="true">*</span>
                  </label>
                  <select
                    id="u-new-farm"
                    required
                    value={userForm.farmId}
                    onChange={(e) => setUserForm((s) => ({ ...s, farmId: e.target.value }))}
                    className="cs-input text-sm"
                  >
                    {farms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label htmlFor="u-new-mobile" className="text-xs font-semibold text-muted">
                  Mobile Number (Optional, stored encrypted and shown masked)
                </label>
                <input
                  id="u-new-mobile"
                  type="tel"
                  autoComplete="off"
                  value={userForm.mobileNumber}
                  onChange={(e) => setUserForm((s) => ({ ...s, mobileNumber: e.target.value }))}
                  className="cs-input font-mono text-sm"
                />
              </div>

              {userForm.mobileNumber.trim() && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-charcoal">
                  <input
                    type="checkbox"
                    checked={userForm.smsOptIn}
                    onChange={(e) => setUserForm((s) => ({ ...s, smsOptIn: e.target.checked }))}
                    className="h-5 w-5"
                  />
                  <span>Opt in to SMS alert notifications</span>
                </label>
              )}
            </>
          )}

          <p className="rounded-[10px] border border-rule bg-ivory p-3 text-xs text-muted">
            A 14-character temporary password will be generated and displayed once. The user must
            set their own password (at least 10 characters) on first sign-in.
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateUserOpen(false)}
              className="cs-btn-secondary px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button type="submit" className="cs-btn-primary px-4 py-2 text-sm">
              Generate Password &amp; Create
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Register Mobile Number & Send Test SMS Modal (super_admin only) */}
      <ModalDialog
        open={Boolean(mobileTargetUser)}
        onClose={() => setMobileTargetUser(null)}
        title="Register Mobile Number"
        subtitle="Encrypted at rest with AES-256-GCM"
      >
        {mobileTargetUser && (
          <form method="post" onSubmit={handleSaveMobileSettings} className="space-y-4 text-sm">
            {mobileFormError && <InlineNotice tone="error">{mobileFormError}</InlineNotice>}
            {testSmsStatus && <InlineNotice tone="success">{testSmsStatus}</InlineNotice>}

            <div className="rounded-[10px] border border-rule bg-ivory p-3.5 text-xs">
              <p className="font-semibold text-charcoal">
                Account: <code className="font-mono text-forest">{mobileTargetUser.username}</code>
              </p>
              <p className="mt-1 text-muted">
                Saved masked number:{' '}
                <strong className="font-mono text-charcoal">
                  {mobileTargetUser.mobileMasked || 'None registered'}
                </strong>
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="u-replace-mobile" className="text-xs font-semibold text-muted">
                Register or Replace Mobile Number (write-only)
              </label>
              <input
                id="u-replace-mobile"
                type="tel"
                autoComplete="off"
                placeholder="09171234523"
                value={replacementMobile}
                onChange={(e) => setReplacementMobile(e.target.value)}
                className="cs-input font-mono text-sm"
              />
              <span className="text-xs text-muted">
                Encrypted with AES-256-GCM at rest and shown masked after saving (e.g. 0917*****23).
              </span>
            </div>

            <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-charcoal">
              <input
                type="checkbox"
                checked={editOptIn}
                onChange={(e) => setEditOptIn(e.target.checked)}
                className="h-5 w-5"
              />
              <span>SMS alert opt-in enabled</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
              <div className="flex flex-wrap gap-2">
                {mobileTargetUser.mobileMasked && (
                  <>
                    <button
                      type="button"
                      disabled={sendingTestSms}
                      onClick={handleSendTestSms}
                      className="inline-flex items-center gap-1.5 rounded-[10px] border border-rule bg-sage px-3 py-2 text-xs font-semibold text-charcoal hover:opacity-90 disabled:opacity-60"
                    >
                      <Send className="h-3.5 w-3.5 text-forest" aria-hidden="true" />
                      <span>{sendingTestSms ? 'Sending...' : 'Send test SMS'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClearMobile(mobileTargetUser)}
                      className="inline-flex items-center rounded-[10px] border border-warningBorder bg-warningTint px-3 py-2 text-xs font-semibold text-charcoal hover:opacity-90"
                    >
                      Clear number
                    </button>
                  </>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMobileTargetUser(null)}
                  className="cs-btn-secondary px-4 py-2 text-sm"
                >
                  Close
                </button>
                <button type="submit" className="cs-btn-primary px-4 py-2 text-sm">
                  Save Number
                </button>
              </div>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Withdrawal "Delete all data for this account" Confirmation Modal */}
      <ModalDialog
        open={Boolean(withdrawTargetUser)}
        onClose={() => setWithdrawTargetUser(null)}
        title="Delete All Data for This Account"
        subtitle="Permanent participant withdrawal action"
      >
        {withdrawTargetUser && (
          <form method="post" onSubmit={handleWithdrawDelete} className="space-y-4 text-sm">
            {withdrawError && <InlineNotice tone="error">{withdrawError}</InlineNotice>}

            <p className="rounded-[10px] border border-warningBorder bg-warningTint p-3.5 text-xs leading-relaxed text-charcoal">
              Use this action only for participant withdrawal requests. It permanently removes the
              account, mobile number, duty assignments, sessions, and SMS queue entries for{' '}
              <strong className="font-mono">{withdrawTargetUser.username}</strong>. For routine
              offboarding, use Disable instead.
            </p>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="u-withdraw-confirm" className="text-xs font-semibold text-muted">
                Type <code className="font-mono font-semibold text-charcoal">{withdrawTargetUser.username}</code> to
                confirm permanent deletion
              </label>
              <input
                id="u-withdraw-confirm"
                type="text"
                autoComplete="off"
                required
                value={withdrawConfirmInput}
                onChange={(e) => setWithdrawConfirmInput(e.target.value)}
                className="cs-input font-mono text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWithdrawTargetUser(null)}
                className="cs-btn-secondary px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded-[10px] border border-warningBorder bg-warningTint px-4 py-2 text-sm font-semibold text-charcoal hover:opacity-90"
              >
                Delete All Account Data
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}

export default UsersPage;

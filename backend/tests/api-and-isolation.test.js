import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { io as createClientSocket } from 'socket.io-client';
import { newDb, DataType } from 'pg-mem';
import { setPool, query } from '../src/config/db.js';
import { createApp } from '../src/app.js';
import { initSocketServer } from '../src/realtime/socket.js';
import { seedDatabase } from '../scripts/seed.js';
import { createSuperAdminAccount } from '../scripts/create-superadmin.js';
import * as smsService from '../src/services/smsService.js';
import { recordAuditLog } from '../src/services/auditService.js';
import { purgeExpiredCameraCounts } from '../src/services/retentionService.js';
import { runSmsPurgeScript } from '../scripts/sms-purge.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function stripPgOnlyClauses(sql) {
  return sql
    .replace(/CREATE EXTENSION[^;]+;/gi, '')
    .replace(/ALTER TABLE\s+[a-z_]+\s+ENABLE ROW LEVEL SECURITY;/gi, '')
    .replace(/REVOKE ALL[^;]+;/gi, '')
    .replace(/DO \$\$[\s\S]*?\$\$;/gi, '');
}

async function setupInMemoryDatabase() {
  const db = newDb({ autoCreateForeignKeyIndices: true });

  db.public.registerFunction({
    name: 'gen_random_uuid',
    returns: DataType.uuid,
    implementation: () => crypto.randomUUID(),
    impure: true
  });

  const sql001 = await fs.readFile(
    path.resolve(__dirname, '../migrations/001_initial_schema.sql'),
    'utf8'
  );
  const sql003 = await fs.readFile(
    path.resolve(__dirname, '../migrations/003_accounts_sessions_audit.sql'),
    'utf8'
  );
  const sql004 = await fs.readFile(
    path.resolve(__dirname, '../migrations/004_schema_hardening_and_retention.sql'),
    'utf8'
  );
  const sql005 = await fs.readFile(
    path.resolve(__dirname, '../migrations/005_alert_checks_and_snapshots.sql'),
    'utf8'
  );

  // pg-mem does not unregister unnamed inline column FK hooks when a later migration runs
  // ALTER TABLE alerts DROP COLUMN acknowledged_by; strip only that inline FK before 004 drops it.
  const pgMemSql001 = stripPgOnlyClauses(sql001).replace(
    /acknowledged_by\s+UUID\s+REFERENCES\s+users\(id\)\s+ON\s+DELETE\s+SET\s+NULL/i,
    'acknowledged_by UUID'
  );

  db.public.none(pgMemSql001);
  db.public.none(stripPgOnlyClauses(sql003));
  db.public.none(stripPgOnlyClauses(sql004));
  db.public.none(stripPgOnlyClauses(sql005));

  const { Pool } = db.adapters.createPg();
  const pool = new Pool();
  setPool(pool);
  return pool;
}

describe('Express API endpoints, RBAC, account governance, rotating sessions, farm scoping, and ML/Socket.IO flow', () => {
  let server;
  let baseUrl;
  let app;
  let testPool;

  let superAdminToken;
  let lagunaManagerToken;
  let lagunaStaffToken;
  let lagunaStaff3Token;
  let batangasManagerToken;

  let lagunaFarmId;
  let batangasFarmId;
  let lagunaCameraId;
  let batangasCameraId;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-only-clucksense-jwt-secret-min-32-chars-long';
    process.env.ENCRYPTION_KEY =
      '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.ML_SERVICE_API_KEY = 'test-only-ml-service-shared-key';

    testPool = await setupInMemoryDatabase();
    await seedDatabase(testPool, { countMinutes: 15 });

    const farms = await testPool.query('SELECT id, name FROM farms ORDER BY name ASC');
    batangasFarmId = farms.rows.find((f) => f.name.includes('Batangas')).id;
    lagunaFarmId = farms.rows.find((f) => f.name.includes('Laguna')).id;

    const lagunaCams = await testPool.query('SELECT id FROM cameras WHERE farm_id = $1', [
      lagunaFarmId
    ]);
    lagunaCameraId = lagunaCams.rows[0].id;

    const batangasCams = await testPool.query('SELECT id FROM cameras WHERE farm_id = $1', [
      batangasFarmId
    ]);
    batangasCameraId = batangasCams.rows[0].id;

    app = createApp();
    server = http.createServer(app);
    initSocketServer(server);

    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Login uses username & password (+ optional staySignedIn) ONLY
    await request(app)
      .post('/api/auth/login')
      .send({ username: 'researcher_admin', password: 'CluckSense!2026', extraField: 'nope' })
      .expect(400);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'researcher_admin', password: 'CluckSense!2026' })
      .expect(200);
    superAdminToken = adminLogin.body.token;
    expect(adminLogin.body.user.role).toBe('super_admin');
    expect(adminLogin.body.user.farmId).toBeNull();
    // Default staySignedIn is false for super_admin, and capped at 12h
    expect(adminLogin.body.session.staySignedIn).toBe(false);

    const lagunaMgrLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'laguna_manager', password: 'CluckSense!2026' })
      .expect(200);
    lagunaManagerToken = lagunaMgrLogin.body.token;
    expect(lagunaMgrLogin.body.user.mobileMasked).toBeUndefined();
    expect(lagunaMgrLogin.body.user.managersCanCreateStaff).toBe(false);
    expect(lagunaMgrLogin.body.session.staySignedIn).toBe(false);

    const lagunaStaffLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'laguna_staff_1', password: 'CluckSense!2026' })
      .expect(200);
    lagunaStaffToken = lagunaStaffLogin.body.token;
    // Default staySignedIn is true (7 days) for staff
    expect(lagunaStaffLogin.body.session.staySignedIn).toBe(true);

    const lagunaStaff3Login = await request(app)
      .post('/api/auth/login')
      .send({ username: 'laguna_staff_3', password: 'CluckSense!2026' })
      .expect(200);
    lagunaStaff3Token = lagunaStaff3Login.body.token;

    const batangasMgrLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'batangas_manager', password: 'CluckSense!2026' })
      .expect(200);
    batangasManagerToken = batangasMgrLogin.body.token;
  });

  afterAll(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('creates a super_admin via CLI helper with 10-char password enforcement', async () => {
    await expect(
      createSuperAdminAccount(testPool, { username: 'researcher02', password: 'short9' })
    ).rejects.toThrow(/at least 10 characters/i);

    const created = await createSuperAdminAccount(testPool, {
      username: 'researcher02',
      password: 'Researcher!2026'
    });
    expect(created.role).toBe('super_admin');
    expect(created.farm_id).toBeNull();
  });

  it('restricts farms CRUD and managers_can_create_staff toggle strictly to super_admin', async () => {
    await request(app)
      .get('/api/farms')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(403);

    await request(app)
      .post('/api/farms')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .send({ name: 'Unauthorized Farm', locationLabel: 'Nowhere' })
      .expect(403);

    const createRes = await request(app)
      .post('/api/farms')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Bulacan Trial Farm', locationLabel: 'Malolos, Bulacan', smsDailyLimit: 25 })
      .expect(201);
    const createdFarmId = createRes.body.farm.id;
    expect(createRes.body.farm.smsDailyLimit).toBe(25);
    expect(createRes.body.farm.managersCanCreateStaff).toBe(false);

    const updateRes = await request(app)
      .put(`/api/farms/${createdFarmId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Bulacan Updated Farm', smsDailyLimit: 30, managersCanCreateStaff: true })
      .expect(200);
    expect(updateRes.body.farm.name).toBe('Bulacan Updated Farm');
    expect(updateRes.body.farm.managersCanCreateStaff).toBe(true);

    await request(app)
      .delete(`/api/farms/${createdFarmId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
  });

  it('enforces managers_can_create_staff, generated temp passwords, forced first-login change, lockout, disable, withdrawal delete, test SMS, and audit logs', async () => {
    // 1. Manager sees ONLY own farm's staff and NEVER sees mobile numbers or smsOptIn
    const mgrUsersRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(mgrUsersRes.body.managersCanCreateStaff).toBe(false);
    expect(mgrUsersRes.body.users.every((u) => u.farmId === lagunaFarmId && u.role === 'staff')).toBe(
      true
    );
    expect(JSON.stringify(mgrUsersRes.body)).not.toContain('mobileMasked');
    expect(JSON.stringify(mgrUsersRes.body)).not.toContain('smsOptIn');
    expect(JSON.stringify(mgrUsersRes.body)).not.toContain('09182345611');

    // 2. Manager CANNOT create staff while farms.managers_can_create_staff = FALSE (default)
    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .send({ username: 'staff_blocked_pilot' })
      .expect(403);

    // 3. super_admin turns on managers_can_create_staff for Laguna farm
    await request(app)
      .patch(`/api/farms/${lagunaFarmId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ managersCanCreateStaff: true })
      .expect(200);

    // Manager STILL cannot set mobileNumber/smsOptIn or create a manager
    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .send({ username: 'mgr_bad_mobile', role: 'staff', mobileNumber: '09171112233' })
      .expect(403);

    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .send({ username: 'mgr_bad_role', role: 'manager' })
      .expect(403);

    // Manager CAN now create staff for own farm -> receives generated temporaryPassword ONCE
    const createdByMgr = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .send({ username: 'staff09' })
      .expect(201);
    const staff09Id = createdByMgr.body.user.id;
    const tempPassword = createdByMgr.body.temporaryPassword;
    expect(typeof tempPassword).toBe('string');
    expect(tempPassword.length).toBeGreaterThanOrEqual(10);
    expect(createdByMgr.body.user.mustChangePassword).toBe(true);
    expect(createdByMgr.body.user.farmId).toBe(lagunaFarmId);

    // 4. First login with temporary password -> mustChangePassword blocks regular APIs until changed
    const firstLogin = await request(app)
      .post('/api/auth/login')
      .send({ username: 'staff09', password: tempPassword })
      .expect(200);
    expect(firstLogin.body.user.mustChangePassword).toBe(true);
    const pendingToken = firstLogin.body.token;

    await request(app)
      .get('/api/alerts')
      .set('Authorization', `Bearer ${pendingToken}`)
      .expect(403);

    // Short (<10 chars) new password rejected
    await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${pendingToken}`)
      .send({ currentPassword: tempPassword, newPassword: 'short99' })
      .expect(400);

    // Valid >=10 char password succeeds and unlocks workspace
    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${pendingToken}`)
      .send({ currentPassword: tempPassword, newPassword: 'MyNewSecurePass2026!' })
      .expect(200);
    expect(changed.body.user.mustChangePassword).toBe(false);

    await request(app)
      .get('/api/alerts')
      .set('Authorization', `Bearer ${changed.body.token}`)
      .expect(200);

    // 5. 5 consecutive failed logins lock the account for 15 minutes (423)
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await request(app)
        .post('/api/auth/login')
        .send({ username: 'staff09', password: 'WrongPassword999' })
        .expect(401);
    }
    await request(app)
      .post('/api/auth/login')
      .send({ username: 'staff09', password: 'WrongPassword999' })
      .expect(423);

    // Even correct password is rejected while locked
    await request(app)
      .post('/api/auth/login')
      .send({ username: 'staff09', password: 'MyNewSecurePass2026!' })
      .expect(423);

    // 6. Admin reset password unlocks the account and issues a fresh temporary password
    const resetRes = await request(app)
      .post(`/api/users/${staff09Id}/reset-password`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(resetRes.body.temporaryPassword.length).toBeGreaterThanOrEqual(10);
    expect(resetRes.body.user.mustChangePassword).toBe(true);
    expect(resetRes.body.user.lockedUntil).toBeNull();

    // 7. super_admin registers mobile, runs Send Test SMS (masked only), and clears mobile
    const setByAdmin = await request(app)
      .patch(`/api/users/${staff09Id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ mobileNumber: '09178889923', smsOptIn: true })
      .expect(200);
    expect(setByAdmin.body.user.mobileMasked).toBe('0917*****23');
    expect(JSON.stringify(setByAdmin.body)).not.toContain('09178889923');

    const testSmsRes = await request(app)
      .post(`/api/users/${staff09Id}/test-sms`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(testSmsRes.body.mobileMasked).toBe('0917*****23');
    expect(JSON.stringify(testSmsRes.body)).not.toContain('09178889923');

    // Manager cannot call test-sms
    await request(app)
      .post(`/api/users/${staff09Id}/test-sms`)
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(403);

    const clearedByAdmin = await request(app)
      .patch(`/api/users/${staff09Id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ mobileNumber: null })
      .expect(200);
    expect(clearedByAdmin.body.user.mobileMasked).toBeNull();
    expect(clearedByAdmin.body.user.smsOptIn).toBe(false);

    // 8. Disable (not direct DELETE) + withdrawal delete
    await request(app)
      .delete(`/api/users/${staff09Id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(405);

    const disabledRes = await request(app)
      .post(`/api/users/${staff09Id}/disable`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(disabledRes.body.user.active).toBe(false);

    await request(app)
      .post('/api/auth/login')
      .send({ username: 'staff09', password: resetRes.body.temporaryPassword })
      .expect(403);

    // Withdrawal delete requires matching confirmUsername
    await request(app)
      .delete(`/api/users/${staff09Id}/data`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ confirmUsername: 'wrong_name' })
      .expect(400);

    await request(app)
      .delete(`/api/users/${staff09Id}/data`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ confirmUsername: 'staff09' })
      .expect(200);

    // 9. Audit log is strictly super_admin only and captured all account actions
    await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(403);

    const auditRes = await request(app)
      .get('/api/audit-logs')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    const actions = auditRes.body.logs.map((l) => l.action);
    expect(actions).toContain('user_created');
    expect(actions).toContain('password_reset');
    expect(actions).toContain('user_disabled');
    expect(actions).toContain('test_sms_sent');
    expect(actions).toContain('user_data_deleted');

    // Reset Laguna farm back to default false
    await request(app)
      .patch(`/api/farms/${lagunaFarmId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ managersCanCreateStaff: false })
      .expect(200);
  });

  it('issues httpOnly refresh cookies, rotates them on /api/auth/refresh, revokes on reuse, and enforces 12h cap for super_admin', async () => {
    const staffAgent = request.agent(app);
    const loginRes = await staffAgent
      .post('/api/auth/login')
      .send({ username: 'laguna_staff_1', password: 'CluckSense!2026', staySignedIn: true })
      .expect(200);

    const initialCookies = loginRes.headers['set-cookie'] || [];
    const initialRefreshCookie = initialCookies.find((c) => c.startsWith('clucksense_refresh='));
    expect(initialRefreshCookie).toBeTruthy();
    expect(initialRefreshCookie.toLowerCase()).toContain('httponly');

    // Refresh rotates cookie and returns new access token
    const refresh1 = await staffAgent.post('/api/auth/refresh').expect(200);
    expect(typeof refresh1.body.token).toBe('string');
    const rotatedCookies = refresh1.headers['set-cookie'] || [];
    const rotatedRefreshCookie = rotatedCookies.find((c) => c.startsWith('clucksense_refresh='));
    expect(rotatedRefreshCookie).toBeTruthy();
    expect(rotatedRefreshCookie).not.toBe(initialRefreshCookie);

    // Replaying the old (already rotated) refresh cookie triggers reuse detection & revokes family!
    await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', initialRefreshCookie.split(';')[0])
      .expect(401);

    // The newly rotated cookie is now also revoked because the entire family was invalidated
    await staffAgent.post('/api/auth/refresh').expect(401);

    // Verify super_admin session expiry is strictly <= 12 hours even with staySignedIn: true
    const adminSessionRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'researcher_admin', password: 'CluckSense!2026', staySignedIn: true })
      .expect(200);
    const diffHours =
      (new Date(adminSessionRes.body.session.expiresAt).getTime() - Date.now()) /
      (60 * 60 * 1000);
    expect(diffHours).toBeLessThanOrEqual(12.05);
  });

  it('supports cameras CRUD and POST /api/cameras/:id/test with farm scoping and RTSP secrecy', async () => {
    const mockRtspServer = net.createServer((socket) => socket.end());
    await new Promise((resolve) => mockRtspServer.listen(0, '127.0.0.1', resolve));
    const rtspPort = mockRtspServer.address().port;

    const createCam = await request(app)
      .post('/api/cameras')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .send({
        name: 'Probe Test Cam',
        locationLabel: 'House 4, Test Bay',
        rtspUrl: `rtsp://camuser:ultrasecret@${'127.0.0.1'}:${rtspPort}/stream1`
      })
      .expect(201);
    const probeCamId = createCam.body.camera.id;
    expect(JSON.stringify(createCam.body)).not.toContain('ultrasecret');

    await request(app)
      .post(`/api/cameras/${probeCamId}/test`)
      .set('Authorization', `Bearer ${batangasManagerToken}`)
      .expect(404);

    await request(app)
      .post(`/api/cameras/${probeCamId}/test`)
      .set('Authorization', `Bearer ${lagunaStaffToken}`)
      .expect(403);

    const testOnline = await request(app)
      .post(`/api/cameras/${probeCamId}/test`)
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(testOnline.body.reachable).toBe(true);
    expect(testOnline.body.status).toBe('online');
    expect(JSON.stringify(testOnline.body)).not.toContain('ultrasecret');
    expect(JSON.stringify(testOnline.body)).not.toContain(String(rtspPort));

    await new Promise((resolve) => mockRtspServer.close(resolve));
    const testOffline = await request(app)
      .post(`/api/cameras/${probeCamId}/test`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(testOffline.body.reachable).toBe(false);
    expect(testOffline.body.status).toBe('offline');

    await request(app)
      .delete(`/api/cameras/${probeCamId}`)
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
  });

  it('supports GET/PUT /api/me/duty for staff and GET/PUT /api/duty roster for managers', async () => {
    const initialSelf = await request(app)
      .get('/api/me/duty')
      .set('Authorization', `Bearer ${lagunaStaff3Token}`)
      .expect(200);
    expect(initialSelf.body.onDuty).toBe(false);

    const setOnDuty = await request(app)
      .put('/api/me/duty')
      .set('Authorization', `Bearer ${lagunaStaff3Token}`)
      .send({ onDuty: true })
      .expect(200);
    expect(setOnDuty.body.onDuty).toBe(true);

    await request(app)
      .get('/api/duty')
      .set('Authorization', `Bearer ${lagunaStaff3Token}`)
      .expect(403);

    const rosterRes = await request(app)
      .get('/api/duty')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    const staff3Entry = rosterRes.body.roster.find((r) => r.username === 'laguna_staff_3');
    expect(staff3Entry.onDuty).toBe(true);
    expect(JSON.stringify(rosterRes.body)).not.toContain('mobile');

    await request(app)
      .put('/api/duty')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .send({ userId: staff3Entry.userId, onDuty: false })
      .expect(200);

    const afterSelf = await request(app)
      .get('/api/me/duty')
      .set('Authorization', `Bearer ${lagunaStaff3Token}`)
      .expect(200);
    expect(afterSelf.body.onDuty).toBe(false);
  });

  it('filters & paginates GET /api/alerts, serves GET /api/live/count/:cameraId, and aggregates /api/stats/*', async () => {
    const page1 = await request(app)
      .get('/api/alerts?behaviorType=isolation&page=1&limit=2')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(page1.body.page).toBe(1);
    expect(page1.body.limit).toBe(2);
    expect(page1.body.alerts.length).toBeLessThanOrEqual(2);
    expect(
      page1.body.alerts.every(
        (a) => a.farmId === lagunaFarmId && a.behaviorType === 'isolation'
      )
    ).toBe(true);
    expect(JSON.stringify(page1.body)).not.toContain('recipient');

    const liveRes = await request(app)
      .get(`/api/live/count/${lagunaCameraId}`)
      .set('Authorization', `Bearer ${lagunaStaffToken}`)
      .expect(200);
    expect(liveRes.body.cameraId).toBe(lagunaCameraId);
    expect(typeof liveRes.body.chickenCount).toBe('number');

    await request(app)
      .get(`/api/live/count/${batangasCameraId}`)
      .set('Authorization', `Bearer ${lagunaStaffToken}`)
      .expect(404);

    const byTypeRes = await request(app)
      .get('/api/stats/alerts-by-type')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(byTypeRes.body.byType).toHaveLength(4);
    expect(byTypeRes.body.totalAlerts).toBe(8);

    const byTypeSingleCam = await request(app)
      .get(`/api/stats/alerts-by-type?cameraId=${lagunaCameraId}`)
      .set('Authorization', `Bearer ${lagunaStaffToken}`)
      .expect(200);
    expect(byTypeSingleCam.body.totalAlerts).toBeGreaterThan(0);
    expect(byTypeSingleCam.body.totalAlerts).toBeLessThan(8);

    const overTimeRes = await request(app)
      .get('/api/stats/alerts-over-time?startDate=2026-11-26&endDate=2026-11-28')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(overTimeRes.body.timezone).toBe('Asia/Manila');
    expect(overTimeRes.body.perHourOfDay).toHaveLength(24);

    await request(app)
      .get('/api/stats/alerts-by-camera')
      .set('Authorization', `Bearer ${lagunaStaffToken}`)
      .expect(403);

    const byCameraRes = await request(app)
      .get('/api/stats/alerts-by-camera')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(byCameraRes.body.byCamera).toHaveLength(4);
    expect(byCameraRes.body.smsSummary).toEqual({
      sent: 7,
      failed: 0,
      skipped: 0
    });
  });

  it('decrypts RTSP only on GET /api/ml/cameras, derives farm_id on ML alerts, scopes Socket.IO, and survives notifyAlert failures', async () => {
    await request(app).get('/api/ml/cameras').expect(401);

    const mlCams = await request(app)
      .get('/api/ml/cameras')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .expect(200);
    expect(mlCams.body.cameras).toHaveLength(6);
    expect(mlCams.body.cameras[0].rtsp_url).toMatch(/^rtsp:\/\//);

    const userCams = await request(app)
      .get('/api/cameras')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(JSON.stringify(userCams.body)).not.toContain('secretpass1');

    const lagunaSocket = createClientSocket(baseUrl, {
      auth: { token: lagunaManagerToken },
      transports: ['websocket']
    });
    const batangasSocket = createClientSocket(baseUrl, {
      auth: { token: batangasManagerToken },
      transports: ['websocket']
    });

    await Promise.all([
      new Promise((resolve) => lagunaSocket.on('connect', resolve)),
      new Promise((resolve) => batangasSocket.on('connect', resolve))
    ]);

    const lagunaEvents = [];
    const batangasEvents = [];
    lagunaSocket.on('alert:new', (evt) => lagunaEvents.push(evt));
    batangasSocket.on('alert:new', (evt) => batangasEvents.push(evt));

    const notifySpy = vi
      .spyOn(smsService, 'notifyAlert')
      .mockRejectedValueOnce(new Error('Simulated SMS gateway outage'));

    const detectedIso = '2026-11-28T07:50:00.000Z';
    const mlAlertRes = await request(app)
      .post('/api/ml/alerts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({
        camera_id: lagunaCameraId,
        track_id: 955,
        behavior_type: 'erratic_movement',
        detected_at: detectedIso,
        reconstruction_error: 0.142,
        last_known_x: 0.52,
        last_known_y: 0.61,
        trail: [
          { t: '2026-11-28T07:49:59.000Z', x: 0.48, y: 0.58, speed: 0.44 },
          { t: '2026-11-28T07:50:00.000Z', x: 0.52, y: 0.61, speed: 0.51 }
        ],
        chicken_count: 449
      })
      .expect(201);

    expect(mlAlertRes.body.alert.farmId).toBe(lagunaFarmId);
    expect(mlAlertRes.body.alert.trackId).toBe(955);
    expect(notifySpy).toHaveBeenCalledTimes(1);

    await new Promise((r) => setTimeout(r, 100));
    expect(lagunaEvents).toHaveLength(1);
    expect(lagunaEvents[0].alert.trackId).toBe(955);
    expect(batangasEvents).toHaveLength(0);

    await request(app)
      .post('/api/ml/counts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({
        camera_id: lagunaCameraId,
        chicken_count: 453,
        timestamp: '2026-11-28T07:50:44.000Z'
      })
      .expect(201);

    const oldTs = new Date(Date.now() - 35 * 24 * 60 * 60 * 1000);
    await query(
      `INSERT INTO camera_counts (farm_id, camera_id, "timestamp", chicken_count)
       VALUES ($1, $2, $3, 400)
       ON CONFLICT (camera_id, "timestamp") DO UPDATE
         SET chicken_count = EXCLUDED.chicken_count`,
      [lagunaFarmId, lagunaCameraId, oldTs]
    );
    const cleanup = await purgeExpiredCameraCounts(30);
    expect(cleanup.deletedCount).toBe(1);

    notifySpy.mockRestore();
    lagunaSocket.disconnect();
    batangasSocket.disconnect();
  });

  it('enforces migration 004: no acknowledged/notes fields, 10-min chicken reuse, count upsert, idempotent SMS queue, proxied MJPEG only, extended sms:purge, and zero mobile in audit_logs.metadata', async () => {
    // 1. Alerts & dashboard summary never return acknowledged or inspectionNotes; PATCH /api/alerts/:id is removed
    const alertsListRes = await request(app)
      .get('/api/alerts?page=1&limit=5')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(alertsListRes.body.alerts.length).toBeGreaterThan(0);
    const sampleAlert = alertsListRes.body.alerts[0];
    expect(sampleAlert).not.toHaveProperty('acknowledged');
    expect(sampleAlert).not.toHaveProperty('acknowledgedBy');
    expect(sampleAlert).not.toHaveProperty('acknowledgedAt');
    expect(sampleAlert).not.toHaveProperty('inspectionNotes');

    const alertDetailRes = await request(app)
      .get(`/api/alerts/${sampleAlert.id}`)
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(alertDetailRes.body.alert).not.toHaveProperty('acknowledged');
    expect(alertDetailRes.body.alert).not.toHaveProperty('inspectionNotes');

    await request(app)
      .patch(`/api/alerts/${sampleAlert.id}`)
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .send({ acknowledged: true, inspectionNotes: 'removed in 004' })
      .expect(404);

    const dashSummaryRes = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(dashSummaryRes.body.metrics).not.toHaveProperty('unacknowledgedAlerts');
    expect(JSON.stringify(dashSummaryRes.body)).not.toContain('mjpeg_stream_url');
    expect(JSON.stringify(dashSummaryRes.body)).not.toContain('localhost:8001');

    // 2. Chickens are no longer unique per (camera_id, track_id): reuse only within 10 minutes
    const t0 = '2026-11-28T08:00:00.000Z';
    const tWithin10m = '2026-11-28T08:07:00.000Z';
    const tAfter10m = '2026-11-28T08:25:00.000Z';

    const a1 = await request(app)
      .post('/api/ml/alerts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({
        camera_id: lagunaCameraId,
        track_id: 777,
        behavior_type: 'isolation',
        detected_at: t0,
        last_known_x: 0.4,
        last_known_y: 0.5,
        chicken_count: 440
      })
      .expect(201);

    const a2 = await request(app)
      .post('/api/ml/alerts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({
        camera_id: lagunaCameraId,
        track_id: 777,
        behavior_type: 'prolonged_inactivity',
        detected_at: tWithin10m,
        last_known_x: 0.41,
        last_known_y: 0.51,
        chicken_count: 441
      })
      .expect(201);

    const a3 = await request(app)
      .post('/api/ml/alerts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({
        camera_id: lagunaCameraId,
        track_id: 777,
        behavior_type: 'erratic_movement',
        detected_at: tAfter10m,
        last_known_x: 0.62,
        last_known_y: 0.35,
        chicken_count: 442
      })
      .expect(201);

    expect(a2.body.alert.chickenId).toBe(a1.body.alert.chickenId);
    expect(a3.body.alert.chickenId).not.toBe(a1.body.alert.chickenId);

    // 3. camera_counts upsert updates in place on (camera_id, "timestamp") conflict
    const minute1 = '2026-11-28T09:15:10.000Z';
    const minute1SecondSample = '2026-11-28T09:15:52.000Z';
    await request(app)
      .post('/api/ml/counts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({ camera_id: lagunaCameraId, chicken_count: 410, timestamp: minute1 })
      .expect(201);
    const updatedCountRes = await request(app)
      .post('/api/ml/counts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({ camera_id: lagunaCameraId, chicken_count: 428, timestamp: minute1SecondSample })
      .expect(201);
    expect(updatedCountRes.body.count.chickenCount).toBe(428);

    const countRowsRes = await query(
      `SELECT chicken_count FROM camera_counts
       WHERE camera_id = $1 AND "timestamp" = $2`,
      [lagunaCameraId, new Date('2026-11-28T09:15:00.000Z')]
    );
    expect(countRowsRes.rows).toHaveLength(1);
    expect(Number(countRowsRes.rows[0].chicken_count)).toBe(428);

    // 4. SMS queueing uses ON CONFLICT (alert_id, recipient_user_id) DO NOTHING
    const mgrRowRes = await query(
      `SELECT id FROM users WHERE farm_id = $1 AND username = 'laguna_manager'`,
      [lagunaFarmId]
    );
    const lagunaMgrId = mgrRowRes.rows[0].id;
    const alertManilaDay = '2026-11-28';
    await query(
      `INSERT INTO duty_assignments (user_id, farm_id, duty_date)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, farm_id, duty_date) DO NOTHING`,
      [lagunaMgrId, lagunaFarmId, alertManilaDay]
    );

    const firstQueue = await smsService.queueAlertSms(a3.body.alert);
    expect(firstQueue.queuedCount).toBeGreaterThanOrEqual(1);
    const secondQueue = await smsService.queueAlertSms(a3.body.alert);
    expect(secondQueue.queuedCount).toBe(0);

    const smsRowsRes = await query(
      `SELECT id FROM sms_queue WHERE alert_id = $1 AND recipient_user_id = $2`,
      [a3.body.alert.id, lagunaMgrId]
    );
    expect(smsRowsRes.rows).toHaveLength(1);

    // 5. Never serve raw mjpeg_stream_url to browser; proxy stream via short-lived signed ticket or JWT + farm check
    const fakeMjpegServer = http.createServer((_req, res) => {
      res.writeHead(200, {
        'Content-Type': 'multipart/x-mixed-replace; boundary=frame'
      });
      res.end('--frame\r\nContent-Type: image/jpeg\r\n\r\nFAKEJPEG\r\n--frame--\r\n');
    });
    await new Promise((resolve) => fakeMjpegServer.listen(0, '127.0.0.1', resolve));
    const fakeMjpegPort = fakeMjpegServer.address().port;
    const internalRawMjpeg = `http://127.0.0.1:${fakeMjpegPort}/streams/internal-secret.mjpeg`;

    await query('UPDATE cameras SET mjpeg_stream_url = $1 WHERE id = $2', [
      internalRawMjpeg,
      lagunaCameraId
    ]);

    try {
      const camDetail = await request(app)
        .get(`/api/cameras/${lagunaCameraId}`)
        .set('Authorization', `Bearer ${lagunaStaffToken}`)
        .expect(200);
      expect(camDetail.body.camera.mjpegConfigured).toBe(true);
      expect(JSON.stringify(camDetail.body)).not.toContain('internal-secret.mjpeg');
      expect(JSON.stringify(camDetail.body)).not.toContain(String(fakeMjpegPort));

      // Cross-farm ticket request is blocked
      await request(app)
        .post(`/api/cameras/${batangasCameraId}/stream-ticket`)
        .set('Authorization', `Bearer ${lagunaStaffToken}`)
        .expect(404);

      const ticketRes = await request(app)
        .post(`/api/cameras/${lagunaCameraId}/stream-ticket`)
        .set('Authorization', `Bearer ${lagunaStaffToken}`)
        .expect(200);
      expect(ticketRes.body.streamPath).toMatch(
        new RegExp(`^/api/cameras/${lagunaCameraId}/stream\\?ticket=`)
      );
      expect(ticketRes.body.expiresInSeconds).toBeLessThanOrEqual(300);
      expect(JSON.stringify(ticketRes.body)).not.toContain('internal-secret.mjpeg');

      // Missing credentials rejected
      await request(app).get(`/api/cameras/${lagunaCameraId}/stream`).expect(401);
      // Ticket scoped to lagunaCameraId cannot open batangasCameraId
      await request(app)
        .get(`/api/cameras/${batangasCameraId}/stream?ticket=${encodeURIComponent(ticketRes.body.ticket)}`)
        .expect(403);
      // Cross-farm Bearer JWT rejected
      await request(app)
        .get(`/api/cameras/${batangasCameraId}/stream`)
        .set('Authorization', `Bearer ${lagunaStaffToken}`)
        .expect(404);

      // Valid signed ticket proxies MJPEG bytes cleanly
      const parseRawStream = (res, cb) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => cb(null, Buffer.concat(chunks).toString('utf8')));
      };

      const proxiedTicketRes = await request(app)
        .get(ticketRes.body.streamPath)
        .buffer(true)
        .parse(parseRawStream)
        .expect(200);
      expect(proxiedTicketRes.headers['content-type']).toContain('multipart/x-mixed-replace');
      expect(proxiedTicketRes.body).toContain('FAKEJPEG');

      // Valid same-farm Bearer JWT also proxies cleanly
      const proxiedJwtRes = await request(app)
        .get(`/api/cameras/${lagunaCameraId}/stream`)
        .set('Authorization', `Bearer ${lagunaStaffToken}`)
        .buffer(true)
        .parse(parseRawStream)
        .expect(200);
      expect(proxiedJwtRes.body).toContain('FAKEJPEG');
    } finally {
      await new Promise((resolve) => fakeMjpegServer.close(resolve));
    }

    // 6. audit_logs.metadata NEVER contains mobile numbers (raw or masked), including after test-sms
    await recordAuditLog({
      actorUsername: 'researcher_admin',
      targetUsername: 'laguna_staff_1',
      farmId: lagunaFarmId,
      action: 'test_sms_sent',
      metadata: {
        status: 'simulated',
        mobileMasked: '0917*****23',
        mobile: '+639171234523',
        note: 'Sent to 09171234523 and 0917*****23'
      }
    });

    const auditListRes = await request(app)
      .get('/api/audit-logs?limit=50')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    const serializedAudits = JSON.stringify(auditListRes.body.logs);
    expect(serializedAudits).not.toContain('mobileMasked');
    expect(serializedAudits).not.toContain('0917*****23');
    expect(serializedAudits).not.toContain('09171234523');
    expect(serializedAudits).not.toContain('+639171234523');

    // 7. Extended retention & sms:purge script covers sms_queue, expired refresh_tokens, audit_logs, and camera_counts
    const old45d = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
    const old120d = new Date(Date.now() - 120 * 24 * 60 * 60 * 1000);
    const expired1h = new Date(Date.now() - 60 * 60 * 1000);
    const future7d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await query(
      `INSERT INTO sms_queue (farm_id, alert_id, recipient_user_id, message, status, attempts, created_at)
       VALUES ($1, $2, NULL, 'Old expired SMS', 'sent', 1, $3)`,
      [lagunaFarmId, a1.body.alert.id, old45d]
    );
    const oldTokenHash = crypto.createHash('sha256').update('expired-token-seed').digest('hex');
    const liveTokenHash = crypto.createHash('sha256').update('active-token-seed').digest('hex');
    await query(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, stay_signed_in, expires_at)
       VALUES ($1, $2, $3, FALSE, $4)`,
      [lagunaMgrId, oldTokenHash, crypto.randomUUID(), expired1h]
    );
    await query(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, stay_signed_in, expires_at)
       VALUES ($1, $2, $3, TRUE, $4)`,
      [lagunaMgrId, liveTokenHash, crypto.randomUUID(), future7d]
    );
    await query(
      `INSERT INTO audit_logs (actor_username, target_username, farm_id, action, metadata, created_at)
       VALUES ('researcher_admin', 'old_target', $1, 'farm_updated', '{"active":true}'::jsonb, $2)`,
      [lagunaFarmId, old120d]
    );
    await query(
      `INSERT INTO camera_counts (farm_id, camera_id, "timestamp", chicken_count)
       VALUES ($1, $2, $3, 399)
       ON CONFLICT (camera_id, "timestamp") DO UPDATE
         SET chicken_count = EXCLUDED.chicken_count`,
      [lagunaFarmId, lagunaCameraId, old45d]
    );

    const purgeSummary = await runSmsPurgeScript({
      cameraCountsDays: 30,
      smsQueueDays: 30,
      refreshTokenRevokedDays: 7,
      auditLogDays: 90
    });

    expect(purgeSummary.cameraCounts.deletedCount).toBeGreaterThanOrEqual(1);
    expect(purgeSummary.smsQueue.deletedCount).toBeGreaterThanOrEqual(1);
    expect(purgeSummary.refreshTokens.deletedCount).toBeGreaterThanOrEqual(1);
    expect(purgeSummary.auditLogs.deletedCount).toBeGreaterThanOrEqual(1);

    const liveTokenRemaining = await query(
      'SELECT id FROM refresh_tokens WHERE token_hash = $1',
      [liveTokenHash]
    );
    expect(liveTokenRemaining.rows).toHaveLength(1);

    const recentSmsRemaining = await query(
      'SELECT id FROM sms_queue WHERE alert_id = $1 AND recipient_user_id = $2',
      [a3.body.alert.id, lagunaMgrId]
    );
    expect(recentSmsRemaining.rows).toHaveLength(1);

    // 8. Staff self-service optional mobile number + SMS opt-in/opt-out via GET/PUT /api/me/sms
    const initialSms = await request(app)
      .get('/api/me/sms')
      .set('Authorization', `Bearer ${lagunaStaff3Token}`)
      .expect(200);
    expect(initialSms.body.hasMobile).toBe(false);
    expect(initialSms.body.smsOptIn).toBe(false);

    // Cannot opt in without a mobile number
    await request(app)
      .put('/api/me/sms')
      .set('Authorization', `Bearer ${lagunaStaff3Token}`)
      .send({ smsOptIn: true })
      .expect(400);

    // Staff voluntarily saves own mobile number -> encrypted at rest, returned masked only
    const savedSelfSms = await request(app)
      .put('/api/me/sms')
      .set('Authorization', `Bearer ${lagunaStaff3Token}`)
      .send({ mobileNumber: '09175551234' })
      .expect(200);
    expect(savedSelfSms.body.hasMobile).toBe(true);
    expect(savedSelfSms.body.mobileMasked).toBe('0917*****34');
    expect(savedSelfSms.body.smsOptIn).toBe(true);
    expect(JSON.stringify(savedSelfSms.body)).not.toContain('09175551234');

    // Manager STILL never sees staff mobile numbers or opt-in status
    const mgrViewUsers = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${lagunaManagerToken}`)
      .expect(200);
    expect(JSON.stringify(mgrViewUsers.body)).not.toContain('0917');
    expect(JSON.stringify(mgrViewUsers.body)).not.toContain('mobileMasked');

    // Staff can opt off SMS while keeping or removing their number
    const optedOff = await request(app)
      .put('/api/me/sms')
      .set('Authorization', `Bearer ${lagunaStaff3Token}`)
      .send({ smsOptIn: false })
      .expect(200);
    expect(optedOff.body.hasMobile).toBe(true);
    expect(optedOff.body.smsOptIn).toBe(false);

    const removedSelfSms = await request(app)
      .put('/api/me/sms')
      .set('Authorization', `Bearer ${lagunaStaff3Token}`)
      .send({ mobileNumber: null })
      .expect(200);
    expect(removedSelfSms.body.hasMobile).toBe(false);
    expect(removedSelfSms.body.mobileMasked).toBeNull();
    expect(removedSelfSms.body.smsOptIn).toBe(false);

    // Verify self-service audit logs contain ZERO mobile numbers
    const auditAfterSelfSms = await request(app)
      .get('/api/audit-logs?limit=20')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    expect(JSON.stringify(auditAfterSelfSms.body.logs)).not.toContain('09175551234');
    expect(JSON.stringify(auditAfterSelfSms.body.logs)).not.toContain('0917*****34');
  });

  it('supports migration 005 shared staff alert_checks (new/checking/checked + shift notes), live alert:updated broadcast, and validated alert snapshots', async () => {
    const sampleJpegDataUri =
      'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

    // 1. ML alert ingestion accepts compact base64 JPEG snapshot and rejects raw RTSP/HTTP URLs
    await request(app)
      .post('/api/ml/alerts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({
        camera_id: lagunaCameraId,
        track_id: 881,
        behavior_type: 'isolation',
        snapshot_data: 'rtsp://camadmin:secret@192.168.10.21:554/stream'
      })
      .expect(400);

    await request(app)
      .post('/api/ml/alerts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({
        camera_id: lagunaCameraId,
        track_id: 882,
        behavior_type: 'isolation',
        snapshot_data: 'http://localhost:8001/streams/farm1-cam1.mjpeg'
      })
      .expect(400);

    const createdAlertRes = await request(app)
      .post('/api/ml/alerts')
      .set('X-ML-API-Key', 'test-only-ml-service-shared-key')
      .send({
        camera_id: lagunaCameraId,
        track_id: 883,
        behavior_type: 'isolation',
        last_known_x: 0.64,
        last_known_y: 0.42,
        chicken_count: 444,
        snapshot_data: sampleJpegDataUri
      })
      .expect(201);

    const targetAlertId = createdAlertRes.body.alert.id;
    expect(createdAlertRes.body.alert.checkStatus).toBe('new');
    expect(createdAlertRes.body.alert.snapshotData).toBe(sampleJpegDataUri);
    expect(createdAlertRes.body.alert.hasSnapshot).toBe(true);
    expect(createdAlertRes.body.alert).not.toHaveProperty('acknowledged');
    expect(createdAlertRes.body.alert).not.toHaveProperty('inspectionNotes');

    // 2. Staff on the same farm can mark checking/checked + leave a shift note, broadcasted via Socket.IO ONLY to that farm
    const lagunaUpdates = [];
    const batangasUpdates = [];

    const lagunaSock = createClientSocket(baseUrl, {
      auth: { token: lagunaStaffToken },
      transports: ['websocket']
    });
    const batangasSock = createClientSocket(baseUrl, {
      auth: { token: batangasManagerToken },
      transports: ['websocket']
    });

    await Promise.all([
      new Promise((resolve) => lagunaSock.on('connect', resolve)),
      new Promise((resolve) => batangasSock.on('connect', resolve))
    ]);

    lagunaSock.on('alert:updated', (payload) => lagunaUpdates.push(payload));
    batangasSock.on('alert:updated', (payload) => batangasUpdates.push(payload));

    try {
      const checkingRes = await request(app)
        .put(`/api/alerts/${targetAlertId}/check`)
        .set('Authorization', `Bearer ${lagunaStaffToken}`)
        .send({ status: 'checking', note: 'Walking to House 1 North Pen now.' })
        .expect(200);

      expect(checkingRes.body.alert.checkStatus).toBe('checking');
      expect(checkingRes.body.alert.checkedByUsername).toBe('laguna_staff_1');
      expect(checkingRes.body.alert.checkNote).toBe('Walking to House 1 North Pen now.');

      await new Promise((r) => setTimeout(r, 100));
      expect(lagunaUpdates.some((e) => e.alert?.id === targetAlertId && e.alert?.checkStatus === 'checking')).toBe(
        true
      );
      expect(batangasUpdates).toHaveLength(0);

      // Cross-farm check update is strictly blocked (404)
      await request(app)
        .put(`/api/alerts/${targetAlertId}/check`)
        .set('Authorization', `Bearer ${batangasManagerToken}`)
        .send({ status: 'checked', note: 'Cross-farm attempt' })
        .expect(404);

      // Teammate or manager marks checked with shift handoff note
      const checkedRes = await request(app)
        .put(`/api/alerts/${targetAlertId}/check`)
        .set('Authorization', `Bearer ${lagunaManagerToken}`)
        .send({ status: 'checked', note: 'Checked pen; bird returned to feeders.' })
        .expect(200);

      expect(checkedRes.body.alert.checkStatus).toBe('checked');
      expect(checkedRes.body.alert.checkedByUsername).toBe('laguna_manager');
      expect(checkedRes.body.alert.checkNote).toBe('Checked pen; bird returned to feeders.');

      // Status filters return accurate farm-scoped slices
      const checkedListRes = await request(app)
        .get('/api/alerts?checkStatus=checked&limit=50')
        .set('Authorization', `Bearer ${lagunaStaffToken}`)
        .expect(200);
      expect(checkedListRes.body.alerts.some((a) => a.id === targetAlertId)).toBe(true);
      expect(checkedListRes.body.alerts.every((a) => a.checkStatus === 'checked')).toBe(true);

      const newListRes = await request(app)
        .get('/api/alerts?checkStatus=new&limit=50')
        .set('Authorization', `Bearer ${lagunaStaffToken}`)
        .expect(200);
      expect(newListRes.body.alerts.some((a) => a.id === targetAlertId)).toBe(false);
      expect(newListRes.body.alerts.every((a) => a.checkStatus === 'new')).toBe(true);

      // Dashboard summary exposes uncheckedAlerts count (never legacy unacknowledgedAlerts)
      const summaryRes = await request(app)
        .get('/api/dashboard/summary')
        .set('Authorization', `Bearer ${lagunaStaffToken}`)
        .expect(200);
      expect(typeof summaryRes.body.metrics.uncheckedAlerts).toBe('number');
      expect(summaryRes.body.metrics).not.toHaveProperty('unacknowledgedAlerts');

      // 3. Mock pen demo:trigger-alert broadcasts alert:demo to ALL connected devices in that farm ONLY
      const lagunaMgrSock = createClientSocket(baseUrl, {
        auth: { token: lagunaManagerToken },
        transports: ['websocket']
      });
      await new Promise((resolve) => lagunaMgrSock.on('connect', resolve));

      const staffDemoEvents = [];
      const mgrDemoEvents = [];
      const batangasDemoEvents = [];

      lagunaSock.on('alert:demo', (p) => staffDemoEvents.push(p));
      lagunaMgrSock.on('alert:demo', (p) => mgrDemoEvents.push(p));
      batangasSock.on('alert:demo', (p) => batangasDemoEvents.push(p));

      try {
        // Cross-farm trigger attempt is rejected
        const blockedAck = await new Promise((resolve) => {
          lagunaSock.emit(
            'demo:trigger-alert',
            { farmId: batangasFarmId, behaviorType: 'isolation' },
            resolve
          );
        });
        expect(blockedAck.ok).toBe(false);

        // Same-farm trigger notifies BOTH staff and manager sockets on Laguna, NEVER Batangas
        const okAck = await new Promise((resolve) => {
          lagunaSock.emit(
            'demo:trigger-alert',
            {
              farmId: lagunaFarmId,
              cameraId: lagunaCameraId,
              cameraName: 'House 1 - North Pen CCTV',
              behaviorType: 'erratic_movement',
              trackId: 101
            },
            resolve
          );
        });
        expect(okAck.ok).toBe(true);

        await new Promise((r) => setTimeout(r, 100));
        expect(staffDemoEvents).toHaveLength(1);
        expect(mgrDemoEvents).toHaveLength(1);
        expect(mgrDemoEvents[0].alert.behaviorType).toBe('erratic_movement');
        expect(mgrDemoEvents[0].alert.isMockDemo).toBe(true);
        expect(batangasDemoEvents).toHaveLength(0);

        // 4. POST /api/alerts/simulate persists a real alert in DB (with snapshot) & broadcasts alert:new to ALL same-farm sockets
        const staffNewEvents = [];
        const mgrNewEvents = [];
        const batangasNewEvents = [];
        lagunaSock.on('alert:new', (p) => staffNewEvents.push(p));
        lagunaMgrSock.on('alert:new', (p) => mgrNewEvents.push(p));
        batangasSock.on('alert:new', (p) => batangasNewEvents.push(p));

        // Cross-farm camera simulate rejected
        await request(app)
          .post('/api/alerts/simulate')
          .set('Authorization', `Bearer ${lagunaStaffToken}`)
          .send({ cameraId: batangasCameraId, behaviorType: 'isolation' })
          .expect(404);

        const simRes = await request(app)
          .post('/api/alerts/simulate')
          .set('Authorization', `Bearer ${lagunaStaffToken}`)
          .send({
            cameraId: lagunaCameraId,
            behaviorType: 'prolonged_inactivity',
            trackId: 101,
            lastKnownX: 0.33,
            lastKnownY: 0.66,
            chickenCount: 448
          })
          .expect(201);

        expect(simRes.body.alert.behaviorType).toBe('prolonged_inactivity');
        expect(simRes.body.alert.checkStatus).toBe('new');
        expect(simRes.body.alert.snapshotData).toBe('/brand/sample-pen-camera.jpg');

        await new Promise((r) => setTimeout(r, 100));
        expect(staffNewEvents.some((e) => e.alert?.id === simRes.body.alert.id)).toBe(true);
        expect(mgrNewEvents.some((e) => e.alert?.id === simRes.body.alert.id)).toBe(true);
        expect(batangasNewEvents).toHaveLength(0);

        // Confirmed persisted in GET /api/alerts
        const afterSimList = await request(app)
          .get('/api/alerts?limit=20')
          .set('Authorization', `Bearer ${lagunaManagerToken}`)
          .expect(200);
        expect(afterSimList.body.alerts.some((a) => a.id === simRes.body.alert.id)).toBe(true);
      } finally {
        lagunaMgrSock.disconnect();
      }
    } finally {
      lagunaSock.disconnect();
      batangasSock.disconnect();
    }
  });
});

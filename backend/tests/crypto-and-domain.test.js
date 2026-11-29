import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  encryptField,
  decryptField,
  maskMobileNumber,
  normalizeMobileNumber,
  validateRtspUrl,
  maskRtspUrl
} from '../src/utils/crypto.js';
import {
  generateTemporaryPassword,
  validatePasswordStrength,
  MIN_PASSWORD_LENGTH
} from '../src/utils/password.js';
import { redactSensitive } from '../src/utils/logger.js';
import { BEHAVIOR_TYPES, formatManilaTime } from '../src/constants/domain.js';
import { notifyAlert, sendTestSms } from '../src/services/smsService.js';
import { sanitizeAuditMetadata } from '../src/services/auditService.js';
import { normalizeFlaggedPreAlertTrail, validateSnapshotData } from '../src/routes/ml.js';
import {
  buildSampleAlertPayload,
  buildSampleCountPayload
} from '../scripts/mock-ml-service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SAMPLE_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const OTHER_KEY = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

describe('AES-256-GCM encryption, masking, password policy, and SMS service', () => {
  it('encrypts with random IVs and decrypts mobile numbers and RTSP URLs accurately', () => {
    const rtsp = 'rtsp://camadmin:s3cret@192.168.10.21:554/Streaming/Channels/101';
    const enc1 = encryptField(rtsp, SAMPLE_KEY);
    const enc2 = encryptField(rtsp, SAMPLE_KEY);

    expect(enc1).not.toBe(enc2);
    expect(enc1.startsWith('v1:')).toBe(true);
    expect(enc1).not.toContain('192.168.10.21');
    expect(enc1).not.toContain('s3cret');

    expect(decryptField(enc1, SAMPLE_KEY)).toBe(rtsp);
    expect(decryptField(enc2, SAMPLE_KEY)).toBe(rtsp);
  });

  it('rejects tampered ciphertexts and wrong AES-256-GCM keys', () => {
    const encrypted = encryptField('09171234523', SAMPLE_KEY);
    expect(() => decryptField(encrypted, OTHER_KEY)).toThrow();

    const parts = encrypted.split(':');
    const flippedCipher =
      parts[3][0] === 'A' ? `B${parts[3].slice(1)}` : `A${parts[3].slice(1)}`;
    const tampered = [parts[0], parts[1], parts[2], flippedCipher].join(':');
    expect(() => decryptField(tampered, SAMPLE_KEY)).toThrow();
  });

  it('masks mobile numbers as 0917*****23, validates RTSP URLs, and enforces 10-char passwords', () => {
    expect(maskMobileNumber('09171234523')).toBe('0917*****23');
    expect(maskMobileNumber('+639171234523')).toBe('+63917*****23');
    expect(normalizeMobileNumber('0917 123 4523')).toBe('09171234523');
    expect(maskRtspUrl()).toBe('rtsp://••••••••');
    expect(() => validateRtspUrl('http://192.168.1.10/video.mjpeg')).toThrow();
    expect(validateRtspUrl('rtsp://user:pass@10.0.0.5:554/live')).toBe(
      'rtsp://user:pass@10.0.0.5:554/live'
    );

    expect(MIN_PASSWORD_LENGTH).toBe(10);
    expect(validatePasswordStrength('short99')).not.toBeNull();
    expect(validatePasswordStrength('ValidPass10!')).toBeNull();
    const temp = generateTemporaryPassword();
    expect(temp.length).toBeGreaterThanOrEqual(10);
    expect(validatePasswordStrength(temp)).toBeNull();
  });

  it('provides notifyAlert stub, simulated test SMS with masking only, and scrubs logs', async () => {
    process.env.NODE_ENV = 'test';
    process.env.ENCRYPTION_KEY = SAMPLE_KEY;

    await expect(notifyAlert({ id: 'test-alert' })).resolves.toBeUndefined();

    const encryptedPhone = encryptField('09171234523', SAMPLE_KEY);
    const smsRes = await sendTestSms({
      mobileEncrypted: encryptedPhone,
      username: 'staff01'
    });
    expect(smsRes.status).toBe('simulated');
    expect(smsRes.mobileMasked).toBe('0917*****23');
    expect(JSON.stringify(smsRes)).not.toContain('09171234523');

    const scrubbed = redactSensitive({
      jwtSecret: 'super-secret',
      rtspUrl: 'rtsp://admin:pass@192.168.1.5/stream',
      note: 'Failed connecting postgresql://postgres:pw@db.example.com:6543/postgres for 09171234523 and rtsp://u:p@1.2.3.4/s'
    });

    expect(scrubbed.jwtSecret).toBe('[REDACTED]');
    expect(scrubbed.rtspUrl).toBe('[REDACTED]');
    expect(scrubbed.note).not.toContain('pw@db.example.com');
    expect(scrubbed.note).not.toContain('1.2.3.4');
    expect(scrubbed.note).not.toContain('09171234523');
    expect(scrubbed.note).toContain('0917*****23');

    const safeMeta = sanitizeAuditMetadata({
      status: 'simulated',
      mobileMasked: '0917*****23',
      mobileNumber: '+639171234523',
      phone: '09171234523',
      nested: {
        contactPhone: '0917-123-4523',
        note: 'Reached 09171234523 and 0917*****23 at 2026-11-29T10:00:00Z',
        cameraId: '11111111-2222-3333-4444-555555555555'
      }
    });
    expect(safeMeta.status).toBe('simulated');
    expect(safeMeta.mobileMasked).toBeUndefined();
    expect(safeMeta.mobileNumber).toBeUndefined();
    expect(safeMeta.phone).toBeUndefined();
    expect(safeMeta.nested.contactPhone).toBeUndefined();
    expect(safeMeta.nested.cameraId).toBe('11111111-2222-3333-4444-555555555555');
    expect(JSON.stringify(safeMeta)).not.toContain('0917');
    expect(JSON.stringify(safeMeta)).not.toContain('4523');
    expect(JSON.stringify(safeMeta)).not.toContain('*****23');
  });
});

describe('Storage bounds, Asia/Manila timestamps, and SQL migration invariants', () => {
  it('downsamples per-frame input to at most 60 1Hz rows in the 60s before an alert', () => {
    const detectedAt = new Date('2026-11-28T08:00:00.000Z');
    const noisyFrames = [];
    for (let i = 70 * 3; i >= 0; i -= 1) {
      noisyFrames.push({
        t: new Date(detectedAt.getTime() - i * 333).toISOString(),
        x: 0.4,
        y: 0.5,
        speed: 0.05
      });
    }

    const { records, compactTrail } = normalizeFlaggedPreAlertTrail(noisyFrames, detectedAt);
    expect(records.length).toBeLessThanOrEqual(60);
    expect(compactTrail.length).toBe(records.length);
  });

  it('formats timestamps in Asia/Manila (UTC+8) and builds exact snake_case ML payloads', () => {
    const formatted = formatManilaTime('2026-11-28T00:30:00.000Z');
    expect(formatted).toContain('8:30:00');
    expect(formatted).toContain('PHT');

    const cam = {
      id: '11111111-1111-4111-8111-111111111111',
      baselineCount: 450
    };
    for (let i = 0; i < 4; i += 1) {
      const alert = buildSampleAlertPayload(cam, i);
      expect(alert.camera_id).toBe(cam.id);
      expect(BEHAVIOR_TYPES).toContain(alert.behavior_type);
      expect(alert.trail).toHaveLength(60);
      expect(typeof alert.reconstruction_error).toBe('number');
      expect(typeof alert.last_known_x).toBe('number');
      expect(typeof alert.last_known_y).toBe('number');
      expect(typeof alert.chicken_count).toBe('number');

      const count = buildSampleCountPayload(cam, i);
      expect(count.camera_id).toBe(cam.id);
      expect(count.chicken_count).toBeGreaterThan(0);
      expect(count.timestamp.endsWith(':00.000Z')).toBe(true);
    }
  });

  it('verifies all tables, RLS on every table with zero public policies, and migrations 003 and 004 invariants', async () => {
    const sql001 = await fs.readFile(
      path.resolve(__dirname, '../migrations/001_initial_schema.sql'),
      'utf8'
    );
    const sql002 = await fs.readFile(
      path.resolve(__dirname, '../migrations/002_retention_cleanup.sql'),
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

    const requiredTables = [
      'farms',
      'users',
      'duty_assignments',
      'cameras',
      'chickens',
      'tracking_records',
      'camera_counts',
      'alert_types',
      'alerts',
      'sms_queue',
      'sms_usage'
    ];

    for (const table of requiredTables) {
      expect(sql001).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${table}\\b`, 'i'));
      expect(sql001).toMatch(
        new RegExp(`ALTER TABLE\\s+${table}\\s+ENABLE ROW LEVEL SECURITY;`, 'i')
      );
    }

    for (const table of ['refresh_tokens', 'audit_logs']) {
      expect(sql003).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS\\s+${table}\\b`, 'i'));
      expect(sql003).toMatch(
        new RegExp(`ALTER TABLE\\s+${table}\\s+ENABLE ROW LEVEL SECURITY;`, 'i')
      );
    }

    expect(sql003).toMatch(/managers_can_create_staff\s+BOOLEAN\s+NOT NULL\s+DEFAULT FALSE/i);
    expect(sql003).toMatch(/must_change_password\s+BOOLEAN\s+NOT NULL\s+DEFAULT FALSE/i);
    expect(sql003).toMatch(/locked_until\s+TIMESTAMPTZ/i);

    expect(sql004).toMatch(/ALTER TABLE\s+alerts\s+DROP COLUMN IF EXISTS\s+acknowledged_by/i);
    expect(sql004).toMatch(/ALTER TABLE\s+alerts\s+DROP COLUMN IF EXISTS\s+acknowledged_at/i);
    expect(sql004).toMatch(/ALTER TABLE\s+alerts\s+DROP COLUMN IF EXISTS\s+inspection_notes/i);
    expect(sql004).toMatch(/ALTER TABLE\s+chickens\s+DROP CONSTRAINT IF EXISTS\s+chickens_camera_track_unique/i);
    expect(sql004).toMatch(/UNIQUE\s*\(\s*alert_id\s*,\s*recipient_user_id\s*\)/i);
    expect(sql004).toMatch(/cleanup_retention_data/i);
    expect(sql004).toMatch(/audit_logs_metadata_no_mobile_check/i);

    expect(sql005).toMatch(/CREATE TABLE IF NOT EXISTS\s+alert_checks\b/i);
    expect(sql005).toMatch(/ALTER TABLE\s+alert_checks\s+ENABLE ROW LEVEL SECURITY;/i);
    expect(sql005).toMatch(/ALTER TABLE\s+alerts\s+ADD COLUMN IF NOT EXISTS\s+snapshot_data\b/i);

    expect(sql001).not.toMatch(/CREATE\s+POLICY/i);
    expect(sql002).not.toMatch(/CREATE\s+POLICY/i);
    expect(sql003).not.toMatch(/CREATE\s+POLICY/i);
    expect(sql004).not.toMatch(/CREATE\s+POLICY/i);
    expect(sql005).not.toMatch(/CREATE\s+POLICY/i);
    expect(sql002).toMatch(/cleanup_old_camera_counts/i);
    expect(sql002).toMatch(/INTERVAL\s+'30 days'/i);

    expect(validateSnapshotData('/brand/sample-pen-camera.jpg')).toBe('/brand/sample-pen-camera.jpg');
    expect(validateSnapshotData('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(
      'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    );
    expect(() => validateSnapshotData('rtsp://admin:pass@192.168.1.5/live')).toThrow();
    expect(() => validateSnapshotData('http://localhost:8001/streams/cam1.mjpeg')).toThrow();
    expect(() => validateSnapshotData('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toThrow();
  });
});

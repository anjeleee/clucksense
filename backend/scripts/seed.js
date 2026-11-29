import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { getPool, closePool } from '../src/config/db.js';
import { assertRequiredEnv } from '../src/config/env.js';
import { encryptField, normalizeMobileNumber } from '../src/utils/crypto.js';
import {
  getManilaDateString,
  truncateToMinute,
  truncateToSecond
} from '../src/utils/timezone.js';
import { logger } from '../src/utils/logger.js';

const __filename = fileURLToPath(import.meta.url);

export const ALERT_TYPE_SEEDS = [
  {
    code: 'isolation',
    description:
      'Warning indicator: tracked bird remains spatially separated from the main flock cluster; closer physical pen inspection recommended (never a diagnosis).',
    rule_summary:
      'Nearest-neighbor distance > 1.8 m from flock centroid sustained for >= 60 s.'
  },
  {
    code: 'prolonged_inactivity',
    description:
      'Warning indicator: tracked bird shows sustained near-zero movement beyond stillness threshold; inspect bird posture, feeders, and drinkers (never a diagnosis).',
    rule_summary:
      'Mean centroid speed < 0.015 m/s sustained for >= 600 s outside scheduled dark cycle.'
  },
  {
    code: 'erratic_movement',
    description:
      'Warning indicator: rapid high-speed spike or irregular trajectory observed; check pen for environmental stressors or disturbances (never a diagnosis).',
    rule_summary:
      'Centroid speed > 3.0x rolling pen median with sharp heading reversals over >= 10 s.'
  },
  {
    code: 'unclassified',
    description:
      'Warning indicator: trajectory reconstruction error exceeded anomaly threshold without matching a specific heuristic rule; perform visual inspection (never a diagnosis).',
    rule_summary:
      'Autoencoder reconstruction_error >= 0.085 without matching isolation, inactivity, or erratic movement rules.'
  }
];

/**
 * Generates a realistic 60-second 1Hz trajectory (60 points, 1 point/second)
 * leading up to `detectedAt` — never per-frame data.
 */
function buildPreAlertWindow(behaviorCode, detectedAtDate, seedIndex = 0) {
  const detectedSec = truncateToSecond(detectedAtDate);
  const baseX = Number((0.2 + ((seedIndex * 0.17) % 0.6)).toFixed(4));
  const baseY = Number((0.22 + ((seedIndex * 0.13) % 0.55)).toFixed(4));

  const records = [];
  const trail = [];

  for (let i = 59; i >= 0; i -= 1) {
    const ts = new Date(detectedSec.getTime() - i * 1000);
    const step = 59 - i;

    let dx = 0;
    let dy = 0;
    let speed = 0.04;

    if (behaviorCode === 'prolonged_inactivity') {
      dx = Math.sin(step * 0.1) * 0.002;
      dy = Math.cos(step * 0.1) * 0.002;
      speed = 0.005 + (step % 3) * 0.002;
    } else if (behaviorCode === 'erratic_movement') {
      dx = Math.sin(step * 1.4) * 0.09;
      dy = Math.cos(step * 1.9) * 0.08;
      speed = 0.42 + (step % 5) * 0.08;
    } else if (behaviorCode === 'isolation') {
      dx = step * 0.003;
      dy = -step * 0.002;
      speed = 0.03 + (step % 4) * 0.01;
    } else {
      dx = Math.sin(step * 0.5) * 0.03;
      dy = Math.cos(step * 0.4) * 0.03;
      speed = 0.12 + (step % 4) * 0.03;
    }

    const x = Number(Math.min(0.96, Math.max(0.04, baseX + dx)).toFixed(4));
    const y = Number(Math.min(0.96, Math.max(0.04, baseY + dy)).toFixed(4));
    const spd = Number(speed.toFixed(4));

    records.push({
      timestamp: ts,
      centerX: x,
      centerY: y,
      speed: spd
    });

    trail.push({
      t: ts.toISOString(),
      x,
      y,
      speed: spd
    });
  }

  const last = records[records.length - 1];
  return {
    firstSeen: records[0].timestamp,
    lastSeen: last.timestamp,
    lastKnownX: last.centerX,
    lastKnownY: last.centerY,
    records,
    trail
  };
}

/**
 * Seeds CluckSense multi-farm PostgreSQL database:
 *  - 2 farms (sms_daily_limit default 20)
 *  - 4 cameras for Farm 1, 2 cameras for Farm 2
 *  - 1 super_admin (no farm, no mobile number), 1 manager + 3 staff per farm (some without mobile numbers)
 *  - duty_assignments for today & tomorrow (Asia/Manila)
 *  - the 4 alert_types
 *  - 1-per-minute camera_counts series + sample alerts & 60s 1Hz tracking_records for testing charts
 */
export async function seedDatabase(
  pool = getPool(),
  { defaultPassword = 'CluckSense!2026', countMinutes = 60 } = {}
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Clean existing operational & demo rows in FK-safe order for deterministic repeatable seeding
    await client.query('DELETE FROM audit_logs');
    await client.query('DELETE FROM refresh_tokens');
    await client.query('DELETE FROM sms_queue');
    await client.query('DELETE FROM sms_usage');
    await client.query('DELETE FROM alert_checks');
    await client.query('DELETE FROM tracking_records');
    await client.query('DELETE FROM alerts');
    await client.query('DELETE FROM camera_counts');
    await client.query('DELETE FROM chickens');
    await client.query('DELETE FROM duty_assignments');
    await client.query('DELETE FROM cameras');
    await client.query('DELETE FROM users');
    await client.query('DELETE FROM farms');

    // 1. Seed the 4 canonical alert_types
    const alertTypeMap = {};
    for (const at of ALERT_TYPE_SEEDS) {
      const res = await client.query(
        `INSERT INTO alert_types (code, description, rule_summary)
         VALUES ($1, $2, $3)
         ON CONFLICT (code) DO UPDATE
           SET description = EXCLUDED.description,
               rule_summary = EXCLUDED.rule_summary
         RETURNING id, code`,
        [at.code, at.description, at.rule_summary]
      );
      alertTypeMap[at.code] = res.rows[0].id;
    }

    // 2. Seed 2 Farms (sms_daily_limit defaults to 20, managers_can_create_staff defaults to FALSE)
    const farm1Res = await client.query(
      `INSERT INTO farms (name, location_label, sms_enabled, sms_daily_limit, managers_can_create_staff, active)
       VALUES ($1, $2, TRUE, 20, FALSE, TRUE)
       RETURNING id, name, location_label, sms_daily_limit, managers_can_create_staff`,
      ['Laguna Broiler Research Farm', 'Los Banos, Laguna (Grower Houses 1 & 2)']
    );
    const farm1 = farm1Res.rows[0];

    const farm2Res = await client.query(
      `INSERT INTO farms (name, location_label, sms_enabled, sms_daily_limit, managers_can_create_staff, active)
       VALUES ($1, $2, TRUE, 20, FALSE, TRUE)
       RETURNING id, name, location_label, sms_daily_limit, managers_can_create_staff`,
      ['Batangas Partner Broiler Farm', 'Lipa City, Batangas (Tunnel Houses A & B)']
    );
    const farm2 = farm2Res.rows[0];

    // 3. Seed Users: 1 super_admin + (1 manager + 3 staff) per farm = 9 users total.
    //    Several accounts intentionally have `mobile_number_encrypted = NULL` because
    //    a mobile number must NEVER be required for an account.
    const passwordHash = await bcrypt.hash(defaultPassword, 10);

    const userSpecs = [
      // Researcher (no farm, no mobile number)
      {
        farmId: null,
        username: 'researcher_admin',
        role: 'super_admin',
        mobilePlain: null,
        smsOptIn: false
      },
      // Farm 1: 1 manager + 3 staff
      {
        farmId: farm1.id,
        username: 'laguna_manager',
        role: 'manager',
        mobilePlain: '09171234523',
        smsOptIn: true
      },
      {
        farmId: farm1.id,
        username: 'laguna_staff_1',
        role: 'staff',
        mobilePlain: '09182345611',
        smsOptIn: true
      },
      {
        farmId: farm1.id,
        username: 'laguna_staff_2',
        role: 'staff',
        mobilePlain: '09193456722',
        smsOptIn: false
      },
      {
        farmId: farm1.id,
        username: 'laguna_staff_3',
        role: 'staff',
        mobilePlain: null,
        smsOptIn: false
      },
      // Farm 2: 1 manager + 3 staff
      {
        farmId: farm2.id,
        username: 'batangas_manager',
        role: 'manager',
        mobilePlain: '09175551289',
        smsOptIn: true
      },
      {
        farmId: farm2.id,
        username: 'batangas_staff_1',
        role: 'staff',
        mobilePlain: '09206667734',
        smsOptIn: true
      },
      {
        farmId: farm2.id,
        username: 'batangas_staff_2',
        role: 'staff',
        mobilePlain: null,
        smsOptIn: false
      },
      {
        farmId: farm2.id,
        username: 'batangas_staff_3',
        role: 'staff',
        mobilePlain: null,
        smsOptIn: false
      }
    ];

    const usersByUsername = {};
    for (const u of userSpecs) {
      const encryptedMobile = u.mobilePlain
        ? encryptField(normalizeMobileNumber(u.mobilePlain))
        : null;

      const userRes = await client.query(
        `INSERT INTO users (
           farm_id, username, password_hash, role, mobile_number_encrypted, sms_opt_in
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, farm_id, username, role, sms_opt_in`,
        [u.farmId, u.username, passwordHash, u.role, encryptedMobile, u.smsOptIn]
      );
      usersByUsername[u.username] = userRes.rows[0];
    }

    // 4. Seed Duty Assignments (today and tomorrow in Asia/Manila)
    const todayManila = getManilaDateString(new Date());
    const tomorrowManila = getManilaDateString(new Date(Date.now() + 24 * 60 * 60 * 1000));

    const dutyRows = [
      { user: usersByUsername.laguna_manager, date: todayManila },
      { user: usersByUsername.laguna_staff_1, date: todayManila },
      { user: usersByUsername.laguna_staff_2, date: tomorrowManila },
      { user: usersByUsername.batangas_manager, date: todayManila },
      { user: usersByUsername.batangas_staff_1, date: todayManila },
      { user: usersByUsername.batangas_staff_2, date: tomorrowManila }
    ];

    for (const d of dutyRows) {
      await client.query(
        `INSERT INTO duty_assignments (user_id, farm_id, duty_date)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, farm_id, duty_date) DO NOTHING`,
        [d.user.id, d.user.farm_id, d.date]
      );
    }

    // 5. Seed Cameras: 4 cameras for Farm 1, 2 cameras for Farm 2 (RTSP URLs AES-256-GCM encrypted)
    const mockMjpegBase = (process.env.MOCK_ML_STREAM_BASE_URL || 'http://localhost:8001').replace(
      /\/+$/,
      ''
    );

    const cameraSpecs = [
      // Farm 1 (4 cameras)
      {
        farmId: farm1.id,
        name: 'House 1 - North Pen CCTV',
        locationLabel: 'Grower House 1, North Pen',
        rtspPlain: 'rtsp://camadmin:secretpass1@192.168.10.21:554/Streaming/Channels/101',
        mjpegSlug: 'farm1-cam1',
        baseCount: 445
      },
      {
        farmId: farm1.id,
        name: 'House 1 - South Drinker CCTV',
        locationLabel: 'Grower House 1, South Drinker Line',
        rtspPlain: 'rtsp://camadmin:secretpass2@192.168.10.22:554/Streaming/Channels/101',
        mjpegSlug: 'farm1-cam2',
        baseCount: 452
      },
      {
        farmId: farm1.id,
        name: 'House 2 - Center Feeder CCTV',
        locationLabel: 'Grower House 2, Center Feeder Zone',
        rtspPlain: 'rtsp://camadmin:secretpass3@192.168.10.31:554/Streaming/Channels/101',
        mjpegSlug: 'farm1-cam3',
        baseCount: 438
      },
      {
        farmId: farm1.id,
        name: 'House 2 - East Brooder CCTV',
        locationLabel: 'Grower House 2, East Brooder Bay',
        rtspPlain: 'rtsp://camadmin:secretpass4@192.168.10.32:554/Streaming/Channels/101',
        mjpegSlug: 'farm1-cam4',
        baseCount: 440
      },
      // Farm 2 (2 cameras)
      {
        farmId: farm2.id,
        name: 'Tunnel House A - East Bay CCTV',
        locationLabel: 'Tunnel House A, Bay 1',
        rtspPlain: 'rtsp://camadmin:secretpass5@192.168.20.11:554/h264Preview_01_main',
        mjpegSlug: 'farm2-cam1',
        baseCount: 590
      },
      {
        farmId: farm2.id,
        name: 'Tunnel House B - West Drinker CCTV',
        locationLabel: 'Tunnel House B, Bay 2',
        rtspPlain: 'rtsp://camadmin:secretpass6@192.168.20.12:554/h264Preview_01_main',
        mjpegSlug: 'farm2-cam2',
        baseCount: 605
      }
    ];

    const now = new Date();
    const seededCameras = [];
    for (const c of cameraSpecs) {
      const rtspEncrypted = encryptField(c.rtspPlain);
      const camRes = await client.query(
        `INSERT INTO cameras (
           farm_id, name, rtsp_url_encrypted, location_label, active, status, last_checked_at, mjpeg_stream_url
         )
         VALUES ($1, $2, $3, $4, TRUE, 'online', $5, $6)
         RETURNING id, farm_id, name, location_label, status`,
        [
          c.farmId,
          c.name,
          rtspEncrypted,
          c.locationLabel,
          now,
          `${mockMjpegBase}/streams/${c.mjpegSlug}.mjpeg`
        ]
      );
      seededCameras.push({ ...camRes.rows[0], baseCount: c.baseCount });
    }

    // 6. Seed 1-per-minute `camera_counts` for all 6 cameras (for testing time-series charts)
    const nowMinute = truncateToMinute(now);
    for (let camIdx = 0; camIdx < seededCameras.length; camIdx += 1) {
      const cam = seededCameras[camIdx];
      for (let m = countMinutes - 1; m >= 0; m -= 1) {
        const minuteTs = new Date(nowMinute.getTime() - m * 60_000);
        const wave = Math.round(Math.sin((m + camIdx * 7) * 0.25) * 4);
        const count = Math.max(0, cam.baseCount + wave);

        await client.query(
          `INSERT INTO camera_counts (farm_id, camera_id, "timestamp", chicken_count)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (camera_id, "timestamp") DO UPDATE
             SET chicken_count = EXCLUDED.chicken_count`,
          [cam.farm_id, cam.id, minuteTs, count]
        );
      }
    }

    // 7. Seed sample `chickens`, 60-second 1Hz `tracking_records`, and `alerts` across both farms
    //    so bar/trend/trail charts have rich data across all 4 alert_types.
    const farm1Cams = seededCameras.filter((c) => c.farm_id === farm1.id);
    const farm2Cams = seededCameras.filter((c) => c.farm_id === farm2.id);

    const sampleAlertSpecs = [
      // Farm 1 (8 alerts across 4 cameras & all 4 alert types)
      {
        cam: farm1Cams[0],
        code: 'isolation',
        trackId: 101,
        hoursAgo: 0.2,
        reconErr: 0.112,
        smsStatus: 'sent',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: null
      },
      {
        cam: farm1Cams[1],
        code: 'prolonged_inactivity',
        trackId: 118,
        hoursAgo: 1.5,
        reconErr: 0.098,
        smsStatus: 'delivered',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checking',
          user: usersByUsername.laguna_staff_1,
          note: 'Heading to House 1 South Drinker now to inspect Track #118.'
        }
      },
      {
        cam: farm1Cams[2],
        code: 'erratic_movement',
        trackId: 204,
        hoursAgo: 3.2,
        reconErr: 0.145,
        smsStatus: 'sent',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checked',
          user: usersByUsername.laguna_staff_2,
          note: 'Checked Center Feeder zone. Fan louver noise startled birds briefly; flock is calm now.'
        }
      },
      {
        cam: farm1Cams[3],
        code: 'unclassified',
        trackId: 309,
        hoursAgo: 5.8,
        reconErr: 0.091,
        smsStatus: 'none',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checked',
          user: usersByUsername.laguna_manager,
          note: 'Completed visual walk-through in East Brooder Bay; feeder and water lines look normal.'
        }
      },
      {
        cam: farm1Cams[0],
        code: 'isolation',
        trackId: 142,
        hoursAgo: 11.0,
        reconErr: 0.121,
        smsStatus: 'delivered',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checked',
          user: usersByUsername.laguna_staff_1,
          note: 'Bird returned to main feeder line after morning check.'
        }
      },
      {
        cam: farm1Cams[2],
        code: 'prolonged_inactivity',
        trackId: 255,
        hoursAgo: 19.5,
        reconErr: 0.104,
        smsStatus: 'sent',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checked',
          user: usersByUsername.laguna_staff_2,
          note: 'Inspected resting bird near drinker; stood up and walked normally.'
        }
      },
      {
        cam: farm1Cams[1],
        code: 'erratic_movement',
        trackId: 177,
        hoursAgo: 36.0,
        reconErr: 0.138,
        smsStatus: 'delivered',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checked',
          user: usersByUsername.laguna_manager,
          note: 'Verified during feed delivery; no issues in pen.'
        }
      },
      {
        cam: farm1Cams[3],
        code: 'isolation',
        trackId: 331,
        hoursAgo: 62.0,
        reconErr: 0.117,
        smsStatus: 'sent',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checked',
          user: usersByUsername.laguna_staff_1,
          note: 'Checked East Brooder corner and logged shift handoff.'
        }
      },
      // Farm 2 (4 alerts across 2 cameras & all 4 alert types)
      {
        cam: farm2Cams[0],
        code: 'isolation',
        trackId: 401,
        hoursAgo: 0.4,
        reconErr: 0.119,
        smsStatus: 'sent',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: null
      },
      {
        cam: farm2Cams[1],
        code: 'prolonged_inactivity',
        trackId: 452,
        hoursAgo: 2.8,
        reconErr: 0.102,
        smsStatus: 'delivered',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checking',
          user: usersByUsername.batangas_staff_1,
          note: 'Walking over to Tunnel House B Bay 2 to inspect drinker line.'
        }
      },
      {
        cam: farm2Cams[0],
        code: 'erratic_movement',
        trackId: 489,
        hoursAgo: 9.0,
        reconErr: 0.151,
        smsStatus: 'sent',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checked',
          user: usersByUsername.batangas_staff_2,
          note: 'Checked East Bay pen; all birds moving and feeding normally.'
        }
      },
      {
        cam: farm2Cams[1],
        code: 'unclassified',
        trackId: 512,
        hoursAgo: 27.5,
        reconErr: 0.089,
        smsStatus: 'none',
        snapshotData: '/brand/sample-pen-camera.jpg',
        check: {
          status: 'checked',
          user: usersByUsername.batangas_manager,
          note: 'Pen inspection completed during morning shift handoff.'
        }
      }
    ];

    const createdAlerts = [];
    for (let idx = 0; idx < sampleAlertSpecs.length; idx += 1) {
      const spec = sampleAlertSpecs[idx];
      const detectedAt = truncateToSecond(new Date(now.getTime() - spec.hoursAgo * 3600_000));
      const windowData = buildPreAlertWindow(spec.code, detectedAt, idx);

      const chickenRes = await client.query(
        `INSERT INTO chickens (farm_id, camera_id, track_id, first_seen, last_seen)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          spec.cam.farm_id,
          spec.cam.id,
          spec.trackId,
          windowData.firstSeen,
          windowData.lastSeen
        ]
      );
      const chickenId = chickenRes.rows[0].id;

      // Write ONLY the 60 rows (1 row/second for the 60s before the alert) — never per-frame!
      for (const tr of windowData.records) {
        await client.query(
          `INSERT INTO tracking_records (farm_id, chicken_id, camera_id, "timestamp", center_x, center_y, speed)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            spec.cam.farm_id,
            chickenId,
            spec.cam.id,
            tr.timestamp,
            tr.centerX,
            tr.centerY,
            tr.speed
          ]
        );
      }

      const alertRes = await client.query(
        `INSERT INTO alerts (
           farm_id, camera_id, chicken_id, track_id, alert_type_id,
           detected_at, reconstruction_error, last_known_x, last_known_y,
           trail, chicken_count, sms_status, snapshot_data
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13)
         RETURNING id, farm_id, detected_at, sms_status`,
        [
          spec.cam.farm_id,
          spec.cam.id,
          chickenId,
          spec.trackId,
          alertTypeMap[spec.code],
          detectedAt,
          spec.reconErr,
          windowData.lastKnownX,
          windowData.lastKnownY,
          JSON.stringify(windowData.trail),
          spec.cam.baseCount,
          spec.smsStatus,
          spec.snapshotData || null
        ]
      );

      if (spec.check && spec.check.user) {
        const checkedAt = new Date(detectedAt.getTime() + 6 * 60_000);
        await client.query(
          `INSERT INTO alert_checks (
             alert_id, farm_id, status, updated_by, updated_by_username, note, updated_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (alert_id) DO NOTHING`,
          [
            alertRes.rows[0].id,
            spec.cam.farm_id,
            spec.check.status,
            spec.check.user.id,
            spec.check.user.username,
            spec.check.note || null,
            checkedAt
          ]
        );
      }

      createdAlerts.push({ ...alertRes.rows[0], code: spec.code, camName: spec.cam.name });
    }

    // 8. Seed sample `sms_queue` and `sms_usage` entries for Farm 1 and Farm 2
    const firstFarm1Alert = createdAlerts.find((a) => a.farm_id === farm1.id);
    const firstFarm2Alert = createdAlerts.find((a) => a.farm_id === farm2.id);

    if (firstFarm1Alert) {
      await client.query(
        `INSERT INTO sms_queue (
           farm_id, alert_id, recipient_user_id, message, status, attempts, provider_message_id, created_at, sent_at
         )
         VALUES ($1, $2, $3, $4, 'sent', 1, 'tb-seed-msg-001', $5, $5)
         ON CONFLICT (alert_id, recipient_user_id) DO NOTHING`,
        [
          farm1.id,
          firstFarm1Alert.id,
          usersByUsername.laguna_manager.id,
          `[CluckSense Warning] ${farm1.name} | ${firstFarm1Alert.camName}: Isolation indicator flagged. Inspect pen physically (not a diagnosis).`,
          firstFarm1Alert.detected_at
        ]
      );
      await client.query(
        `INSERT INTO sms_usage (farm_id, usage_date, sent_count)
         VALUES ($1, $2, 3)
         ON CONFLICT (farm_id, usage_date) DO UPDATE SET sent_count = EXCLUDED.sent_count`,
        [farm1.id, todayManila]
      );
    }

    if (firstFarm2Alert) {
      await client.query(
        `INSERT INTO sms_queue (
           farm_id, alert_id, recipient_user_id, message, status, attempts, provider_message_id, created_at, sent_at
         )
         VALUES ($1, $2, $3, $4, 'sent', 1, 'tb-seed-msg-002', $5, $5)
         ON CONFLICT (alert_id, recipient_user_id) DO NOTHING`,
        [
          farm2.id,
          firstFarm2Alert.id,
          usersByUsername.batangas_manager.id,
          `[CluckSense Warning] ${farm2.name} | ${firstFarm2Alert.camName}: Isolation indicator flagged. Inspect pen physically (not a diagnosis).`,
          firstFarm2Alert.detected_at
        ]
      );
      await client.query(
        `INSERT INTO sms_usage (farm_id, usage_date, sent_count)
         VALUES ($1, $2, 1)
         ON CONFLICT (farm_id, usage_date) DO UPDATE SET sent_count = EXCLUDED.sent_count`,
        [farm2.id, todayManila]
      );
    }

    await client.query('COMMIT');

    return {
      farms: [farm1, farm2],
      cameraCountsByFarm: {
        [farm1.name]: farm1Cams.length,
        [farm2.name]: farm2Cams.length
      },
      usersCount: userSpecs.length,
      alertTypesCount: ALERT_TYPE_SEEDS.length,
      alertsCount: createdAlerts.length
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  try {
    assertRequiredEnv({ requireDb: true });
  } catch (err) {
    console.error(`Configuration error: ${err.message}`);
    process.exit(1);
  }

  seedDatabase()
    .then((summary) => {
      console.log('Seeded CluckSense Supabase PostgreSQL schema successfully:');
      console.log(`- Farms: ${summary.farms.map((f) => f.name).join(' | ')}`);
      console.log(`- Cameras: ${JSON.stringify(summary.cameraCountsByFarm)}`);
      console.log(
        `- Users: ${summary.usersCount} (1 super_admin + 1 manager & 3 staff per farm)`
      );
      console.log(
        `- Alert types: ${summary.alertTypesCount} | Sample alerts: ${summary.alertsCount}`
      );
      return closePool();
    })
    .catch(async (err) => {
      logger.error('Seed script failed', err);
      await closePool();
      process.exit(1);
    });
}

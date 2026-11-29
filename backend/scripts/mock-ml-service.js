import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { BEHAVIOR_TYPES } from '../src/constants/domain.js';
import { truncateToMinute, truncateToSecond } from '../src/utils/timezone.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);

// Minimal valid 1x1 baseline JPEG frames cycled in multipart/x-mixed-replace
// so browsers render a live MJPEG stream during local development.
const VALID_JPEG_FRAMES = [
  Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64'
  ),
  Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxISEhUSEhIVFhUVFRUVFRUVFRUVFRUVFRUWFhUVFRUYHSggGBolHRUVITEhJSkrLi4uFx8zODMtNygtLisBCgoKDg0OGhAQGi0dHx0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAQABAAMBIgACEQEDEQH/xAAUAAEAAAAAAAAAAAAAAAAAAAAB/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAD/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCwAB//2Q==',
    'base64'
  )
];

/**
 * Builds a 1-per-minute sampled `camera_counts` payload (`farm_id` is derived server-side from `camera_id`).
 */
export function buildSampleCountPayload(camera, tick = 0) {
  const baseline = camera.baselineCount || 450;
  const jitter = ((tick * 3) % 7) - 3;
  const chicken_count = Math.max(1, baseline + jitter);

  return {
    camera_id: camera.id,
    chicken_count,
    timestamp: truncateToMinute(new Date()).toISOString()
  };
}

/**
 * Builds the exact ML alert payload:
 *   camera_id, track_id, behavior_type, detected_at, reconstruction_error,
 *   last_known_x, last_known_y, trail, chicken_count
 * (`farm_id` is derived server-side from `camera_id`).
 */
export function buildSampleAlertPayload(camera, index = 0) {
  const behavior_type = BEHAVIOR_TYPES[index % BEHAVIOR_TYPES.length];
  const detectedAtDate = truncateToSecond(new Date());
  const track_id = 100 + ((index * 19) % 850);

  const trail = [];
  const startX = 0.25 + ((index * 0.14) % 0.5);
  const startY = 0.3 + ((index * 0.11) % 0.45);

  for (let s = 59; s >= 0; s -= 1) {
    const ptTime = new Date(detectedAtDate.getTime() - s * 1000);
    const step = 59 - s;
    const speed =
      behavior_type === 'prolonged_inactivity'
        ? 0.006
        : behavior_type === 'erratic_movement'
          ? 0.48
          : 0.05;

    const x = Number(Math.min(0.95, Math.max(0.05, startX + Math.sin(step * 0.3) * 0.04)).toFixed(4));
    const y = Number(Math.min(0.95, Math.max(0.05, startY + Math.cos(step * 0.3) * 0.04)).toFixed(4));

    trail.push({
      t: ptTime.toISOString(),
      x,
      y,
      speed
    });
  }

  const lastPt = trail[trail.length - 1];

  return {
    camera_id: camera.id,
    track_id,
    behavior_type,
    detected_at: detectedAtDate.toISOString(),
    reconstruction_error: Number((0.088 + (index % 10) * 0.007).toFixed(4)),
    last_known_x: lastPt.x,
    last_known_y: lastPt.y,
    trail,
    chicken_count: camera.baselineCount || 450,
    snapshot_data: '/brand/sample-pen-camera.jpg'
  };
}

export async function postJson(url, apiKey, body, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-ML-API-Key': apiKey
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`HTTP ${res.status} from ${url}: ${errBody}`);
  }

  return res.json();
}

export async function fetchRegisteredCameras(backendUrl, apiKey, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(`${backendUrl}/api/ml/cameras`, {
    headers: {
      'X-ML-API-Key': apiKey
    }
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch cameras from ${backendUrl}/api/ml/cameras (HTTP ${res.status})`);
  }
  const data = await res.json();
  return data.cameras || [];
}

export async function runMockRound({
  backendUrl,
  apiKey,
  cameras,
  tick = 0,
  sendAlert = true,
  fetchImpl = globalThis.fetch
}) {
  const postedCounts = [];
  const postedAlerts = [];

  for (let i = 0; i < cameras.length; i += 1) {
    const cam = cameras[i];
    const countPayload = buildSampleCountPayload(cam, tick + i);
    const countRes = await postJson(`${backendUrl}/api/ml/counts`, apiKey, countPayload, fetchImpl);
    postedCounts.push(countRes.count);
  }

  if (sendAlert && cameras.length > 0) {
    const targetCam = cameras[tick % cameras.length];
    const alertPayload = buildSampleAlertPayload(targetCam, tick);
    const alertRes = await postJson(`${backendUrl}/api/ml/alerts`, apiKey, alertPayload, fetchImpl);
    postedAlerts.push(alertRes.alert);
  }

  return { postedCounts, postedAlerts };
}

export function startMockMjpegServer(port = 8001) {
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: 'clucksense-mock-ml-mjpeg' }));
      return;
    }

    if (req.url && req.url.startsWith('/streams/')) {
      res.writeHead(200, {
        'Content-Type': 'multipart/x-mixed-replace; boundary=frame',
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        Pragma: 'no-cache',
        Connection: 'keep-alive'
      });

      let frameIdx = 0;
      const sendFrame = () => {
        const buf = VALID_JPEG_FRAMES[frameIdx % VALID_JPEG_FRAMES.length];
        frameIdx += 1;
        res.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${buf.length}\r\n\r\n`);
        res.write(buf);
        res.write('\r\n');
      };

      sendFrame();
      const timer = setInterval(sendFrame, 1000);
      req.on('close', () => clearInterval(timer));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Stream not found' }));
  });

  return new Promise((resolve) => {
    server.listen(port, () => resolve(server));
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const onceMode = process.argv.includes('--once');
  const backendUrl = (process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 4000}`).replace(
    /\/+$/,
    ''
  );
  const apiKey = process.env.ML_SERVICE_API_KEY;
  const mjpegPort = Number(process.env.MOCK_ML_PORT || 8001);
  const countIntervalMs = Number(process.env.MOCK_COUNT_INTERVAL_MS || 60_000);

  if (!apiKey) {
    console.error('ERROR: ML_SERVICE_API_KEY must be set in backend/.env to run mock-ml-service.');
    process.exit(1);
  }

  (async () => {
    const cameras = await fetchRegisteredCameras(backendUrl, apiKey);
    if (cameras.length === 0) {
      console.error('No active cameras found. Run `npm run seed` first.');
      process.exit(1);
    }

    console.log(`Discovered ${cameras.length} active camera(s) via /api/ml/cameras.`);

    if (onceMode) {
      const result = await runMockRound({
        backendUrl,
        apiKey,
        cameras,
        tick: 0,
        sendAlert: true
      });
      console.log(
        `Posted ${result.postedCounts.length} 1-minute count(s) and ${result.postedAlerts.length} sample alert(s).`
      );
      process.exit(0);
    }

    await startMockMjpegServer(mjpegPort);
    console.log(`Mock MJPEG server streaming at http://localhost:${mjpegPort}/streams/<slug>.mjpeg`);

    let tick = 0;
    const executeTick = async () => {
      try {
        const result = await runMockRound({
          backendUrl,
          apiKey,
          cameras,
          tick,
          sendAlert: true
        });
        tick += 1;
        console.log(
          `[Minute ${tick}] Posted ${result.postedCounts.length} count(s)` +
            (result.postedAlerts.length > 0
              ? ` + alert (${result.postedAlerts[0].behaviorType} on ${result.postedAlerts[0].cameraName})`
              : '')
        );
      } catch (err) {
        console.error('Mock ML tick error:', err.message);
      }
    };

    await executeTick();
    setInterval(executeTick, countIntervalMs);
  })().catch((err) => {
    console.error('Mock ML startup failed:', err.message);
    process.exit(1);
  });
}

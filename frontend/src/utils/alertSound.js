/**
 * Lightweight Web Audio API notification sound synthesizer for live dashboard alerts.
 * Works fully offline in the PWA with zero external audio asset requests, and
 * safely no-ops in headless/test environments without AudioContext.
 */

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctor();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Unlocks Web Audio on the user's first tap/keypress so incoming Socket.IO alerts
 * received from other devices or the ML service can play sound cleanly on mobile browsers.
 */
export function unlockAlertAudio() {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore unsupported audio contexts
  }
}

const TONE_PATTERNS = {
  chime: [
    { freq: 587.33, start: 0, duration: 0.18, type: 'sine' },
    { freq: 880, start: 0.14, duration: 0.28, type: 'sine' }
  ],
  beep: [
    { freq: 880, start: 0, duration: 0.11, type: 'triangle' },
    { freq: 880, start: 0.16, duration: 0.13, type: 'triangle' }
  ],
  urgent: [
    { freq: 740, start: 0, duration: 0.11, type: 'triangle' },
    { freq: 987.77, start: 0.13, duration: 0.11, type: 'triangle' },
    { freq: 1174.66, start: 0.26, duration: 0.22, type: 'triangle' }
  ]
};

export const ALERT_SOUND_OPTIONS = [
  { id: 'chime', label: 'Soft chime', description: 'Calm two-note bell for routine monitoring' },
  { id: 'beep', label: 'Double beep', description: 'Crisp two-beat alert ping for noisy pens' },
  { id: 'urgent', label: 'Urgent pulse', description: 'Three-note attention tone for active shifts' }
];

export function playAlertSound({ tone = 'chime', volume = 0.7 } = {}) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    const pattern = TONE_PATTERNS[tone] || TONE_PATTERNS.chime;
    const clampedVol = Math.min(1, Math.max(0.05, Number(volume) || 0.7)) * 0.26;
    const now = ctx.currentTime;

    for (const note of pattern) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.0001, now + note.start);
      gain.gain.linearRampToValueAtTime(clampedVol, now + note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }

    return true;
  } catch {
    return false;
  }
}

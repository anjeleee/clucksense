const STORAGE_TOKEN_KEY = 'clucksense_jwt';
let memoryToken = null;

export function getApiBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL || '';
  return configured.replace(/\/+$/, '');
}

/**
 * Resolves a backend-proxied HTTP(S) MJPEG stream URL strictly from a short-lived signed
 * stream ticket path (`/api/cameras/:id/stream?ticket=...`) returned by Express after
 * JWT and farm checks. Never serves or accepts raw `mjpeg_stream_url` or `rtsp://` URLs.
 */
export function resolveMjpegStreamUrl(cameraId, proxyStreamPath = '') {
  if (!cameraId || !proxyStreamPath || typeof proxyStreamPath !== 'string') {
    return null;
  }

  const trimmed = proxyStreamPath.trim();
  if (!trimmed || /^(?:rtsps?|https?):/i.test(trimmed) || trimmed.startsWith('//')) {
    return null;
  }

  const expectedPrefix = `/api/cameras/${encodeURIComponent(cameraId)}/stream?`;
  if (!trimmed.startsWith(expectedPrefix)) {
    return null;
  }

  const params = new URLSearchParams(trimmed.slice(expectedPrefix.length));
  if (!params.get('ticket')) {
    return null;
  }

  return `${getApiBaseUrl()}${trimmed}`;
}

export function getStoredToken() {
  if (memoryToken) return memoryToken;
  try {
    return window.localStorage.getItem(STORAGE_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  memoryToken = token || null;
  try {
    if (token) {
      window.localStorage.setItem(STORAGE_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(STORAGE_TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Calls our Express API exclusively (never Supabase directly).
 * Includes `credentials: 'include'` so rotating httpOnly refresh cookies work seamlessly.
 */
export async function apiRequest(path, { method = 'GET', body, token, skipRefresh = false } = {}) {
  const activeToken = token !== undefined ? token : getStoredToken();
  const headers = {
    Accept: 'application/json'
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  // On 401 for authenticated non-auth requests, try silent rotation via httpOnly refresh cookie once
  if (
    response.status === 401 &&
    !skipRefresh &&
    !path.startsWith('/api/auth/')
  ) {
    try {
      const refreshRes = await fetch(`${getApiBaseUrl()}/api/auth/refresh`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        credentials: 'include'
      });
      if (refreshRes.ok) {
        const refreshData = await refreshRes.json();
        if (refreshData?.token) {
          setStoredToken(refreshData.token);
          return apiRequest(path, {
            method,
            body,
            token: refreshData.token,
            skipRefresh: true
          });
        }
      }
    } catch {
      // Fall through to original 401 handling
    }
  }

  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    const error = new Error(payload?.error || `Request failed with status ${response.status}`);
    error.status = response.status;
    throw error;
  }

  return payload;
}

export function withFarmQuery(path, farmId) {
  if (!farmId) return path;
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}farmId=${encodeURIComponent(farmId)}`;
}

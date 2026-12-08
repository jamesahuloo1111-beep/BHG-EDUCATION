import type { ZoomConnectionStatus } from '../types/lms.ts';
import { getDb, saveDb, type LmsDatabase } from './db.ts';

function getZoomEnv() {
  const clientId = process.env.ZOOM_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.ZOOM_CLIENT_SECRET?.trim() || '';
  const accountId = process.env.ZOOM_ACCOUNT_ID?.trim() || '';
  return { clientId, clientSecret, accountId };
}

export function getZoomRedirectUri(): string {
  const rawAppUrl = process.env.APP_URL?.trim() || 'http://localhost:3000';
  const base = rawAppUrl.replace(/\/+$/, '');
  return `${base}/api/zoom/oauth/callback`;
}

export function getZoomConnectionStatus(db: LmsDatabase): ZoomConnectionStatus {
  const { clientId, clientSecret, accountId } = getZoomEnv();
  const redirectUri = getZoomRedirectUri();

  if (!clientId || !clientSecret) {
    return {
      configured: false,
      connected: false,
      mode: 'unconfigured',
      redirectUri,
    };
  }

  if (accountId) {
    return {
      configured: true,
      connected: true,
      mode: 's2s',
      accountEmail: db.zoomAuth?.accountEmail || 'Server-to-Server Zoom App',
      connectedBy: db.zoomAuth?.connectedBy || 'System Environment',
      connectedAt: db.zoomAuth?.connectedAt,
      redirectUri,
    };
  }

  if (db.zoomAuth?.accessToken) {
    return {
      configured: true,
      connected: true,
      mode: 'oauth',
      accountEmail: db.zoomAuth.accountEmail,
      connectedBy: db.zoomAuth.connectedBy,
      connectedAt: db.zoomAuth.connectedAt,
      redirectUri,
    };
  }

  return {
    configured: true,
    connected: false,
    mode: 'oauth',
    redirectUri,
  };
}

export function buildZoomOAuthAuthorizeUrl(state: string): string {
  const { clientId, clientSecret } = getZoomEnv();
  if (!clientId || !clientSecret) {
    throw new Error(
      'Zoom OAuth is not configured on the server yet. Add ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET in Settings > Secrets.'
    );
  }
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: getZoomRedirectUri(),
    state,
  });
  return `https://zoom.us/oauth/authorize?${params.toString()}`;
}

function getZoomBasicAuthHeader(): string {
  const { clientId, clientSecret } = getZoomEnv();
  const encoded = Buffer.from(`${clientId}:${clientSecret}`, 'utf-8').toString('base64');
  return `Basic ${encoded}`;
}

async function fetchZoomUserEmail(accessToken: string): Promise<string | undefined> {
  try {
    const res = await fetch('https://api.zoom.us/v2/users/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { email?: string; display_name?: string };
    return data.email || data.display_name || undefined;
  } catch {
    return undefined;
  }
}

export async function exchangeZoomOAuthCode(code: string, connectedBy: string): Promise<{ accountEmail?: string }> {
  const { clientId, clientSecret } = getZoomEnv();
  if (!clientId || !clientSecret) {
    throw new Error('ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET are required on the server.');
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: getZoomRedirectUri(),
  });

  const res = await fetch('https://zoom.us/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: getZoomBasicAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    reason?: string;
    error?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(data.reason || data.error || `Zoom OAuth token exchange failed (${res.status}).`);
  }

  const expiresInMs = Math.max(300, Number(data.expires_in) || 3600) * 1000;
  const accountEmail = await fetchZoomUserEmail(data.access_token);

  const db = getDb();
  db.zoomAuth = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + expiresInMs,
    accountEmail,
    connectedBy,
    connectedAt: new Date().toISOString(),
  };
  saveDb(db);

  return { accountEmail };
}

async function fetchServerToServerZoomToken(db: LmsDatabase, accountId: string): Promise<string> {
  if (db.zoomAuth?.accessToken && db.zoomAuth.expiresAt > Date.now() + 60_000 && !db.zoomAuth.refreshToken) {
    return db.zoomAuth.accessToken;
  }

  const body = new URLSearchParams({
    grant_type: 'account_credentials',
    account_id: accountId,
  });

  const res = await fetch('https://zoom.us/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: getZoomBasicAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    reason?: string;
    error?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(data.reason || data.error || `Zoom Server-to-Server token request failed (${res.status}).`);
  }

  const expiresInMs = Math.max(300, Number(data.expires_in) || 3600) * 1000;
  db.zoomAuth = {
    accessToken: data.access_token,
    expiresAt: Date.now() + expiresInMs,
    accountEmail: db.zoomAuth?.accountEmail || 'Server-to-Server Zoom App',
    connectedBy: 'System Environment',
    connectedAt: db.zoomAuth?.connectedAt || new Date().toISOString(),
  };
  saveDb(db);
  return data.access_token;
}

async function getValidZoomAccessToken(db: LmsDatabase): Promise<string> {
  const { clientId, clientSecret, accountId } = getZoomEnv();
  if (!clientId || !clientSecret) {
    throw new Error(
      'Zoom API credentials are not configured yet. Add ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET in Settings > Secrets, then connect your Zoom account.'
    );
  }

  if (accountId) {
    return fetchServerToServerZoomToken(db, accountId);
  }

  if (!db.zoomAuth?.accessToken) {
    throw new Error(
      'Zoom account is not connected yet. Click "Connect Zoom Account" in Schedule & Reminders to authorize Zoom.'
    );
  }

  if (db.zoomAuth.expiresAt > Date.now() + 60_000) {
    return db.zoomAuth.accessToken;
  }

  if (!db.zoomAuth.refreshToken) {
    throw new Error('Zoom OAuth session expired. Please reconnect your Zoom account.');
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: db.zoomAuth.refreshToken,
  });

  const res = await fetch('https://zoom.us/oauth/token', {
    method: 'POST',
    headers: {
      Authorization: getZoomBasicAuthHeader(),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    reason?: string;
    error?: string;
  };

  if (!res.ok || !data.access_token) {
    db.zoomAuth = undefined;
    saveDb(db);
    throw new Error(
      data.reason || data.error || 'Zoom OAuth authorization expired. Please reconnect your Zoom account.'
    );
  }

  const expiresInMs = Math.max(300, Number(data.expires_in) || 3600) * 1000;
  db.zoomAuth = {
    ...db.zoomAuth,
    accessToken: data.access_token,
    refreshToken: data.refresh_token || db.zoomAuth.refreshToken,
    expiresAt: Date.now() + expiresInMs,
  };
  saveDb(db);
  return data.access_token;
}

export function formatZoomMeetingIdDisplay(rawId: string | number): string {
  const digits = String(rawId).replace(/\D/g, '');
  if (digits.length === 11) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  return String(rawId);
}

export interface CreateZoomMeetingInput {
  topic: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  durationMinutes: number;
  agenda?: string;
}

export interface CreatedZoomMeetingResult {
  zoomMeetingId: string;
  rawZoomId: string;
  zoomLink: string;
  passcode: string;
}

export async function createZoomMeetingApi(
  db: LmsDatabase,
  input: CreateZoomMeetingInput
): Promise<CreatedZoomMeetingResult> {
  const token = await getValidZoomAccessToken(db);
  const startTimeLocal = `${input.date}T${input.time}:00`;

  const res = await fetch('https://api.zoom.us/v2/users/me/meetings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      topic: input.topic,
      type: 2, // Scheduled meeting
      start_time: startTimeLocal,
      duration: input.durationMinutes,
      timezone: 'Africa/Accra',
      agenda: input.agenda || input.topic,
      settings: {
        host_video: true,
        participant_video: true,
        join_before_host: false,
        waiting_room: true,
        mute_upon_entry: true,
      },
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    id?: number | string;
    join_url?: string;
    password?: string;
    message?: string;
    code?: number;
  };

  if (!res.ok || !data.id || !data.join_url) {
    throw new Error(data.message || `Zoom API failed to create meeting (HTTP ${res.status}).`);
  }

  const rawZoomId = String(data.id);
  return {
    rawZoomId,
    zoomMeetingId: formatZoomMeetingIdDisplay(rawZoomId),
    zoomLink: data.join_url,
    passcode: data.password || 'Check Zoom Invite',
  };
}

export async function updateZoomMeetingApi(
  db: LmsDatabase,
  zoomMeetingId: string,
  input: {
    topic: string;
    date: string;
    time: string;
    durationMinutes: number;
    agenda?: string;
  }
): Promise<void> {
  const token = await getValidZoomAccessToken(db);
  const compactId = zoomMeetingId.replace(/\D/g, '') || zoomMeetingId;
  const startTimeLocal = `${input.date}T${input.time}:00`;

  const res = await fetch(`https://api.zoom.us/v2/meetings/${encodeURIComponent(compactId)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      topic: input.topic,
      type: 2,
      start_time: startTimeLocal,
      duration: input.durationMinutes,
      timezone: 'Africa/Accra',
      agenda: input.agenda || input.topic,
    }),
  });

  if (!res.ok && res.status !== 204) {
    const errData = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(errData.message || `Zoom API failed to update meeting (HTTP ${res.status}).`);
  }
}

export async function deleteZoomMeetingApi(db: LmsDatabase, zoomMeetingId: string): Promise<void> {
  const token = await getValidZoomAccessToken(db);
  const compactId = zoomMeetingId.replace(/\D/g, '') || zoomMeetingId;

  const res = await fetch(`https://api.zoom.us/v2/meetings/${encodeURIComponent(compactId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  // 204 No Content or 404 Already Deleted both succeed cleanly
  if (!res.ok && res.status !== 204 && res.status !== 404) {
    const errData = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(errData.message || `Zoom API failed to delete meeting (HTTP ${res.status}).`);
  }
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface RemoteKvConfig {
  configured: boolean;
  url: string;
  token: string;
  provider: 'upstash_kv' | 'none';
}

export interface PersistedEnvelope<T> {
  schemaVersion: 1;
  savedAt: string;
  sha256: string;
  data: T;
}

export interface StorageDiagnostics {
  backend: 'upstash_kv' | 'local_persistent_disk' | 'ephemeral_tmp';
  durable: boolean;
  remoteConfigured: boolean;
  lastSavedAt: string | null;
  lastHydratedAt: string | null;
  lastError: string | null;
  integrityOk: boolean;
  backupCount: number;
}

export function getRemoteKvConfig(): RemoteKvConfig {
  const url = (
    process.env.KV_REST_API_URL ||
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.BHG_KV_REST_URL ||
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const token = (
    process.env.KV_REST_API_TOKEN ||
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.BHG_KV_REST_TOKEN ||
    ''
  ).trim();

  if (url && token && /^https?:\/\//i.test(url)) {
    return {
      configured: true,
      url,
      token,
      provider: 'upstash_kv',
    };
  }
  return {
    configured: false,
    url: '',
    token: '',
    provider: 'none',
  };
}

export async function runRemoteKvCommand<T = unknown>(
  command: Array<string | number>,
  timeoutMs = 8000
): Promise<{ ok: true; result: T } | { ok: false; error: string }> {
  const cfg = getRemoteKvConfig();
  if (!cfg.configured) {
    return { ok: false, error: 'Remote KV is not configured.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(command),
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: { result?: T; error?: string } = {};
    try {
      parsed = text ? (JSON.parse(text) as { result?: T; error?: string }) : {};
    } catch {
      return { ok: false, error: `Invalid remote KV JSON response (${res.status}).` };
    }
    if (!res.ok || parsed.error) {
      return { ok: false, error: parsed.error || `Remote KV request failed (${res.status}).` };
    }
    return { ok: true, result: parsed.result as T };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Remote KV network error.' };
  } finally {
    clearTimeout(timer);
  }
}

const REMOTE_BLOB_CHUNK_BYTES = 1_500_000; // ~2 MB base64 per Redis key (well under Upstash & Vercel limits)

interface ChunkedBlobManifest {
  __chunked: true;
  chunkCount: number;
  totalBytes: number;
}

export type PersistedBlobNamespace = 'teacher-docs' | 'student-docs' | 'classroom-materials' | 'exam-media';

export async function savePersistedBlob(
  namespace: PersistedBlobNamespace,
  storageFileName: string,
  buffer: Buffer
): Promise<boolean> {
  const cfg = getRemoteKvConfig();
  if (!cfg.configured) return false;
  const key = `bhg:blob:${namespace}:${storageFileName}`;

  if (buffer.length <= REMOTE_BLOB_CHUNK_BYTES) {
    const res = await runRemoteKvCommand(['SET', key, buffer.toString('base64')], 15_000);
    if ('error' in res) {
      console.error(`[BHG-STORAGE] Failed persisting remote blob ${key}:`, res.error);
      return false;
    }
    return true;
  }

  const chunkCount = Math.ceil(buffer.length / REMOTE_BLOB_CHUNK_BYTES);
  for (let i = 0; i < chunkCount; i++) {
    const slice = buffer.subarray(i * REMOTE_BLOB_CHUNK_BYTES, (i + 1) * REMOTE_BLOB_CHUNK_BYTES);
    const chunkKey = `${key}:chunk:${i}`;
    const res = await runRemoteKvCommand(['SET', chunkKey, slice.toString('base64')], 15_000);
    if ('error' in res) {
      console.error(`[BHG-STORAGE] Failed persisting remote blob chunk ${chunkKey}:`, res.error);
      return false;
    }
  }

  const manifest: ChunkedBlobManifest = {
    __chunked: true,
    chunkCount,
    totalBytes: buffer.length,
  };
  const metaRes = await runRemoteKvCommand(['SET', key, JSON.stringify(manifest)], 10_000);
  if ('error' in metaRes) {
    console.error(`[BHG-STORAGE] Failed persisting remote blob manifest ${key}:`, metaRes.error);
    return false;
  }
  return true;
}

export async function loadPersistedBlob(
  namespace: PersistedBlobNamespace,
  storageFileName: string
): Promise<Buffer | null> {
  const cfg = getRemoteKvConfig();
  if (!cfg.configured) return null;
  const key = `bhg:blob:${namespace}:${storageFileName}`;
  const res = await runRemoteKvCommand<string | null>(['GET', key], 15_000);
  if (!res.ok || typeof res.result !== 'string' || !res.result) {
    return null;
  }

  if (res.result.startsWith('{')) {
    try {
      const manifest = JSON.parse(res.result) as Partial<ChunkedBlobManifest>;
      if (manifest.__chunked && typeof manifest.chunkCount === 'number' && manifest.chunkCount > 0) {
        const chunks: Buffer[] = [];
        for (let i = 0; i < manifest.chunkCount; i++) {
          const chunkRes = await runRemoteKvCommand<string | null>(['GET', `${key}:chunk:${i}`], 15_000);
          if (!chunkRes.ok || typeof chunkRes.result !== 'string') {
            return null;
          }
          chunks.push(Buffer.from(chunkRes.result, 'base64'));
        }
        return Buffer.concat(chunks);
      }
    } catch {
      // Fall through to legacy base64 decode
    }
  }

  try {
    return Buffer.from(res.result, 'base64');
  } catch {
    return null;
  }
}

export async function deletePersistedBlob(
  namespace: PersistedBlobNamespace,
  storageFileName: string
): Promise<void> {
  const cfg = getRemoteKvConfig();
  if (!cfg.configured) return;
  const key = `bhg:blob:${namespace}:${storageFileName}`;
  const existing = await runRemoteKvCommand<string | null>(['GET', key], 5_000).catch(() => null);
  if (existing && existing.ok && typeof existing.result === 'string' && existing.result.startsWith('{')) {
    try {
      const manifest = JSON.parse(existing.result) as Partial<ChunkedBlobManifest>;
      if (manifest.__chunked && typeof manifest.chunkCount === 'number') {
        for (let i = 0; i < manifest.chunkCount; i++) {
          await runRemoteKvCommand(['DEL', `${key}:chunk:${i}`], 5_000).catch(() => {});
        }
      }
    } catch {
      // ignore parse error
    }
  }
  await runRemoteKvCommand(['DEL', key], 5_000).catch(() => {});
}

export function computeSha256(payload: string): string {
  return crypto.createHash('sha256').update(payload, 'utf-8').digest('hex');
}

export function wrapIntegrityEnvelope<T>(data: T): { raw: string; envelope: PersistedEnvelope<T> } {
  const serializedData = JSON.stringify(data);
  const sha256 = computeSha256(serializedData);
  const envelope: PersistedEnvelope<T> = {
    schemaVersion: 1,
    savedAt: new Date().toISOString(),
    sha256,
    data,
  };
  return { raw: JSON.stringify(envelope), envelope };
}

export function unwrapIntegrityEnvelope<T>(
  raw: string,
  validator: (candidate: unknown) => candidate is T
): { ok: true; data: T; savedAt: string | null } | { ok: false; reason: string } {
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedEnvelope<unknown>> | Record<string, unknown>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      'schemaVersion' in parsed &&
      parsed.schemaVersion === 1 &&
      'data' in parsed &&
      typeof parsed.sha256 === 'string'
    ) {
      const expectedHash = computeSha256(JSON.stringify(parsed.data));
      if (expectedHash !== parsed.sha256) {
        return { ok: false, reason: 'Checksum mismatch (corrupted database payload).' };
      }
      if (!validator(parsed.data)) {
        return { ok: false, reason: 'Database integrity schema check failed.' };
      }
      return {
        ok: true,
        data: parsed.data,
        savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : null,
      };
    }
    // Backwards-compatible raw LmsDatabase JSON (legacy bhg-lms.json format)
    if (validator(parsed)) {
      return { ok: true, data: parsed, savedAt: null };
    }
    return { ok: false, reason: 'Unrecognized or incomplete database structure.' };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'Malformed JSON payload.' };
  }
}

export function writeFileAtomically(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

export function countLocalBackups(dataDir: string): number {
  const backupDir = path.join(dataDir, 'backups');
  if (!fs.existsSync(backupDir)) return 0;
  try {
    return fs
      .readdirSync(backupDir)
      .filter((name) => name.endsWith('.json') && name.startsWith('bhg-lms.'))
      .length;
  } catch {
    return 0;
  }
}

export function listLocalBackupsNewestFirst(dataDir: string): string[] {
  const backupDir = path.join(dataDir, 'backups');
  if (!fs.existsSync(backupDir)) return [];
  try {
    return fs
      .readdirSync(backupDir)
      .filter((name) => name.endsWith('.json') && name.startsWith('bhg-lms.'))
      .map((name) => {
        const full = path.join(backupDir, name);
        const stat = fs.statSync(full);
        return { full, mtimeMs: stat.mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
      .map((item) => item.full);
  } catch {
    return [];
  }
}

export function writeRotatingLocalBackup(
  dataDir: string,
  jsonContent: string,
  maxAutoBackups = 8
): void {
  try {
    const backupDir = path.join(dataDir, 'backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = path.join(backupDir, `bhg-lms.auto-${stamp}.json`);
    writeFileAtomically(target, jsonContent);

    // Prune only automated rolling backups; never delete manual/pre-repair backups
    const autoFiles = fs
      .readdirSync(backupDir)
      .filter((name) => name.startsWith('bhg-lms.auto-') && name.endsWith('.json'))
      .map((name) => {
        const full = path.join(backupDir, name);
        return { full, mtimeMs: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const stale of autoFiles.slice(maxAutoBackups)) {
      try {
        fs.unlinkSync(stale.full);
      } catch {
        // ignore prune errors
      }
    }
  } catch {
    // non-fatal backup error
  }
}

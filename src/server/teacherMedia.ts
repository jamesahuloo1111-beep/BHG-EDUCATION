import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import {
  isRemoteStorageConfigured,
  resolveWritableDataDir,
  sanitizeText,
  signScopedToken,
  verifyScopedToken,
  type StoredTeacherDocument,
  type StoredTeacherMediaAsset,
} from './db.ts';
import { loadPersistedBlob, runRemoteKvCommand, savePersistedBlob } from './storage.ts';
import type { TeacherDocumentMimeType } from '../types/lms.ts';

export type TeacherUploadSlot = 'photo' | 'cv' | 'video' | 'certificate';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CV_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_CERT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_CHUNK_RAW_BYTES = 2 * 1024 * 1024; // 2 MB raw per chunk

export interface StagedMediaReceipt {
  uploadSessionId: string;
  slot: TeacherUploadSlot;
  id: string;
  originalName: string;
  mimeType: TeacherDocumentMimeType;
  sizeBytes: number;
  uploadedAt: string;
  storageFileName: string;
}

export function getTeacherDocsDir(): string {
  const dir = path.join(resolveWritableDataDir(), 'teacher-docs');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getStagingDir(): string {
  const dir = path.join(getTeacherDocsDir(), '.staging');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function resolveSafeTeacherDocPath(storageFileName: string): string {
  const baseDir = path.resolve(getTeacherDocsDir());
  const clean = path.basename(storageFileName);
  if (!clean || clean !== storageFileName || clean.includes('..')) {
    throw new Error('Invalid document path.');
  }
  const resolved = path.resolve(baseDir, clean);
  if (!resolved.startsWith(`${baseDir}${path.sep}`)) {
    throw new Error('Invalid document storage reference.');
  }
  return resolved;
}

export function normalizeTeacherMimeType(
  rawMime: string,
  originalName: string
): TeacherDocumentMimeType | null {
  const lowerMime = rawMime.trim().toLowerCase();
  const lowerName = originalName.trim().toLowerCase();

  if (lowerMime === 'application/pdf') return 'application/pdf';
  if (lowerMime === 'application/msword') return 'application/msword';
  if (
    lowerMime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lowerMime === 'image/jpeg' || lowerMime === 'image/jpg') return 'image/jpeg';
  if (lowerMime === 'image/png') return 'image/png';
  if (lowerMime === 'image/webp') return 'image/webp';
  if (lowerMime === 'video/mp4') return 'video/mp4';
  if (lowerMime === 'video/quicktime' || lowerMime === 'video/mov') return 'video/quicktime';
  if (lowerMime === 'video/webm') return 'video/webm';

  // Fallback by file extension when browser omits MIME type (e.g. .doc/.docx/.mov on some devices)
  if (!lowerMime || lowerMime === 'application/octet-stream') {
    if (lowerName.endsWith('.pdf')) return 'application/pdf';
    if (lowerName.endsWith('.doc')) return 'application/msword';
    if (lowerName.endsWith('.docx')) {
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    }
    if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
    if (lowerName.endsWith('.png')) return 'image/png';
    if (lowerName.endsWith('.webp')) return 'image/webp';
    if (lowerName.endsWith('.mp4')) return 'video/mp4';
    if (lowerName.endsWith('.mov')) return 'video/quicktime';
    if (lowerName.endsWith('.webm')) return 'video/webm';
  }
  return null;
}

function getExtensionForMime(mime: TeacherDocumentMimeType): string {
  switch (mime) {
    case 'application/pdf':
      return 'pdf';
    case 'application/msword':
      return 'doc';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'docx';
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    case 'video/mp4':
      return 'mp4';
    case 'video/quicktime':
      return 'mov';
    case 'video/webm':
      return 'webm';
  }
}

export function isMimeAllowedForSlot(slot: TeacherUploadSlot, mime: TeacherDocumentMimeType): boolean {
  if (slot === 'cv') {
    return (
      mime === 'application/pdf' ||
      mime === 'application/msword' ||
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
  }
  if (slot === 'photo') {
    return mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
  }
  if (slot === 'video') {
    return mime === 'video/mp4' || mime === 'video/quicktime' || mime === 'video/webm';
  }
  // supporting certificates
  return (
    mime === 'application/pdf' ||
    mime === 'application/msword' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'image/jpeg' ||
    mime === 'image/png' ||
    mime === 'image/webp'
  );
}

export function getMaxBytesForSlot(slot: TeacherUploadSlot): number {
  if (slot === 'photo') return MAX_PHOTO_BYTES;
  if (slot === 'cv') return MAX_CV_BYTES;
  if (slot === 'video') return MAX_VIDEO_BYTES;
  return MAX_CERT_BYTES;
}

export function verifyMagicBytes(buf: Buffer, mime: TeacherDocumentMimeType): boolean {
  if (buf.length < 12) return false;
  switch (mime) {
    case 'application/pdf':
      return buf.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'application/msword':
      // OLE2 Compound Binary File header
      return (
        buf[0] === 0xd0 &&
        buf[1] === 0xcf &&
        buf[2] === 0x11 &&
        buf[3] === 0xe0 &&
        buf[4] === 0xa1 &&
        buf[5] === 0xb1 &&
        buf[6] === 0x1a &&
        buf[7] === 0xe1
      );
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      // OOXML ZIP container
      return buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05) && (buf[3] === 0x04 || buf[3] === 0x06);
    case 'image/png':
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/webp':
      return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
    case 'video/mp4':
    case 'video/quicktime': {
      // ISO Base Media / QuickTime box marker at bytes 4..8
      const box = buf.subarray(4, 8).toString('ascii');
      return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'pnot', 'skip'].includes(box);
    }
    case 'video/webm':
      // EBML header for Matroska / WebM
      return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
  }
}

export async function validateAndPersistTeacherBuffer(params: {
  slot: TeacherUploadSlot;
  originalName: string;
  rawMimeType: string;
  buffer: Buffer;
}): Promise<
  | {
      ok: true;
      asset: StoredTeacherDocument;
    }
  | { ok: false; error: string }
> {
  const cleanName = sanitizeText(params.originalName, 140).replace(/[^\w.\-\s()]/g, '_') || 'upload';
  const normalizedMime = normalizeTeacherMimeType(params.rawMimeType, cleanName);
  if (!normalizedMime || !isMimeAllowedForSlot(params.slot, normalizedMime)) {
    const expectedLabel =
      params.slot === 'cv'
        ? 'PDF, DOC, or DOCX'
        : params.slot === 'photo'
          ? 'JPG, JPEG, PNG, or WEBP'
          : params.slot === 'video'
            ? 'MP4, MOV, or WEBM'
            : 'PDF, DOC, DOCX, PNG, JPG, or WEBP';
    return {
      ok: false,
      error: `Unsupported file type for "${cleanName}". Please upload ${expectedLabel}.`,
    };
  }

  const maxBytes = getMaxBytesForSlot(params.slot);
  if (params.buffer.length < 12 || params.buffer.length > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      ok: false,
      error: `"${cleanName}" must be a valid non-empty file under ${maxMb} MB.`,
    };
  }

  if (!verifyMagicBytes(params.buffer, normalizedMime)) {
    return {
      ok: false,
      error: `"${cleanName}" file content does not match the declared ${normalizedMime} format.`,
    };
  }

  const ext = getExtensionForMime(normalizedMime);
  const prefix =
    params.slot === 'cv'
      ? 'cv'
      : params.slot === 'photo'
        ? 'photo'
        : params.slot === 'video'
          ? 'vid'
          : 'doc';
  const id = `${prefix}_${crypto.randomUUID()}`;
  const storageFileName = `${id}.${ext}`;
  const targetPath = resolveSafeTeacherDocPath(storageFileName);

  fs.writeFileSync(targetPath, params.buffer);
  if (isRemoteStorageConfigured()) {
    const persisted = await savePersistedBlob('teacher-docs', storageFileName, params.buffer);
    if (!persisted) {
      try {
        fs.unlinkSync(targetPath);
      } catch {
        // ignore cleanup error
      }
      return {
        ok: false,
        error: `Unable to save "${cleanName}" to persistent cloud storage. Please try again.`,
      };
    }
  }

  return {
    ok: true,
    asset: {
      id,
      kind: params.slot,
      originalName: cleanName,
      mimeType: normalizedMime,
      sizeBytes: params.buffer.length,
      uploadedAt: new Date().toISOString(),
      verified: false,
      storageFileName,
    },
  };
}

export async function validateAndPersistInlineTeacherFile(
  slot: TeacherUploadSlot,
  rawFile: unknown
): Promise<{ ok: true; asset: StoredTeacherDocument } | { ok: false; error: string }> {
  if (!rawFile || typeof rawFile !== 'object') {
    return { ok: false, error: 'Missing file upload payload.' };
  }
  const rec = rawFile as Record<string, unknown>;
  const originalName = typeof rec.originalName === 'string' ? rec.originalName : 'file';
  const rawMimeType = typeof rec.mimeType === 'string' ? rec.mimeType : '';
  const b64 = typeof rec.base64Data === 'string' ? rec.base64Data.trim() : '';
  if (!b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
    return { ok: false, error: `Invalid file encoding for "${originalName}".` };
  }
  const buffer = Buffer.from(b64, 'base64');
  return validateAndPersistTeacherBuffer({ slot, originalName, rawMimeType, buffer });
}

export function createTeacherUploadSessionToken(email: string): {
  uploadSessionId: string;
  uploadToken: string;
} {
  const uploadSessionId = `up_${crypto.randomUUID()}`;
  const uploadToken = signScopedToken(
    'teacher_upload_session',
    { uploadSessionId, email: email.toLowerCase() },
    45 * 60 * 1000
  );
  return { uploadSessionId, uploadToken };
}

export function verifyTeacherUploadSessionToken(
  token: string
): { uploadSessionId: string; email: string } | null {
  return verifyScopedToken<{ uploadSessionId: string; email: string }>('teacher_upload_session', token);
}

export function signStagedMediaReceipt(receipt: StagedMediaReceipt): string {
  return signScopedToken('teacher_media_receipt', receipt as unknown as Record<string, unknown>, 45 * 60 * 1000);
}

export function verifyStagedMediaReceipt(
  token: string,
  expectedSessionId: string,
  expectedSlot: TeacherUploadSlot
): StoredTeacherDocument | null {
  const parsed = verifyScopedToken<Record<string, unknown>>(
    'teacher_media_receipt',
    token
  ) as unknown as StagedMediaReceipt | null;
  if (!parsed) return null;
  if (parsed.uploadSessionId !== expectedSessionId || parsed.slot !== expectedSlot) {
    return null;
  }
  return {
    id: parsed.id,
    kind: parsed.slot,
    originalName: parsed.originalName,
    mimeType: parsed.mimeType,
    sizeBytes: parsed.sizeBytes,
    uploadedAt: parsed.uploadedAt,
    verified: false,
    storageFileName: parsed.storageFileName,
  };
}

export async function storeStagedChunkAndMaybeFinalize(params: {
  uploadSessionId: string;
  slot: TeacherUploadSlot;
  fileKey: string;
  originalName: string;
  rawMimeType: string;
  chunkIndex: number;
  totalChunks: number;
  base64Chunk: string;
}): Promise<
  | { ok: true; completed: false; receivedChunk: number }
  | { ok: true; completed: true; receiptToken: string; asset: StoredTeacherMediaAsset | StoredTeacherDocument }
  | { ok: false; error: string }
> {
  const { uploadSessionId, slot, originalName, rawMimeType, chunkIndex, totalChunks, base64Chunk } = params;
  const safeFileKey = params.fileKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (!safeFileKey) {
    return { ok: false, error: 'Invalid upload file key.' };
  }
  if (!Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 30) {
    return { ok: false, error: 'Invalid upload chunk count.' };
  }
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= totalChunks) {
    return { ok: false, error: 'Invalid upload chunk index.' };
  }
  if (!base64Chunk || !/^[A-Za-z0-9+/=]+$/.test(base64Chunk)) {
    return { ok: false, error: 'Invalid chunk encoding.' };
  }

  const chunkBuf = Buffer.from(base64Chunk, 'base64');
  if (chunkBuf.length === 0 || chunkBuf.length > MAX_CHUNK_RAW_BYTES) {
    return { ok: false, error: 'Upload chunk size exceeds limit.' };
  }

  // Single-chunk fast path (no staging round-trip needed)
  if (totalChunks === 1 && chunkIndex === 0) {
    const persisted = await validateAndPersistTeacherBuffer({
      slot,
      originalName,
      rawMimeType,
      buffer: chunkBuf,
    });
    if ('error' in persisted) return { ok: false, error: persisted.error };
    const receiptToken = signStagedMediaReceipt({
      uploadSessionId,
      slot,
      id: persisted.asset.id,
      originalName: persisted.asset.originalName,
      mimeType: persisted.asset.mimeType,
      sizeBytes: persisted.asset.sizeBytes,
      uploadedAt: persisted.asset.uploadedAt,
      storageFileName: persisted.asset.storageFileName,
    });
    return { ok: true, completed: true, receiptToken, asset: persisted.asset };
  }

  const remote = isRemoteStorageConfigured();
  const stagePrefix = `bhg:tstage:${uploadSessionId}:${safeFileKey}`;
  const localStageDir = path.join(getStagingDir(), `${uploadSessionId}_${safeFileKey}`);

  if (remote) {
    const setRes = await runRemoteKvCommand(['SET', `${stagePrefix}:${chunkIndex}`, base64Chunk, 'EX', 2400], 15_000);
    if ('error' in setRes) {
      return { ok: false, error: 'Failed to upload file chunk to cloud storage. Please try again.' };
    }
  } else {
    if (!fs.existsSync(localStageDir)) {
      fs.mkdirSync(localStageDir, { recursive: true });
    }
    fs.writeFileSync(path.join(localStageDir, `${chunkIndex}.part`), chunkBuf);
  }

  if (chunkIndex < totalChunks - 1) {
    return { ok: true, completed: false, receivedChunk: chunkIndex };
  }

  // Final chunk received — assemble and validate the complete file
  const parts: Buffer[] = [];
  const maxBytes = getMaxBytesForSlot(slot);
  let totalSize = 0;

  try {
    for (let i = 0; i < totalChunks; i++) {
      let partBuf: Buffer | null = null;
      if (remote) {
        const res = await runRemoteKvCommand<string | null>(['GET', `${stagePrefix}:${i}`], 15_000);
        if (res.ok && typeof res.result === 'string' && res.result.length > 0) {
          partBuf = Buffer.from(res.result, 'base64');
        }
      } else {
        const p = path.join(localStageDir, `${i}.part`);
        if (fs.existsSync(p)) {
          partBuf = fs.readFileSync(p);
        }
      }
      if (!partBuf) {
        return { ok: false, error: `Missing upload chunk ${i + 1} of ${totalChunks}. Please retry uploading the file.` };
      }
      totalSize += partBuf.length;
      if (totalSize > maxBytes) {
        const maxMb = Math.round(maxBytes / (1024 * 1024));
        return { ok: false, error: `"${originalName}" exceeds the ${maxMb} MB maximum file size.` };
      }
      parts.push(partBuf);
    }

    const fullBuffer = Buffer.concat(parts);
    const persisted = await validateAndPersistTeacherBuffer({
      slot,
      originalName,
      rawMimeType,
      buffer: fullBuffer,
    });
    if ('error' in persisted) return { ok: false, error: persisted.error };

    const receiptToken = signStagedMediaReceipt({
      uploadSessionId,
      slot,
      id: persisted.asset.id,
      originalName: persisted.asset.originalName,
      mimeType: persisted.asset.mimeType,
      sizeBytes: persisted.asset.sizeBytes,
      uploadedAt: persisted.asset.uploadedAt,
      storageFileName: persisted.asset.storageFileName,
    });
    return { ok: true, completed: true, receiptToken, asset: persisted.asset };
  } finally {
    // Clean up temporary staging chunks
    if (remote) {
      for (let i = 0; i < totalChunks; i++) {
        await runRemoteKvCommand(['DEL', `${stagePrefix}:${i}`], 5_000).catch(() => {});
      }
    } else if (fs.existsSync(localStageDir)) {
      fs.rmSync(localStageDir, { recursive: true, force: true });
    }
  }
}

export function signMediaStreamToken(params: {
  appId: string;
  mediaId: string;
  userId: string;
}): string {
  return signScopedToken('teacher_media_stream', params, 20 * 60 * 1000);
}

export function verifyMediaStreamToken(
  token: string,
  expectedAppId: string,
  expectedMediaId: string
): boolean {
  const parsed = verifyScopedToken<{ appId: string; mediaId: string; userId: string }>(
    'teacher_media_stream',
    token
  );
  if (!parsed) return false;
  return parsed.appId === expectedAppId && parsed.mediaId === expectedMediaId;
}

export async function loadTeacherMediaBuffer(storageFileName: string): Promise<Buffer | null> {
  const safePath = resolveSafeTeacherDocPath(storageFileName);
  if (fs.existsSync(safePath)) {
    return fs.readFileSync(safePath);
  }
  const remoteBuf = await loadPersistedBlob('teacher-docs', storageFileName);
  if (remoteBuf) {
    // Warm local /tmp or disk cache for faster Range seeks on videos
    try {
      fs.writeFileSync(safePath, remoteBuf);
    } catch {
      // non-fatal cache mirror error
    }
    return remoteBuf;
  }
  return null;
}

/**
 * Streams a protected teacher media file (Photo, CV, Certificate, or Introduction Video)
 * with full HTTP Range (206 Partial Content) support for reliable HTML5 video playback.
 */
export async function sendProtectedTeacherMedia(
  req: Request,
  res: Response,
  asset: { originalName: string; mimeType: string; storageFileName: string }
): Promise<void> {
  const buffer = await loadTeacherMediaBuffer(asset.storageFileName);
  if (!buffer) {
    res.status(404).json({ error: 'Uploaded file is no longer available on the server.' });
    return;
  }

  const safeFileName = asset.originalName.replace(/["\\\r\n]/g, '_');
  const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
  const totalLength = buffer.length;

  res.setHeader('Content-Type', asset.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeFileName}"`);

  const rangeHeader = req.headers.range;
  if (rangeHeader && typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match) {
      let start = match[1] ? Number.parseInt(match[1], 10) : 0;
      let end = match[2] ? Number.parseInt(match[2], 10) : totalLength - 1;
      if (!match[1] && match[2]) {
        // suffix-byte-range-spec: bytes=-500
        const suffix = Number.parseInt(match[2], 10);
        start = Math.max(0, totalLength - suffix);
        end = totalLength - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= totalLength || end < start) {
        res.status(416);
        res.setHeader('Content-Range', `bytes */${totalLength}`);
        res.end();
        return;
      }
      end = Math.min(end, totalLength - 1);
      const chunk = buffer.subarray(start, end + 1);
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalLength}`);
      res.setHeader('Content-Length', String(chunk.length));
      res.end(chunk);
      return;
    }
  }

  res.setHeader('Content-Length', String(totalLength));
  res.status(200).end(buffer);
}

import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { getDb, sanitizeText, saveDb, type SessionPayload, type StoredUser } from './db.ts';
import { isSubjectAssignedToTeacher } from '../lib/curriculumCatalog.ts';
import type {
  AdminTeacherPromptsOverviewResponse,
  Course,
  LevelTrack,
  PublicUser,
  TeacherClassPromptPreferences,
  TeacherClassPromptRecord,
  TeacherClassPromptSource,
  TeacherMorningPromptsResponse,
  TeacherUpcomingClassPreview,
} from '../types/lms.ts';

export const TEACHER_PROMPT_TIME_ZONE = 'Africa/Accra' as const;
export const DEFAULT_TEACHER_PROMPT_LEAD_HOURS = 12;

const WEEKDAY_INDEX: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

export interface TeacherClassPromptAuthRequest extends Request {
  authUser?: SessionPayload;
}

export interface RegisterTeacherClassPromptRoutesDeps {
  requireVerifiedStaff: (req: TeacherClassPromptAuthRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: TeacherClassPromptAuthRequest, res: Response, next: NextFunction) => void;
  enrichPublicUser: (user: StoredUser, courses: Course[]) => PublicUser;
  resolvePublicBaseUrl: (req: Request) => string;
  isServerlessEnvironment: boolean;
}

export interface GhanaNowInfo {
  isoDate: string; // YYYY-MM-DD
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekdayIndex: number; // 0 = Sunday .. 6 = Saturday
  weekdayName: string;
  timeLabel: string; // e.g. "07:15 GMT"
  greeting: 'Good morning' | 'Good afternoon' | 'Good evening';
  isMorningWindow: boolean;
}

export function getGhanaNowInfo(now: Date = new Date()): GhanaNowInfo {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TEACHER_PROMPT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'long',
    hour12: false,
  }).formatToParts(now);

  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = Number(map.get('year')) || now.getUTCFullYear();
  const month = Number(map.get('month')) || now.getUTCMonth() + 1;
  const day = Number(map.get('day')) || now.getUTCDate();
  const rawHour = Number(map.get('hour'));
  const hour = Number.isFinite(rawHour) ? rawHour % 24 : now.getUTCHours();
  const minute = Number(map.get('minute')) || 0;
  const weekdayName = map.get('weekday') || 'Monday';
  const weekdayIndex = WEEKDAY_INDEX[weekdayName.toLowerCase()] ?? now.getUTCDay();

  const isoDate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const timeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} GMT`;
  const greeting: GhanaNowInfo['greeting'] =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return {
    isoDate,
    year,
    month,
    day,
    hour,
    minute,
    weekdayIndex,
    weekdayName,
    timeLabel,
    greeting,
    isMorningWindow: hour >= 5 && hour < 12,
  };
}

/**
 * Normalizes Ghana local numbers (e.g. 024 123 4567 -> 233241234567) and
 * international numbers (+233..., +44...) to pure E.164 digits for WhatsApp APIs & wa.me links.
 */
export function normalizeWhatsappPhoneDigits(raw?: string): { digits?: string; error?: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) return { digits: undefined };

  let digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) {
    digits = digits.slice(1);
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0') && digits.length === 10) {
    // Standard Ghana 10-digit mobile number (020, 024, 025, 026, 027, 050, 054, 055, 059, etc.)
    digits = `233${digits.slice(1)}`;
  }

  digits = digits.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) {
    return {
      error: 'Please enter a valid WhatsApp phone number (e.g. 024 000 0000 or +233 24 000 0000).',
    };
  }
  return { digits };
}

export function getWhatsappProviderInfo(): {
  configured: boolean;
  provider: 'meta_cloud' | 'twilio' | 'manual_link';
  displayName: 'Meta WhatsApp Cloud API' | 'Twilio WhatsApp' | 'WhatsApp Direct Link';
} {
  const metaToken = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const metaPhoneId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  if (metaToken && metaPhoneId) {
    return {
      configured: true,
      provider: 'meta_cloud',
      displayName: 'Meta WhatsApp Cloud API',
    };
  }

  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioAuth = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();
  if (twilioSid && twilioAuth && twilioFrom) {
    return {
      configured: true,
      provider: 'twilio',
      displayName: 'Twilio WhatsApp',
    };
  }

  return {
    configured: false,
    provider: 'manual_link',
    displayName: 'WhatsApp Direct Link',
  };
}

export function buildWhatsappClickUrl(phoneDigits: string | undefined, message: string): string | undefined {
  if (!phoneDigits) return undefined;
  return `https://wa.me/${encodeURIComponent(phoneDigits)}?text=${encodeURIComponent(message)}`;
}

async function sendViaMetaCloudApi(
  toDigits: string,
  message: string
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const token = process.env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  const version = process.env.WHATSAPP_CLOUD_API_VERSION?.trim() || 'v21.0';
  if (!token || !phoneNumberId) {
    return { ok: false, error: 'WhatsApp Cloud API credentials are not configured.' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://graph.facebook.com/${encodeURIComponent(version)}/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toDigits,
          type: 'text',
          text: { preview_url: false, body: message },
        }),
        signal: controller.signal,
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      return { ok: false, error: data?.error?.message || `Meta WhatsApp API error (${res.status}).` };
    }
    return { ok: true, messageId: data?.messages?.[0]?.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to reach WhatsApp Cloud API.' };
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaTwilioWhatsapp(
  toDigits: string,
  message: string
): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const fromRaw = process.env.TWILIO_WHATSAPP_FROM?.trim();
  if (!accountSid || !authToken || !fromRaw) {
    return { ok: false, error: 'Twilio WhatsApp credentials are not configured.' };
  }

  const from = fromRaw.startsWith('whatsapp:') ? fromRaw : `whatsapp:${fromRaw}`;
  const to = `whatsapp:+${toDigits}`;
  const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
  const form = new URLSearchParams({ From: from, To: to, Body: message });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: controller.signal,
      }
    );
    const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
    if (!res.ok) {
      return { ok: false, error: data?.message || `Twilio WhatsApp API error (${res.status}).` };
    }
    return { ok: true, messageId: data?.sid };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Unable to reach Twilio WhatsApp API.' };
  } finally {
    clearTimeout(timeout);
  }
}

async function dispatchWhatsappMessage(
  toDigits: string,
  message: string
): Promise<{
  mode: 'sent' | 'manual_fallback' | 'failed';
  provider: 'meta_cloud' | 'twilio' | 'manual_link';
  messageId?: string;
  error?: string;
}> {
  const info = getWhatsappProviderInfo();
  if (info.provider === 'meta_cloud') {
    const result = await sendViaMetaCloudApi(toDigits, message);
    return result.ok
      ? { mode: 'sent', provider: 'meta_cloud', messageId: result.messageId }
      : { mode: 'failed', provider: 'meta_cloud', error: result.error };
  }
  if (info.provider === 'twilio') {
    const result = await sendViaTwilioWhatsapp(toDigits, message);
    return result.ok
      ? { mode: 'sent', provider: 'twilio', messageId: result.messageId }
      : { mode: 'failed', provider: 'twilio', error: result.error };
  }
  return { mode: 'manual_fallback', provider: 'manual_link' };
}

function parseStartTimeHoursMinutes(rawTime: string): { hour: number; minute: number } | null {
  const text = (rawTime || '').trim();
  if (!text) return null;

  // Match 12-hour format like "04:00 PM" or "9:30 AM"
  const match12 = /(\d{1,2}):(\d{2})\s*(am|pm)/i.exec(text);
  if (match12) {
    let hour = Number(match12[1]);
    const minute = Number(match12[2]);
    const meridiem = match12[3].toLowerCase();
    if (hour >= 1 && hour <= 12 && minute >= 0 && minute <= 59) {
      if (meridiem === 'pm' && hour < 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
      return { hour, minute };
    }
  }

  // Match 24-hour format like "16:00" or "09:30 GMT"
  const match24 = /(\d{1,2}):(\d{2})/.exec(text);
  if (match24) {
    const hour = Number(match24[1]);
    const minute = Number(match24[2]);
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return { hour, minute };
    }
  }

  return null;
}

function addDaysToIsoDate(isoDate: string, daysToAdd: number): { isoDate: string; weekdayIndex: number } {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + daysToAdd, 0, 0, 0));
  const nextIso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  return { isoDate: nextIso, weekdayIndex: dt.getUTCDay() };
}

function buildGhanaUtcIso(isoDate: string, hour: number, minute: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, hour, minute, 0)).toISOString();
}

function formatHmGmt(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} GMT`;
}

export function getTeacherEffectivePreferences(user: StoredUser): TeacherClassPromptPreferences {
  const stored = user.classPromptPreferences;
  return {
    whatsappEnabled: stored ? stored.whatsappEnabled !== false : true,
    portalPromptEnabled: stored ? stored.portalPromptEnabled !== false : true,
    leadHours: DEFAULT_TEACHER_PROMPT_LEAD_HOURS,
    whatsappPhone: stored?.whatsappPhone || user.whatsappPhone || user.phone || '',
    updatedAt: stored?.updatedAt,
  };
}

interface CandidateClassOccurrence {
  sourceType: TeacherClassPromptSource;
  sourceId: string;
  subjectName: string;
  level: LevelTrack;
  className?: string;
  topic: string;
  occurrenceDate: string;
  classTimeLabel: string;
  classStartIso: string;
  durationMinutes: number;
  joinPath: string;
}

function collectTeacherUpcomingClasses(
  db: ReturnType<typeof getDb>,
  teacherUser: PublicUser,
  teacherId: string,
  nowMs: number,
  ghanaNow: GhanaNowInfo,
  daysAhead = 7
): CandidateClassOccurrence[] {
  const results: CandidateClassOccurrence[] = [];
  const seenKeys = new Set<string>();
  const cutoffPastMs = nowMs - 2 * 60 * 60 * 1000; // keep recently started classes for 2h
  const cutoffFutureMs = nowMs + daysAhead * 24 * 60 * 60 * 1000;

  // 1. Scheduled B.H.G Virtual Classrooms
  for (const cls of db.virtualClassrooms) {
    if (cls.status === 'ended' || cls.sessionKind === 'meeting' || cls.sessionKind === 'group_call') continue;
    const isMine =
      cls.createdByUserId === teacherId ||
      (Array.isArray(cls.assignedTeacherIds) && cls.assignedTeacherIds.includes(teacherId)) ||
      isSubjectAssignedToTeacher(
        teacherUser,
        { courseId: cls.courseId, subjectName: cls.subjectName, level: cls.level },
        db.courses
      );
    if (!isMine) continue;

    const startMs = new Date(cls.startTimeIso).getTime();
    if (!Number.isFinite(startMs) || startMs < cutoffPastMs || startMs > cutoffFutureMs) continue;

    const occDate = cls.date || getGhanaNowInfo(new Date(startMs)).isoDate;
    const key = `virtual_classroom::${cls.id}::${occDate}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    results.push({
      sourceType: 'virtual_classroom',
      sourceId: cls.id,
      subjectName: cls.subjectName,
      level: cls.level,
      className: cls.className || cls.level,
      topic: cls.topic,
      occurrenceDate: occDate,
      classTimeLabel: `${cls.time || getGhanaNowInfo(new Date(startMs)).timeLabel.replace(' GMT', '')} GMT`,
      classStartIso: cls.startTimeIso,
      durationMinutes: cls.durationMinutes || 60,
      joinPath: cls.joinPath || `/classroom?room=${encodeURIComponent(cls.id)}`,
    });
  }

  // 2. Weekly Routine Timetable Slots matching the teacher's assigned subjects
  for (const slot of db.routineSlots) {
    const matchesTeacher = isSubjectAssignedToTeacher(
      teacherUser,
      { courseId: '', subjectName: slot.subject, level: slot.track },
      db.courses
    );
    if (!matchesTeacher) continue;

    const targetWeekday = WEEKDAY_INDEX[String(slot.day || '').toLowerCase()];
    if (targetWeekday === undefined) continue;
    const parsedTime = parseStartTimeHoursMinutes(slot.timeSlot) || { hour: 16, minute: 0 };

    for (let offset = 0; offset < daysAhead; offset += 1) {
      const candidateDay = addDaysToIsoDate(ghanaNow.isoDate, offset);
      if (candidateDay.weekdayIndex !== targetWeekday) continue;

      const startIso = buildGhanaUtcIso(candidateDay.isoDate, parsedTime.hour, parsedTime.minute);
      const startMs = new Date(startIso).getTime();
      if (startMs < cutoffPastMs || startMs > cutoffFutureMs) continue;

      const key = `routine_slot::${slot.id}::${candidateDay.isoDate}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      results.push({
        sourceType: 'routine_slot',
        sourceId: slot.id,
        subjectName: slot.subject,
        level: slot.track,
        className: slot.track,
        topic: slot.title,
        occurrenceDate: candidateDay.isoDate,
        classTimeLabel: formatHmGmt(parsedTime.hour, parsedTime.minute),
        classStartIso: startIso,
        durationMinutes: 60,
        joinPath: '/teacher/schedule',
      });
    }
  }

  // 3. Live Sessions matching the teacher's assigned subjects
  for (const live of db.liveSessions) {
    if (live.status === 'recorded') continue;
    const matchesTeacher = isSubjectAssignedToTeacher(
      teacherUser,
      { courseId: '', subjectName: live.subject, level: live.level },
      db.courses
    );
    if (!matchesTeacher) continue;

    const parsedTime = parseStartTimeHoursMinutes(live.scheduledTime) || { hour: 16, minute: 0 };
    const dateText = (live.scheduledDate || '').trim();
    let matchedDates: string[] = [];

    if (/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
      matchedDates = [dateText];
    } else {
      const targetWeekday = WEEKDAY_INDEX[dateText.toLowerCase()];
      if (targetWeekday !== undefined) {
        for (let offset = 0; offset < daysAhead; offset += 1) {
          const candidateDay = addDaysToIsoDate(ghanaNow.isoDate, offset);
          if (candidateDay.weekdayIndex === targetWeekday) {
            matchedDates.push(candidateDay.isoDate);
          }
        }
      }
    }

    for (const occDate of matchedDates) {
      const startIso = buildGhanaUtcIso(occDate, parsedTime.hour, parsedTime.minute);
      const startMs = new Date(startIso).getTime();
      if (startMs < cutoffPastMs || startMs > cutoffFutureMs) continue;

      const key = `live_session::${live.id}::${occDate}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);

      results.push({
        sourceType: 'live_session',
        sourceId: live.id,
        subjectName: live.subject,
        level: live.level,
        className: live.level,
        topic: live.title,
        occurrenceDate: occDate,
        classTimeLabel: formatHmGmt(parsedTime.hour, parsedTime.minute),
        classStartIso: startIso,
        durationMinutes: live.durationMinutes || 60,
        joinPath: `/teacher?tab=live`,
      });
    }
  }

  results.sort((a, b) => new Date(a.classStartIso).getTime() - new Date(b.classStartIso).getTime());
  return results;
}

function buildTeacherWhatsappReminderMessage(params: {
  greeting: GhanaNowInfo['greeting'];
  teacherName: string;
  subjectName: string;
  className?: string;
  level: LevelTrack;
  topic: string;
  occurrenceDate: string;
  classTimeLabel: string;
  isToday: boolean;
  portalUrl: string;
}): string {
  const dayPhrase = params.isToday ? 'today' : `on ${params.occurrenceDate}`;
  const classLabel = params.className && params.className !== params.level ? `${params.className} (${params.level})` : params.level;
  return [
    `${params.greeting} ${params.teacherName},`,
    `B.H.G Education Consult 12-Hour Class Reminder:`,
    `You have a scheduled class ${dayPhrase}:`,
    `• Subject: ${params.subjectName}`,
    `• Class / Track: ${classLabel}`,
    `• Topic: ${params.topic}`,
    `• Time: ${params.classTimeLabel} (Ghana Time)`,
    `Please sign in to your Teacher Studio to prepare and launch your classroom: ${params.portalUrl}`,
  ].join('\n');
}

// Per-teacher rate limit for manual WhatsApp dispatch clicks
const manualDispatchBuckets = new Map<string, { count: number; resetAt: number }>();

function checkManualDispatchRateLimit(key: string, maxRequests = 12, windowMs = 10 * 60 * 1000): boolean {
  const now = Date.now();
  if (manualDispatchBuckets.size > 500) {
    for (const [k, b] of manualDispatchBuckets.entries()) {
      if (now > b.resetAt) manualDispatchBuckets.delete(k);
    }
  }
  const bucket = manualDispatchBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    manualDispatchBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

export function registerTeacherClassPromptRoutes(
  app: Express,
  deps: RegisterTeacherClassPromptRoutesDeps
): {
  processDueTeacherClassPrompts: (options?: { nowMs?: number; baseUrl?: string }) => Promise<{
    processedCount: number;
    dispatchedWhatsappCount: number;
  }>;
} {
  const { requireVerifiedStaff, requireAdmin, enrichPublicUser, resolvePublicBaseUrl, isServerlessEnvironment } = deps;

  let processingPromise: Promise<{ processedCount: number; dispatchedWhatsappCount: number }> | null = null;

  async function processDueTeacherClassPrompts(options?: {
    nowMs?: number;
    baseUrl?: string;
  }): Promise<{ processedCount: number; dispatchedWhatsappCount: number }> {
    if (processingPromise) {
      return processingPromise;
    }

    processingPromise = (async () => {
      const nowMs = options?.nowMs ?? Date.now();
      const nowDate = new Date(nowMs);
      const nowIso = nowDate.toISOString();
      const ghanaNow = getGhanaNowInfo(nowDate);
      const providerInfo = getWhatsappProviderInfo();
      const baseUrl =
        options?.baseUrl?.replace(/\/$/, '') ||
        process.env.APP_URL?.trim().replace(/\/$/, '') ||
        'https://www.bhgeducationconsult.online';

      const db = getDb();
      if (!Array.isArray(db.teacherClassPrompts)) {
        db.teacherClassPrompts = [];
      }

      let changed = false;
      let processedCount = 0;
      let dispatchedWhatsappCount = 0;

      // Prune prompts older than 48h past class start to keep DB tidy
      const pruneCutoffMs = nowMs - 48 * 60 * 60 * 1000;
      const beforeCount = db.teacherClassPrompts.length;
      db.teacherClassPrompts = db.teacherClassPrompts.filter((p) => {
        const startMs = new Date(p.classStartIso).getTime();
        return Number.isFinite(startMs) && startMs >= pruneCutoffMs;
      });
      if (db.teacherClassPrompts.length !== beforeCount) {
        changed = true;
      }

      const verifiedTeachers = db.users.filter(
        (u) => u.role === 'instructor' && u.teacherStatus === 'Verified' && !u.isSuspended
      );
      const activeDedupKeys = new Set<string>();

      for (const teacher of verifiedTeachers) {
        const pubTeacher = enrichPublicUser(teacher, db.courses);
        const prefs = getTeacherEffectivePreferences(teacher);
        const leadHours = DEFAULT_TEACHER_PROMPT_LEAD_HOURS;
        const leadMs = leadHours * 60 * 60 * 1000;
        const normalizedPhone = normalizeWhatsappPhoneDigits(prefs.whatsappPhone);
        const phoneDigits = normalizedPhone.digits;

        const occurrences = collectTeacherUpcomingClasses(db, pubTeacher, teacher.id, nowMs, ghanaNow, 2);

        for (const occ of occurrences) {
          const startMs = new Date(occ.classStartIso).getTime();
          const triggerMs = startMs - leadMs;
          const isTodayGhana = occ.occurrenceDate === ghanaNow.isoDate;
          const isWithin12Hours = startMs > nowMs - 2 * 60 * 60 * 1000 && nowMs >= triggerMs;

          // Create/maintain prompt records for any class occurring TODAY in Ghana OR within the 12-hour alert window
          if (!isTodayGhana && !isWithin12Hours) continue;

          const dedupKey = `${teacher.id}::${occ.sourceType}::${occ.sourceId}::${occ.occurrenceDate}`;
          activeDedupKeys.add(dedupKey);
          const triggerAtIso = new Date(triggerMs).toISOString();
          const portalUrl = `${baseUrl}${occ.joinPath.startsWith('/') ? occ.joinPath : '/teacher'}`;
          const message = buildTeacherWhatsappReminderMessage({
            greeting: ghanaNow.greeting,
            teacherName: teacher.name,
            subjectName: occ.subjectName,
            className: occ.className,
            level: occ.level,
            topic: occ.topic,
            occurrenceDate: occ.occurrenceDate,
            classTimeLabel: occ.classTimeLabel,
            isToday: isTodayGhana,
            portalUrl,
          });
          const clickUrl = buildWhatsappClickUrl(phoneDigits, message);

          let existing = db.teacherClassPrompts.find((p) => p.dedupKey === dedupKey);
          if (!existing) {
            existing = {
              id: `tcp_${crypto.randomUUID()}`,
              dedupKey,
              teacherId: teacher.id,
              teacherName: teacher.name,
              teacherPhone: prefs.whatsappPhone || undefined,
              sourceType: occ.sourceType,
              sourceId: occ.sourceId,
              subjectName: occ.subjectName,
              level: occ.level,
              className: occ.className,
              topic: occ.topic,
              occurrenceDate: occ.occurrenceDate,
              classTimeLabel: occ.classTimeLabel,
              classStartIso: occ.classStartIso,
              durationMinutes: occ.durationMinutes,
              joinPath: occ.joinPath,
              triggerAtIso,
              leadHours,
              whatsappMessage: message,
              whatsappStatus: !prefs.whatsappEnabled
                ? 'disabled'
                : !phoneDigits
                  ? 'missing_phone'
                  : nowMs < triggerMs
                    ? 'scheduled'
                    : providerInfo.configured
                      ? 'scheduled'
                      : 'ready_manual',
              whatsappProvider: providerInfo.provider,
              whatsappClickUrl: clickUrl,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            db.teacherClassPrompts.unshift(existing);
            changed = true;
          } else {
            // Keep metadata fresh in case teacher updated phone or classroom topic/time
            if (
              existing.topic !== occ.topic ||
              existing.classStartIso !== occ.classStartIso ||
              existing.teacherPhone !== (prefs.whatsappPhone || undefined) ||
              existing.whatsappClickUrl !== clickUrl
            ) {
              existing.topic = occ.topic;
              existing.classStartIso = occ.classStartIso;
              existing.classTimeLabel = occ.classTimeLabel;
              existing.triggerAtIso = triggerAtIso;
              existing.teacherPhone = prefs.whatsappPhone || undefined;
              existing.whatsappMessage = message;
              existing.whatsappClickUrl = clickUrl;
              existing.updatedAt = nowIso;
              changed = true;
            }
          }

          processedCount += 1;

          // Evaluate 12-hour WhatsApp delivery state
          if (existing.whatsappStatus !== 'sent') {
            if (!prefs.whatsappEnabled) {
              if (existing.whatsappStatus !== 'disabled') {
                existing.whatsappStatus = 'disabled';
                existing.updatedAt = nowIso;
                changed = true;
              }
            } else if (!phoneDigits) {
              if (existing.whatsappStatus !== 'missing_phone') {
                existing.whatsappStatus = 'missing_phone';
                existing.updatedAt = nowIso;
                changed = true;
              }
            } else if (nowMs >= triggerMs) {
              // Inside the 12-hour advance alert window!
              if (providerInfo.configured) {
                if (existing.whatsappStatus !== 'failed') {
                  const dispatchRes = await dispatchWhatsappMessage(phoneDigits, message);
                  if (dispatchRes.mode === 'sent') {
                    existing.whatsappStatus = 'sent';
                    existing.whatsappProvider = dispatchRes.provider;
                    existing.whatsappSentAt = new Date().toISOString();
                    existing.whatsappMessageId = dispatchRes.messageId;
                    existing.whatsappError = undefined;
                    existing.updatedAt = new Date().toISOString();
                    dispatchedWhatsappCount += 1;
                    changed = true;
                  } else if (dispatchRes.mode === 'failed') {
                    existing.whatsappStatus = 'failed';
                    existing.whatsappProvider = dispatchRes.provider;
                    existing.whatsappError = dispatchRes.error;
                    existing.updatedAt = new Date().toISOString();
                    changed = true;
                  }
                }
              } else if (existing.whatsappStatus !== 'ready_manual') {
                existing.whatsappStatus = 'ready_manual';
                existing.whatsappProvider = 'manual_link';
                existing.updatedAt = nowIso;
                changed = true;
              }
            } else if (existing.whatsappStatus !== 'scheduled') {
              existing.whatsappStatus = 'scheduled';
              existing.updatedAt = nowIso;
              changed = true;
            }
          }
        }
      }

      // Remove stale prompts for cancelled/deleted/ended classes or suspended teachers
      const beforeStalePrune = db.teacherClassPrompts.length;
      db.teacherClassPrompts = db.teacherClassPrompts.filter((p) => {
        const startMs = new Date(p.classStartIso).getTime();
        // Keep historical sent logs for past classes (<48h old), but prune upcoming prompts whose class no longer exists
        if (Number.isFinite(startMs) && startMs < nowMs - 2 * 60 * 60 * 1000) {
          return true;
        }
        return activeDedupKeys.has(p.dedupKey);
      });
      if (db.teacherClassPrompts.length !== beforeStalePrune) {
        changed = true;
      }

      if (changed) {
        saveDb(db);
      }

      return { processedCount, dispatchedWhatsappCount };
    })().finally(() => {
      processingPromise = null;
    });

    return processingPromise;
  }

  // Background 12-hour WhatsApp & Morning Prompt scheduler (every 60s on persistent Node servers)
  if (!isServerlessEnvironment) {
    const promptTimer = setInterval(() => {
      void processDueTeacherClassPrompts().catch(() => {});
    }, 60_000);
    if (typeof promptTimer.unref === 'function') {
      promptTimer.unref();
    }
  }

  // 1. Teacher Morning Class Prompts & 12-Hour WhatsApp Alert Feed
  app.get('/api/teacher/class-prompts', requireVerifiedStaff, async (req: TeacherClassPromptAuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const baseUrl = resolvePublicBaseUrl(req);
    await processDueTeacherClassPrompts({ baseUrl });

    const db = getDb();
    const session = req.authUser!;
    const nowMs = Date.now();
    const ghanaNow = getGhanaNowInfo(new Date(nowMs));
    const providerInfo = getWhatsappProviderInfo();

    const isAdmin = session.role === 'admin';
    const teacherRaw = isAdmin ? null : db.users.find((u) => u.id === session.userId);
    const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;

    const preferences: TeacherClassPromptPreferences = teacherRaw
      ? getTeacherEffectivePreferences(teacherRaw)
      : {
          whatsappEnabled: true,
          portalPromptEnabled: true,
          leadHours: DEFAULT_TEACHER_PROMPT_LEAD_HOURS,
          whatsappPhone: '',
        };

    const scopedPrompts = db.teacherClassPrompts
      .filter((p) => {
        if (!isAdmin && p.teacherId !== session.userId) return false;
        const startMs = new Date(p.classStartIso).getTime();
        return Number.isFinite(startMs) && startMs >= nowMs - 2 * 60 * 60 * 1000;
      })
      .sort((a, b) => new Date(a.classStartIso).getTime() - new Date(b.classStartIso).getTime());

    const todayPrompts = scopedPrompts.filter((p) => p.occurrenceDate === ghanaNow.isoDate);
    const upcoming12hPrompts = scopedPrompts.filter((p) => {
      const triggerMs = new Date(p.triggerAtIso).getTime();
      return Number.isFinite(triggerMs) && nowMs >= triggerMs;
    });

    const nextUpcomingClasses: TeacherUpcomingClassPreview[] = teacherUser
      ? collectTeacherUpcomingClasses(db, teacherUser, session.userId, nowMs, ghanaNow, 7)
          .filter((occ) => occ.occurrenceDate !== ghanaNow.isoDate)
          .slice(0, 5)
          .map((occ) => ({
            ...occ,
            triggerAtIso: new Date(
              new Date(occ.classStartIso).getTime() - DEFAULT_TEACHER_PROMPT_LEAD_HOURS * 60 * 60 * 1000
            ).toISOString(),
          }))
      : [];

    const activeUniquePrompts = new Map<string, TeacherClassPromptRecord>();
    for (const p of [...todayPrompts, ...upcoming12hPrompts]) {
      activeUniquePrompts.set(p.id, p);
    }
    const activeList = Array.from(activeUniquePrompts.values());

    const payload: TeacherMorningPromptsResponse = {
      ghanaDate: ghanaNow.isoDate,
      ghanaTimeLabel: ghanaNow.timeLabel,
      ghanaGreeting: ghanaNow.greeting,
      isMorningWindow: ghanaNow.isMorningWindow,
      timeZone: TEACHER_PROMPT_TIME_ZONE,
      leadHours: DEFAULT_TEACHER_PROMPT_LEAD_HOURS,
      whatsappProviderConfigured: providerInfo.configured,
      whatsappProviderName: providerInfo.displayName,
      preferences,
      todayPrompts,
      upcoming12hPrompts,
      nextUpcomingClasses,
      summary: {
        classesTodayCount: todayPrompts.length,
        within12HoursCount: upcoming12hPrompts.length,
        unacknowledgedCount: activeList.filter((p) => !p.acknowledgedAt).length,
        whatsappSentCount: activeList.filter((p) => p.whatsappStatus === 'sent').length,
      },
    };

    res.json(payload);
  });

  // 2. Teacher Update WhatsApp Number & Morning Class Alert Preferences
  app.put(
    '/api/teacher/class-prompts/preferences',
    requireVerifiedStaff,
    async (req: TeacherClassPromptAuthRequest, res) => {
      const db = getDb();
      const session = req.authUser!;
      if (session.role === 'admin') {
        res.status(400).json({
          error: 'Personal WhatsApp alert preferences are configured per teacher account. Use the Admin Weekly Routine dispatch monitor to oversee all teachers.',
        });
        return;
      }
      const user = db.users.find((u) => u.id === session.userId);
      if (!user) {
        res.status(404).json({ error: 'Teacher account not found.' });
        return;
      }

      const rawPhone = sanitizeText(req.body?.whatsappPhone, 40);
      if (rawPhone) {
        const parsed = normalizeWhatsappPhoneDigits(rawPhone);
        if (parsed.error) {
          res.status(400).json({ error: parsed.error });
          return;
        }
      }

      const current = getTeacherEffectivePreferences(user);
      const nextPrefs: TeacherClassPromptPreferences = {
        whatsappEnabled:
          typeof req.body?.whatsappEnabled === 'boolean' ? req.body.whatsappEnabled : current.whatsappEnabled,
        portalPromptEnabled:
          typeof req.body?.portalPromptEnabled === 'boolean'
            ? req.body.portalPromptEnabled
            : current.portalPromptEnabled,
        leadHours: DEFAULT_TEACHER_PROMPT_LEAD_HOURS,
        whatsappPhone: rawPhone,
        updatedAt: new Date().toISOString(),
      };

      user.whatsappPhone = rawPhone || undefined;
      if (rawPhone && !user.phone) {
        user.phone = rawPhone;
      }
      user.classPromptPreferences = nextPrefs;
      saveDb(db);

      await processDueTeacherClassPrompts({ baseUrl: resolvePublicBaseUrl(req) });

      res.json({
        preferences: nextPrefs,
        message: 'Morning class prompt and 12-hour WhatsApp alert preferences saved.',
      });
    }
  );

  // 3. Teacher Acknowledge Morning Class Prompt On-Page ("Confirm I'm Ready")
  app.post(
    '/api/teacher/class-prompts/:promptId/acknowledge',
    requireVerifiedStaff,
    (req: TeacherClassPromptAuthRequest, res) => {
      const db = getDb();
      const session = req.authUser!;
      const prompt = db.teacherClassPrompts.find((p) => p.id === req.params.promptId);
      if (!prompt) {
        res.status(404).json({ error: 'Class reminder prompt not found.' });
        return;
      }
      if (session.role !== 'admin' && prompt.teacherId !== session.userId) {
        res.status(403).json({ error: 'You can only confirm your own scheduled class prompts.' });
        return;
      }

      const nowIso = new Date().toISOString();
      prompt.acknowledgedAt = nowIso;
      prompt.updatedAt = nowIso;
      saveDb(db);

      res.json({
        prompt,
        message: `Confirmed readiness for ${prompt.subjectName} (${prompt.classTimeLabel}).`,
      });
    }
  );

  // 4. Send or Trigger WhatsApp Alert for a Specific Class Prompt (Teacher or Admin)
  app.post(
    '/api/teacher/class-prompts/:promptId/send-whatsapp',
    requireVerifiedStaff,
    async (req: TeacherClassPromptAuthRequest, res) => {
      const session = req.authUser!;
      if (!checkManualDispatchRateLimit(`wa:${session.userId}`)) {
        res.status(429).json({ error: 'Too many WhatsApp dispatch requests. Please wait a few minutes.' });
        return;
      }

      const db = getDb();
      const prompt = db.teacherClassPrompts.find((p) => p.id === req.params.promptId);
      if (!prompt) {
        res.status(404).json({ error: 'Class reminder prompt not found.' });
        return;
      }
      if (session.role !== 'admin' && prompt.teacherId !== session.userId) {
        res.status(403).json({ error: 'You can only send WhatsApp alerts for your own scheduled classes.' });
        return;
      }

      const teacher = db.users.find((u) => u.id === prompt.teacherId);
      const effectivePhone =
        (teacher ? getTeacherEffectivePreferences(teacher).whatsappPhone : undefined) || prompt.teacherPhone || '';
      const normalized = normalizeWhatsappPhoneDigits(effectivePhone);
      if (!normalized.digits) {
        res.status(400).json({
          error: 'No valid WhatsApp number is saved for this teacher yet. Please enter a WhatsApp phone number first.',
        });
        return;
      }

      const clickUrl = buildWhatsappClickUrl(normalized.digits, prompt.whatsappMessage);
      const dispatchRes = await dispatchWhatsappMessage(normalized.digits, prompt.whatsappMessage);
      const nowIso = new Date().toISOString();

      prompt.teacherPhone = effectivePhone;
      prompt.whatsappClickUrl = clickUrl;
      prompt.whatsappProvider = dispatchRes.provider;
      prompt.updatedAt = nowIso;

      if (dispatchRes.mode === 'sent') {
        prompt.whatsappStatus = 'sent';
        prompt.whatsappSentAt = nowIso;
        prompt.whatsappMessageId = dispatchRes.messageId;
        prompt.whatsappError = undefined;
        saveDb(db);
        res.json({
          prompt,
          deliveredAutomatically: true,
          whatsappClickUrl: clickUrl,
          message: `12-hour WhatsApp class alert sent to ${effectivePhone}.`,
        });
        return;
      }

      if (dispatchRes.mode === 'failed') {
        prompt.whatsappStatus = 'failed';
        prompt.whatsappError = dispatchRes.error;
        saveDb(db);
        res.status(502).json({
          error: dispatchRes.error || 'WhatsApp API delivery failed. You can still open the alert in WhatsApp directly.',
          prompt,
          whatsappClickUrl: clickUrl,
        });
        return;
      }

      prompt.whatsappStatus = 'ready_manual';
      prompt.whatsappError = undefined;
      saveDb(db);
      res.json({
        prompt,
        deliveredAutomatically: false,
        whatsappClickUrl: clickUrl,
        message:
          'Automated WhatsApp Cloud API keys are not set on the server yet. Use the direct WhatsApp button to send the pre-filled 12-hour reminder immediately.',
      });
    }
  );

  // 5. Administrator Overview of All Teachers' Morning & 12-Hour Class Prompts
  app.get('/api/admin/teacher-class-prompts', requireAdmin, async (req: TeacherClassPromptAuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    await processDueTeacherClassPrompts({ baseUrl: resolvePublicBaseUrl(req) });

    const db = getDb();
    const nowMs = Date.now();
    const ghanaNow = getGhanaNowInfo(new Date(nowMs));
    const providerInfo = getWhatsappProviderInfo();

    const activePrompts = db.teacherClassPrompts
      .filter((p) => {
        const startMs = new Date(p.classStartIso).getTime();
        return Number.isFinite(startMs) && startMs >= nowMs - 2 * 60 * 60 * 1000;
      })
      .sort((a, b) => new Date(a.classStartIso).getTime() - new Date(b.classStartIso).getTime());

    const payload: AdminTeacherPromptsOverviewResponse = {
      ghanaDate: ghanaNow.isoDate,
      ghanaTimeLabel: ghanaNow.timeLabel,
      timeZone: TEACHER_PROMPT_TIME_ZONE,
      whatsappProviderConfigured: providerInfo.configured,
      whatsappProviderName: providerInfo.displayName,
      summary: {
        totalActivePrompts: activePrompts.length,
        classesTodayCount: activePrompts.filter((p) => p.occurrenceDate === ghanaNow.isoDate).length,
        whatsappSentCount: activePrompts.filter((p) => p.whatsappStatus === 'sent').length,
        awaitingManualCount: activePrompts.filter((p) => p.whatsappStatus === 'ready_manual').length,
        missingPhoneCount: activePrompts.filter((p) => p.whatsappStatus === 'missing_phone').length,
        acknowledgedCount: activePrompts.filter((p) => Boolean(p.acknowledgedAt)).length,
      },
      prompts: activePrompts,
    };

    res.json(payload);
  });

  // 6. Administrator Manual Dispatch Trigger for Due 12-Hour Alerts
  app.post(
    '/api/admin/teacher-class-prompts/dispatch-due',
    requireAdmin,
    async (req: TeacherClassPromptAuthRequest, res) => {
      const result = await processDueTeacherClassPrompts({ baseUrl: resolvePublicBaseUrl(req) });
      res.json({
        ...result,
        message:
          result.dispatchedWhatsappCount > 0
            ? `Dispatched ${result.dispatchedWhatsappCount} WhatsApp 12-hour class alert(s).`
            : `Checked ${result.processedCount} active teacher class prompt(s).`,
      });
    }
  );

  return { processDueTeacherClassPrompts };
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Express, NextFunction, Request, Response } from 'express';
import type {
  AdminBirthdaysOverviewData,
  BirthdayBannerStyle,
  BirthdayCelebrantPublic,
  BirthdayFeedPayload,
  BirthdaySettings,
  BirthdayWish,
  BirthdayWishStatus,
  Course,
  PublicUser,
  UpcomingBirthdayItem,
  UserRole,
} from '../types/lms.ts';
import {
  DEFAULT_BIRTHDAY_SETTINGS,
  getDb,
  pushAdminNotification,
  recordAdminAuditLog,
  sanitizeText,
  saveDb,
  signScopedToken,
  verifyScopedToken,
  type LmsDatabase,
  type StoredUser,
} from './db.ts';
import { loadPersistedBlob } from './storage.ts';
import { resolveSafeTeacherDocPath } from './teacherMedia.ts';

export const GHANA_TIME_ZONE = 'Africa/Accra' as const;

export const VALID_BANNER_STYLES: BirthdayBannerStyle[] = [
  'royal_gold',
  'festive_confetti',
  'classic_navy',
  'warm_sunrise',
];

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export interface GhanaDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  isoDate: string; // YYYY-MM-DD
}

/**
 * Returns the current date in Ghana's local timezone (Africa/Accra).
 */
export function getGhanaDateParts(now: Date = new Date()): GhanaDateParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: GHANA_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value || now.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value || now.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value || now.getUTCDate());
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    year,
    month,
    day,
    isoDate: `${year}-${mm}-${dd}`,
  };
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Validates and normalizes an input date of birth string into YYYY-MM-DD.
 * Returns null if empty; returns { error } if invalid.
 */
export function parseDateOfBirthInput(
  raw: unknown,
  ghanaToday: GhanaDateParts = getGhanaDateParts()
): { value: string | undefined; error?: string } {
  if (raw === undefined || raw === null) {
    return { value: undefined };
  }
  if (typeof raw !== 'string') {
    return { value: undefined, error: 'Date of birth must be a valid YYYY-MM-DD date.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { value: undefined };
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { value: undefined, error: 'Please enter your date of birth in YYYY-MM-DD format.' };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1920 || year > ghanaToday.year) {
    return { value: undefined, error: 'Please enter a valid year of birth.' };
  }
  if (month < 1 || month > 12) {
    return { value: undefined, error: 'Please enter a valid birth month.' };
  }
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    return { value: undefined, error: 'Please enter a valid calendar date of birth.' };
  }
  // Ensure date is not in the future relative to Ghana today
  if (
    year > ghanaToday.year ||
    (year === ghanaToday.year && month > ghanaToday.month) ||
    (year === ghanaToday.year && month === ghanaToday.month && day > ghanaToday.day)
  ) {
    return { value: undefined, error: 'Date of birth cannot be in the future.' };
  }
  return {
    value: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

function extractMonthDay(dob: string): { month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob.trim());
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { month, day };
}

/**
 * Formats ONLY Month and Day (e.g., "December 12"). NEVER exposes the birth year.
 */
export function formatBirthdayMonthDay(dob: string): string {
  const md = extractMonthDay(dob);
  if (!md) return '';
  const monthName = MONTH_NAMES[md.month - 1] || '';
  return `${monthName} ${md.day}`;
}

/**
 * Determines whether a stored YYYY-MM-DD date of birth falls on Ghana's current date.
 * Leap-day birthdays (Feb 29) are celebrated on Feb 28 in non-leap years so they are recognized every year.
 */
export function isBirthdayToday(dob: string | undefined, ghanaToday: GhanaDateParts): boolean {
  if (!dob) return false;
  const md = extractMonthDay(dob);
  if (!md) return false;
  if (md.month === 2 && md.day === 29 && !isLeapYear(ghanaToday.year)) {
    return ghanaToday.month === 2 && ghanaToday.day === 28;
  }
  return md.month === ghanaToday.month && md.day === ghanaToday.day;
}

/**
 * Computes exact whole days until the next occurrence of a birthday from Ghana today.
 * Returns 0 if today is the birthday, or 1..365 for future birthdays.
 */
export function daysUntilNextBirthday(dob: string | undefined, ghanaToday: GhanaDateParts): number | null {
  if (!dob) return null;
  const md = extractMonthDay(dob);
  if (!md) return null;

  if (isBirthdayToday(dob, ghanaToday)) {
    return 0;
  }

  const todayUtc = Date.UTC(ghanaToday.year, ghanaToday.month - 1, ghanaToday.day);

  const resolveOccurrenceUtc = (targetYear: number): number => {
    const effectiveDay =
      md.month === 2 && md.day === 29 && !isLeapYear(targetYear) ? 28 : md.day;
    return Date.UTC(targetYear, md.month - 1, effectiveDay);
  };

  let nextUtc = resolveOccurrenceUtc(ghanaToday.year);
  if (nextUtc <= todayUtc) {
    nextUtc = resolveOccurrenceUtc(ghanaToday.year + 1);
  }
  return Math.round((nextUtc - todayUtc) / 86_400_000);
}

// Anti-spam and inappropriate-content screening for community birthday wishes
const BLOCKED_WORDS_PATTERN =
  /\b(fuck|shit|bitch|asshole|bastard|dick|pussy|whore|slut|cunt|idiot|stupid|dumb|fool|moron|kill\s+yourself|kys|hate\s+you|die|nigger|faggot|scam|casino|crypto\s+giveaway|whatsapp\s+me\s+for\s+money)\b/i;

const EXCESSIVE_LINK_PATTERN = /(https?:\/\/|www\.|bit\.ly|t\.me\/)/i;

export function screenWishMessage(message: string): { ok: boolean; reason?: string } {
  const cleaned = message.trim();
  if (cleaned.length < 4) {
    return { ok: false, reason: 'Please write a short birthday wish (at least 4 characters).' };
  }
  if (cleaned.length > 400) {
    return { ok: false, reason: 'Birthday wishes must be 400 characters or fewer.' };
  }
  if (BLOCKED_WORDS_PATTERN.test(cleaned)) {
    return {
      ok: false,
      reason: 'Your message contains inappropriate language. Please keep birthday wishes warm, respectful, and uplifting.',
    };
  }
  if (EXCESSIVE_LINK_PATTERN.test(cleaned)) {
    return {
      ok: false,
      reason: 'Links and promotional messages are not allowed in community birthday wishes.',
    };
  }
  if (/(.)\1{9,}/.test(cleaned)) {
    return {
      ok: false,
      reason: 'Please write a genuine birthday message without repeated spam characters.',
    };
  }
  return { ok: true };
}

function isEligibleBirthdayProfile(user: StoredUser): boolean {
  if (user.isSuspended) return false;
  if (!user.dateOfBirth) return false;
  // Strictly respect user privacy setting (default true if omitted when DOB was provided)
  if (user.birthdayVisibility === false) return false;
  if (user.role === 'student') {
    return user.admissionStatus !== 'suspended';
  }
  if (user.role === 'instructor') {
    // Only verified B.H.G teachers appear publicly (blocks unvetted applicants from hijacking the homepage banner)
    return user.teacherStatus === 'Verified';
  }
  return false;
}

function getFirstName(fullName: string): string {
  const cleaned = fullName.trim();
  if (!cleaned) return 'Friend';
  return cleaned.split(/\s+/)[0] || cleaned;
}

function getRoleLabel(role: UserRole): 'Student' | 'Teacher' | 'Administrator' {
  if (role === 'admin') return 'Administrator';
  if (role === 'instructor') return 'Teacher';
  return 'Student';
}

function buildSignedBirthdayAvatarUrl(db: LmsDatabase, user: StoredUser): string | undefined {
  if (user.role !== 'instructor') return undefined;
  const appRecord = db.teacherApplications.find(
    (a) => a.userId === user.id || (user.teacherApplicationId && a.id === user.teacherApplicationId)
  );
  if (!appRecord?.profilePhoto?.storageFileName) return undefined;
  const token = signScopedToken(
    'birthday-avatar',
    {
      userId: user.id,
      appId: appRecord.id,
      mediaId: appRecord.profilePhoto.id,
    },
    12 * 60 * 60 * 1000 // 12 hours
  );
  return `/api/birthdays/avatar/${encodeURIComponent(user.id)}?token=${encodeURIComponent(token)}`;
}

function getEffectiveBirthdaySettings(db: LmsDatabase): BirthdaySettings {
  const current = db.birthdaySettings || DEFAULT_BIRTHDAY_SETTINGS;
  const upcomingWindowDays = Number.isFinite(current.upcomingWindowDays)
    ? Math.max(1, Math.min(90, Math.round(current.upcomingWindowDays)))
    : DEFAULT_BIRTHDAY_SETTINGS.upcomingWindowDays;
  const bannerStyle: BirthdayBannerStyle = VALID_BANNER_STYLES.includes(current.bannerStyle)
    ? current.bannerStyle
    : DEFAULT_BIRTHDAY_SETTINGS.bannerStyle;
  return {
    enabled: current.enabled !== false,
    animationsEnabled: current.animationsEnabled !== false,
    wishesEnabled: current.wishesEnabled !== false,
    requireWishApproval: Boolean(current.requireWishApproval),
    bannerStyle,
    notificationsEnabled: current.notificationsEnabled !== false,
    upcomingWindowDays,
    updatedAt: current.updatedAt,
    updatedBy: current.updatedBy,
  };
}

function computeCelebrantsAndUpcoming(
  db: LmsDatabase,
  ghanaToday: GhanaDateParts,
  settings: BirthdaySettings
): {
  celebrantsToday: BirthdayCelebrantPublic[];
  upcomingBirthdays: UpcomingBirthdayItem[];
} {
  if (!settings.enabled) {
    return { celebrantsToday: [], upcomingBirthdays: [] };
  }

  const eligibleUsers = db.users.filter(isEligibleBirthdayProfile);
  const celebrantsToday: BirthdayCelebrantPublic[] = [];
  const upcomingBirthdays: UpcomingBirthdayItem[] = [];

  for (const user of eligibleUsers) {
    const dob = user.dateOfBirth!;
    const role: 'Student' | 'Teacher' = user.role === 'instructor' ? 'Teacher' : 'Student';
    const roleDetail =
      user.role === 'instructor'
        ? user.subjectSpecialization || 'B.H.G Faculty Tutor'
        : user.gradeLevel || 'B.H.G Student';
    const displayDate = formatBirthdayMonthDay(dob);
    const avatarUrl = buildSignedBirthdayAvatarUrl(db, user);

    if (isBirthdayToday(dob, ghanaToday)) {
      const approvedWishes = db.birthdayWishes
        .filter(
          (w) =>
            w.celebrantUserId === user.id &&
            w.celebrationYear === ghanaToday.year &&
            w.status === 'approved'
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      celebrantsToday.push({
        userId: user.id,
        fullName: user.name,
        firstName: getFirstName(user.name),
        role,
        roleDetail,
        avatarUrl,
        birthdayDisplayDate: displayDate,
        celebrationYear: ghanaToday.year,
        wishesCount: approvedWishes.length,
        approvedWishes,
      });
    } else {
      const daysRemaining = daysUntilNextBirthday(dob, ghanaToday);
      if (daysRemaining !== null && daysRemaining >= 1 && daysRemaining <= settings.upcomingWindowDays) {
        upcomingBirthdays.push({
          userId: user.id,
          fullName: user.name,
          firstName: getFirstName(user.name),
          role,
          roleDetail,
          avatarUrl,
          birthdayDisplayDate: displayDate,
          daysRemaining,
        });
      }
    }
  }

  celebrantsToday.sort((a, b) => a.fullName.localeCompare(b.fullName));
  upcomingBirthdays.sort((a, b) => {
    if (a.daysRemaining !== b.daysRemaining) return a.daysRemaining - b.daysRemaining;
    return a.fullName.localeCompare(b.fullName);
  });

  return { celebrantsToday, upcomingBirthdays };
}

function ensureDailyAdminBirthdayNotifications(
  db: LmsDatabase,
  ghanaToday: GhanaDateParts,
  settings: BirthdaySettings,
  celebrantsToday: BirthdayCelebrantPublic[]
): boolean {
  if (!settings.enabled || !settings.notificationsEnabled || celebrantsToday.length === 0) {
    return false;
  }

  let modified = false;
  for (const celebrant of celebrantsToday) {
    const targetKey = `bday_${celebrant.userId}_${ghanaToday.isoDate}`;
    const alreadyNotified = db.adminNotifications.some(
      (n) => n.type === 'birthday_celebration' && n.targetId === targetKey
    );
    if (!alreadyNotified) {
      pushAdminNotification(db, {
        type: 'birthday_celebration',
        title: `Birthday Celebration Today: ${celebrant.fullName}`,
        message: `${celebrant.fullName} (${celebrant.role}) is celebrating their birthday today (${celebrant.birthdayDisplayDate}, Ghana time).`,
        targetType: 'birthday',
        targetId: targetKey,
        applicantName: celebrant.fullName,
      });
      modified = true;
    }
  }
  return modified;
}

// Per-user / per-IP lightweight rate limiter for community birthday wishes
const wishRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkWishRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  if (wishRateBuckets.size > 1000) {
    for (const [k, bucket] of wishRateBuckets.entries()) {
      if (bucket.resetAt <= now) {
        wishRateBuckets.delete(k);
      }
    }
  }
  const entry = wishRateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    wishRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

export interface BirthdayRouteAuthRequest extends Request {
  authUser?: {
    userId: string;
    email: string;
    role: UserRole;
    name: string;
  };
}

export function registerBirthdayRoutes(
  app: Express,
  deps: {
    requireAuth: (req: BirthdayRouteAuthRequest, res: Response, next: NextFunction) => void;
    requireAdmin: (req: BirthdayRouteAuthRequest, res: Response, next: NextFunction) => void;
    enrichPublicUser: (user: StoredUser, courses: Course[]) => PublicUser;
    getClientIp: (req: Request) => string;
  }
): void {
  const { requireAuth, requireAdmin, enrichPublicUser, getClientIp } = deps;

  // 1. Public & Community Birthday Feed (strictly privacy-safe: NEVER returns complete DOB or birth year)
  app.get('/api/birthdays/feed', (_req, res) => {
    const db = getDb();
    const ghanaToday = getGhanaDateParts();
    const settings = getEffectiveBirthdaySettings(db);
    const { celebrantsToday, upcomingBirthdays } = computeCelebrantsAndUpcoming(db, ghanaToday, settings);

    const notified = ensureDailyAdminBirthdayNotifications(db, ghanaToday, settings, celebrantsToday);
    if (notified) {
      saveDb(db);
    }

    const payload: BirthdayFeedPayload = {
      ghanaDate: ghanaToday.isoDate,
      timeZone: GHANA_TIME_ZONE,
      settings: {
        enabled: settings.enabled,
        animationsEnabled: settings.animationsEnabled,
        wishesEnabled: settings.wishesEnabled,
        requireWishApproval: settings.requireWishApproval,
        bannerStyle: settings.bannerStyle,
        upcomingWindowDays: settings.upcomingWindowDays,
      },
      celebrantsToday,
      upcomingBirthdays,
    };

    res.json(payload);
  });

  // 2. Scoped Signed Avatar Image for Celebrant Portraits (Teachers who uploaded a profile photo)
  app.get('/api/birthdays/avatar/:userId', async (req, res) => {
    const token = typeof req.query?.token === 'string' ? req.query.token : '';
    const verified = verifyScopedToken<{ userId: string; appId: string; mediaId: string }>(
      'birthday-avatar',
      token
    );
    if (!verified || verified.userId !== req.params.userId) {
      res.status(403).json({ error: 'Invalid or expired avatar access token.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.id === verified.userId);
    if (!user || !isEligibleBirthdayProfile(user)) {
      res.status(404).json({ error: 'Avatar not available.' });
      return;
    }

    const appRecord = db.teacherApplications.find((a) => a.id === verified.appId && a.userId === user.id);
    const photo = appRecord?.profilePhoto;
    if (!photo || photo.id !== verified.mediaId) {
      res.status(404).json({ error: 'Profile photograph not found.' });
      return;
    }

    let filePath: string;
    try {
      filePath = resolveSafeTeacherDocPath(photo.storageFileName);
    } catch {
      res.status(400).json({ error: 'Invalid avatar storage reference.' });
      return;
    }

    let fileBuffer: Buffer | null = null;
    if (fs.existsSync(filePath)) {
      fileBuffer = fs.readFileSync(filePath);
    } else {
      fileBuffer = await loadPersistedBlob('teacher-docs', photo.storageFileName);
    }

    if (!fileBuffer) {
      res.status(404).json({ error: 'Profile photograph unavailable.' });
      return;
    }

    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(fileBuffer);
  });

  // 3. Self-Service Profile Birthday & Privacy Settings (Students & Teachers)
  app.patch('/api/profile/birthday', requireAuth, (req: BirthdayRouteAuthRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.userId);
    if (!user) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }

    const ghanaToday = getGhanaDateParts();
    if ('dateOfBirth' in (req.body || {})) {
      const parsed = parseDateOfBirthInput(req.body.dateOfBirth, ghanaToday);
      if (parsed.error) {
        res.status(400).json({ error: parsed.error });
        return;
      }
      user.dateOfBirth = parsed.value;

      // Keep linked teacher application in sync if applicable
      if (user.role === 'instructor') {
        const appRecord = db.teacherApplications.find(
          (a) => a.userId === user.id || (user.teacherApplicationId && a.id === user.teacherApplicationId)
        );
        if (appRecord) {
          appRecord.dateOfBirth = parsed.value;
          appRecord.updatedAt = new Date().toISOString();
        }
      }
    }

    if (typeof req.body?.birthdayVisibility === 'boolean') {
      user.birthdayVisibility = req.body.birthdayVisibility;
      if (user.role === 'instructor') {
        const appRecord = db.teacherApplications.find(
          (a) => a.userId === user.id || (user.teacherApplicationId && a.id === user.teacherApplicationId)
        );
        if (appRecord) {
          appRecord.birthdayVisibility = req.body.birthdayVisibility;
          appRecord.updatedAt = new Date().toISOString();
        }
      }
    }

    saveDb(db);
    res.json({
      user: enrichPublicUser(user, db.courses),
      message: 'Your birthday preferences have been saved.',
    });
  });

  // 4. Community Birthday Wishes Submission (Authenticated Students, Teachers, Admins)
  app.post('/api/birthdays/:celebrantUserId/wishes', requireAuth, (req: BirthdayRouteAuthRequest, res) => {
    const db = getDb();
    const settings = getEffectiveBirthdaySettings(db);
    if (!settings.enabled || !settings.wishesEnabled) {
      res.status(403).json({
        error: 'Community birthday wishes are currently paused by B.H.G Administration.',
      });
      return;
    }

    if (req.authUser!.role !== 'admin') {
      const senderAccount = db.users.find((u) => u.id === req.authUser!.userId);
      if (!senderAccount || senderAccount.isSuspended) {
        res.status(403).json({ error: 'Only active B.H.G accounts can post community birthday wishes.' });
        return;
      }
      if (senderAccount.role === 'instructor' && senderAccount.teacherStatus !== 'Verified') {
        res.status(403).json({
          error: 'Teacher accounts must be verified by B.H.G Administration before posting community birthday wishes.',
        });
        return;
      }
    }

    const senderKey = `wish:${req.authUser!.userId}:${getClientIp(req)}`;
    if (!checkWishRateLimit(senderKey, 10, 15 * 60 * 1000)) {
      res.status(429).json({
        error: 'You have sent several birthday wishes recently. Please wait a few minutes before sending another.',
      });
      return;
    }

    const celebrant = db.users.find((u) => u.id === req.params.celebrantUserId);
    if (!celebrant || !isEligibleBirthdayProfile(celebrant)) {
      res.status(404).json({ error: 'This birthday celebrant is not available for wishes.' });
      return;
    }

    const ghanaToday = getGhanaDateParts();
    if (!isBirthdayToday(celebrant.dateOfBirth, ghanaToday)) {
      res.status(400).json({
        error: 'Birthday wishes can only be posted on the celebrant’s birthday (Ghana time).',
      });
      return;
    }

    const rawMessage = sanitizeText(req.body?.message, 400);
    const screening = screenWishMessage(rawMessage);
    if (!screening.ok) {
      res.status(400).json({ error: screening.reason });
      return;
    }

    // Prevent spam duplicate wishes from the same sender for the same celebrant in the same year
    const normalizedMsg = rawMessage.toLowerCase().replace(/\s+/g, ' ');
    const duplicate = db.birthdayWishes.find(
      (w) =>
        w.celebrantUserId === celebrant.id &&
        w.celebrationYear === ghanaToday.year &&
        w.senderUserId === req.authUser!.userId &&
        w.message.toLowerCase().replace(/\s+/g, ' ') === normalizedMsg
    );
    if (duplicate) {
      res.status(409).json({ error: 'You have already sent this exact birthday wish today.' });
      return;
    }

    const senderWishCountToday = db.birthdayWishes.filter(
      (w) =>
        w.celebrantUserId === celebrant.id &&
        w.celebrationYear === ghanaToday.year &&
        w.senderUserId === req.authUser!.userId
    ).length;
    if (senderWishCountToday >= 3) {
      res.status(429).json({
        error: 'You have reached the maximum of 3 birthday wishes for this celebrant today.',
      });
      return;
    }

    const initialStatus: BirthdayWishStatus =
      settings.requireWishApproval && req.authUser!.role !== 'admin' ? 'pending' : 'approved';

    const wish: BirthdayWish = {
      id: `bwish_${crypto.randomUUID()}`,
      celebrantUserId: celebrant.id,
      celebrantName: celebrant.name,
      celebrantRole: celebrant.role === 'instructor' ? 'Teacher' : 'Student',
      celebrationYear: ghanaToday.year,
      senderUserId: req.authUser!.userId,
      senderName: req.authUser!.name,
      senderRole: req.authUser!.role,
      senderRoleLabel: getRoleLabel(req.authUser!.role),
      message: rawMessage,
      status: initialStatus,
      createdAt: new Date().toISOString(),
    };

    db.birthdayWishes.unshift(wish);
    saveDb(db);

    res.status(201).json({
      wish,
      pendingApproval: initialStatus === 'pending',
      message:
        initialStatus === 'pending'
          ? 'Your birthday wish has been submitted and is awaiting administrator approval.'
          : 'Your birthday wish has been posted to the celebration wall!',
    });
  });

  // 5. Delete Own Birthday Wish (Protected: Author or Admin ONLY)
  app.delete('/api/birthdays/wishes/:wishId', requireAuth, (req: BirthdayRouteAuthRequest, res) => {
    const db = getDb();
    const index = db.birthdayWishes.findIndex((w) => w.id === req.params.wishId);
    if (index === -1) {
      res.status(404).json({ error: 'Birthday wish not found.' });
      return;
    }
    const target = db.birthdayWishes[index];
    const isAdmin = req.authUser!.role === 'admin';
    const isAuthor = target.senderUserId === req.authUser!.userId;
    if (!isAdmin && !isAuthor) {
      res.status(403).json({ error: 'You are not authorized to delete another user’s birthday wish.' });
      return;
    }

    db.birthdayWishes.splice(index, 1);
    if (isAdmin) {
      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: 'delete_birthday_wish',
        targetType: 'system',
        targetId: target.id,
        targetLabel: `Wish by ${target.senderName} for ${target.celebrantName}`,
      });
    }
    saveDb(db);
    res.json({ ok: true });
  });

  // 6. Administrator Birthday Management Overview
  app.get('/api/admin/birthdays/overview', requireAdmin, (_req: BirthdayRouteAuthRequest, res) => {
    const db = getDb();
    const ghanaToday = getGhanaDateParts();
    const settings = getEffectiveBirthdaySettings(db);
    // Compute celebrants/upcoming even if celebrations are temporarily disabled so Admin can preview them
    const previewSettings: BirthdaySettings = { ...settings, enabled: true };
    const { celebrantsToday, upcomingBirthdays } = computeCelebrantsAndUpcoming(
      db,
      ghanaToday,
      previewSettings
    );

    const communityUsers = db.users.filter((u) => {
      if (u.isSuspended) return false;
      if (u.role === 'student') return u.admissionStatus !== 'suspended';
      if (u.role === 'instructor') return u.teacherStatus === 'Verified';
      return false;
    });
    const profilesWithBirthday = communityUsers.filter((u) => Boolean(u.dateOfBirth));
    const optedInProfiles = profilesWithBirthday.filter((u) => u.birthdayVisibility !== false);
    const optedOutProfiles = profilesWithBirthday.filter((u) => u.birthdayVisibility === false);

    const wishesSorted = [...db.birthdayWishes].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const payload: AdminBirthdaysOverviewData = {
      ghanaDate: ghanaToday.isoDate,
      timeZone: GHANA_TIME_ZONE,
      settings,
      summary: {
        celebrantsTodayCount: celebrantsToday.length,
        upcomingBirthdaysCount: upcomingBirthdays.length,
        totalWishes: wishesSorted.length,
        pendingWishes: wishesSorted.filter((w) => w.status === 'pending').length,
        approvedWishes: wishesSorted.filter((w) => w.status === 'approved').length,
        hiddenWishes: wishesSorted.filter((w) => w.status === 'hidden').length,
        profilesWithBirthdayCount: profilesWithBirthday.length,
        optedInProfilesCount: optedInProfiles.length,
        optedOutProfilesCount: optedOutProfiles.length,
      },
      celebrantsToday,
      upcomingBirthdays,
      wishes: wishesSorted.slice(0, 200),
    };

    res.json(payload);
  });

  // 7. Administrator Update Birthday Settings
  app.patch('/api/admin/birthdays/settings', requireAdmin, (req: BirthdayRouteAuthRequest, res) => {
    const db = getDb();
    const current = getEffectiveBirthdaySettings(db);
    const body = req.body || {};

    const nextBannerStyle: BirthdayBannerStyle =
      typeof body.bannerStyle === 'string' &&
      VALID_BANNER_STYLES.includes(body.bannerStyle as BirthdayBannerStyle)
        ? (body.bannerStyle as BirthdayBannerStyle)
        : current.bannerStyle;

    const nextWindowDays =
      typeof body.upcomingWindowDays === 'number' && Number.isFinite(body.upcomingWindowDays)
        ? Math.max(1, Math.min(90, Math.round(body.upcomingWindowDays)))
        : current.upcomingWindowDays;

    const updated: BirthdaySettings = {
      enabled: typeof body.enabled === 'boolean' ? body.enabled : current.enabled,
      animationsEnabled:
        typeof body.animationsEnabled === 'boolean' ? body.animationsEnabled : current.animationsEnabled,
      wishesEnabled: typeof body.wishesEnabled === 'boolean' ? body.wishesEnabled : current.wishesEnabled,
      requireWishApproval:
        typeof body.requireWishApproval === 'boolean'
          ? body.requireWishApproval
          : current.requireWishApproval,
      bannerStyle: nextBannerStyle,
      notificationsEnabled:
        typeof body.notificationsEnabled === 'boolean'
          ? body.notificationsEnabled
          : current.notificationsEnabled,
      upcomingWindowDays: nextWindowDays,
      updatedAt: new Date().toISOString(),
      updatedBy: req.authUser!.name,
    };

    db.birthdaySettings = updated;

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'update_birthday_settings',
      targetType: 'system',
      targetId: 'birthday-settings',
      targetLabel: 'Birthday Celebration Settings',
      details: `enabled=${updated.enabled}, animations=${updated.animationsEnabled}, wishes=${updated.wishesEnabled}, requireApproval=${updated.requireWishApproval}, style=${updated.bannerStyle}, window=${updated.upcomingWindowDays}d`,
    });

    saveDb(db);
    res.json({ settings: updated });
  });

  // 8. Administrator Moderate Birthday Wish (Approve or Hide)
  app.patch('/api/admin/birthdays/wishes/:wishId', requireAdmin, (req: BirthdayRouteAuthRequest, res) => {
    const db = getDb();
    const wish = db.birthdayWishes.find((w) => w.id === req.params.wishId);
    if (!wish) {
      res.status(404).json({ error: 'Birthday wish not found.' });
      return;
    }

    const nextStatus = req.body?.status;
    if (nextStatus !== 'approved' && nextStatus !== 'hidden' && nextStatus !== 'pending') {
      res.status(400).json({ error: 'Invalid moderation status. Must be approved, hidden, or pending.' });
      return;
    }

    wish.status = nextStatus;
    wish.moderatedBy = req.authUser!.name;
    wish.moderatedAt = new Date().toISOString();

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: `moderate_birthday_wish_${nextStatus}`,
      targetType: 'system',
      targetId: wish.id,
      targetLabel: `Wish by ${wish.senderName} for ${wish.celebrantName}`,
      details: `Status updated to ${nextStatus}`,
    });

    saveDb(db);
    res.json({ wish });
  });

  // 9. Administrator Permanently Delete Birthday Wish
  app.delete('/api/admin/birthdays/wishes/:wishId', requireAdmin, (req: BirthdayRouteAuthRequest, res) => {
    const db = getDb();
    const idx = db.birthdayWishes.findIndex((w) => w.id === req.params.wishId);
    if (idx === -1) {
      res.status(404).json({ error: 'Birthday wish not found.' });
      return;
    }
    const [removed] = db.birthdayWishes.splice(idx, 1);

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'admin_delete_birthday_wish',
      targetType: 'system',
      targetId: removed.id,
      targetLabel: `Wish by ${removed.senderName} for ${removed.celebrantName}`,
    });

    saveDb(db);
    res.json({ ok: true });
  });
}

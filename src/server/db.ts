import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdmissionRequest,
  AssignmentSubmission,
  Course,
  Enrollment,
  ExamDate,
  LessonDiscussion,
  LessonReminder,
  LiveChatMessage,
  LiveSession,
  PaymentTransaction,
  PublicUser,
  RoutineSlot,
  ScheduledZoomMeeting,
  TeacherApplication,
  TeacherDocumentRef,
  UserRole,
} from '../types/lms.ts';
import {
  SEED_COURSES,
  SEED_EXAM_DATES,
  SEED_LIVE_MESSAGES,
  SEED_LIVE_SESSIONS,
  SEED_ROUTINE_SLOTS,
} from './seedData.ts';

export interface StoredUser extends PublicUser {
  passwordHash: string;
  salt: string;
}

export interface AdminConfig {
  claimedHash?: string;
  claimedSalt?: string;
  claimedEmail?: string;
  claimedName?: string;
}

export interface ZoomAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  accountEmail?: string;
  connectedBy?: string;
  connectedAt: string;
}

export interface StoredTeacherDocument extends TeacherDocumentRef {
  storageFileName: string;
}

export interface StoredTeacherApplication extends Omit<TeacherApplication, 'documents'> {
  documents: StoredTeacherDocument[];
}

export interface StoredPasswordResetRecord {
  id: string;
  userId: string;
  userName: string;
  email: string;
  role: 'student' | 'instructor';
  deliveryMode: 'email' | 'admin_assist';
  tokenHash?: string;
  codeHash?: string;
  expiresAt: string;
  attempts: number;
  used: boolean;
  issuedByName?: string;
  createdAt: string;
}

export interface LmsDatabase {
  users: StoredUser[];
  courses: Course[];
  enrollments: Enrollment[];
  assignments: AssignmentSubmission[];
  discussions: LessonDiscussion[];
  liveSessions: LiveSession[];
  liveMessages: LiveChatMessage[];
  admissions: AdmissionRequest[];
  examDates: ExamDate[];
  payments: PaymentTransaction[];
  routineSlots: RoutineSlot[];
  scheduledMeetings: ScheduledZoomMeeting[];
  reminders: LessonReminder[];
  teacherApplications: StoredTeacherApplication[];
  passwordResets: StoredPasswordResetRecord[];
  zoomAuth?: ZoomAuthTokens;
  adminConfig: AdminConfig;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'bhg-lms.json');

// Ephemeral fallback if SESSION_SECRET env var is not configured
const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET
    : FALLBACK_SESSION_SECRET;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function createInitialDb(): LmsDatabase {
  return {
    users: [],
    courses: SEED_COURSES,
    enrollments: [],
    assignments: [],
    discussions: [],
    liveSessions: SEED_LIVE_SESSIONS,
    liveMessages: SEED_LIVE_MESSAGES,
    admissions: [],
    examDates: SEED_EXAM_DATES,
    payments: [],
    routineSlots: SEED_ROUTINE_SLOTS,
    scheduledMeetings: [],
    reminders: [],
    teacherApplications: [],
    passwordResets: [],
    adminConfig: {},
  };
}

let cachedDb: LmsDatabase | null = null;

function mergeCoursesWithSeeds(existingCourses: Course[]): Course[] {
  const seedMap = new Map(SEED_COURSES.map((c) => [c.id, c]));
  const updated = existingCourses.map((c) => {
    const seed = seedMap.get(c.id);
    const level = c.level || seed?.level || 'JHS / BECE';
    const category = c.category || seed?.category || 'core';
    const shsProgramme = c.shsProgramme || seed?.shsProgramme;
    const defaultClass =
      level === 'Upper Primary'
        ? 'Basic 4 – Basic 6'
        : level === 'SHS / WASSCE'
          ? 'SHS 1 – SHS 3'
          : 'JHS 1 – JHS 3';
    const defaultProgramme =
      level === 'SHS / WASSCE' && category === 'elective' && shsProgramme
        ? `${shsProgramme === 'Science' ? 'General Science' : shsProgramme} Programme`
        : category === 'core'
          ? 'Core Subjects'
          : 'Elective Subjects';

    const nextTitle =
      c.id === 'wassce-core-science-social' && c.title.includes('Integrated Science')
        ? c.title.replace(/Integrated Science/g, 'General Science')
        : c.title;
    const nextSubject =
      c.id === 'wassce-core-science-social' && c.subject.includes('Integrated Science')
        ? c.subject.replace(/Integrated Science/g, 'General Science')
        : c.subject;
    const nextSubjectName =
      c.id === 'wassce-core-science-social' && (c.subjectName || nextSubject).includes('Integrated Science')
        ? (c.subjectName || nextSubject).replace(/Integrated Science/g, 'General Science')
        : c.subjectName || nextSubject;

    return {
      ...c,
      title: nextTitle,
      subject: nextSubject,
      category,
      shsProgramme,
      class: c.class || defaultClass,
      programme: c.programme || defaultProgramme,
      subjectName: nextSubjectName,
    };
  });
  const existingIds = new Set(updated.map((c) => c.id));
  const missingSeeds = SEED_COURSES.filter((s) => !existingIds.has(s.id)).map((s) => ({
    ...s,
    class:
      s.level === 'Upper Primary'
        ? 'Basic 4 – Basic 6'
        : s.level === 'SHS / WASSCE'
          ? 'SHS 1 – SHS 3'
          : 'JHS 1 – JHS 3',
    programme:
      s.level === 'SHS / WASSCE' && s.category === 'elective' && s.shsProgramme
        ? `${s.shsProgramme === 'Science' ? 'General Science' : s.shsProgramme} Programme`
        : s.category === 'core'
          ? 'Core Subjects'
          : 'Elective Subjects',
    subjectName: s.subject,
  }));
  return [...updated, ...missingSeeds];
}

export function getDb(): LmsDatabase {
  if (cachedDb) {
    return cachedDb;
  }
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    saveDb(initial);
    cachedDb = initial;
    return cachedDb;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<LmsDatabase>;
    const rawCourses =
      Array.isArray(parsed.courses) && parsed.courses.length > 0 ? parsed.courses : SEED_COURSES;
    const rawRoutineSlots =
      Array.isArray(parsed.routineSlots) && parsed.routineSlots.length > 0
        ? parsed.routineSlots
        : SEED_ROUTINE_SLOTS;
    const routineSlots = rawRoutineSlots.map((slot) =>
      slot.id === 'rtn-shs-thu' && slot.subject.includes('Integrated Science')
        ? { ...slot, subject: slot.subject.replace(/Integrated Science/g, 'General Science') }
        : slot
    );
    cachedDb = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      courses: mergeCoursesWithSeeds(rawCourses),
      enrollments: Array.isArray(parsed.enrollments) ? parsed.enrollments : [],
      assignments: Array.isArray(parsed.assignments) ? parsed.assignments : [],
      discussions: Array.isArray(parsed.discussions) ? parsed.discussions : [],
      liveSessions:
        Array.isArray(parsed.liveSessions) && parsed.liveSessions.length > 0
          ? parsed.liveSessions
          : SEED_LIVE_SESSIONS,
      liveMessages: Array.isArray(parsed.liveMessages) ? parsed.liveMessages : SEED_LIVE_MESSAGES,
      admissions: Array.isArray(parsed.admissions) ? parsed.admissions : [],
      examDates: Array.isArray(parsed.examDates) ? parsed.examDates : SEED_EXAM_DATES,
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      routineSlots,
      scheduledMeetings: Array.isArray(parsed.scheduledMeetings) ? parsed.scheduledMeetings : [],
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      teacherApplications: Array.isArray(parsed.teacherApplications) ? parsed.teacherApplications : [],
      passwordResets: Array.isArray(parsed.passwordResets) ? parsed.passwordResets : [],
      zoomAuth: parsed.zoomAuth && typeof parsed.zoomAuth === 'object' ? parsed.zoomAuth : undefined,
      adminConfig: parsed.adminConfig && typeof parsed.adminConfig === 'object' ? parsed.adminConfig : {},
    };
    return cachedDb;
  } catch {
    const initial = createInitialDb();
    saveDb(initial);
    cachedDb = initial;
    return cachedDb;
  }
}

export function saveDb(db: LmsDatabase): void {
  ensureDataDir();
  cachedDb = db;
  const tmpPath = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_FILE);
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface SessionPayload {
  userId: string;
  role: UserRole;
  name: string;
  email: string;
  exp: number;
}

export function signSessionToken(user: PublicUser): string {
  const payload: SessionPayload = {
    userId: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  if (!safeCompareStrings(sig, expectedSig)) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!payload.userId || !payload.exp || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function toPublicUser(user: StoredUser): PublicUser {
  const teacherStatus =
    user.role === 'instructor'
      ? user.teacherStatus || 'Pending Verification'
      : user.teacherStatus;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    gradeLevel: user.gradeLevel,
    shsProgramme: user.shsProgramme,
    subjectSpecialization: user.subjectSpecialization,
    assignedSubjects: Array.isArray(user.assignedSubjects) ? user.assignedSubjects : undefined,
    teacherStatus,
    isSuspended: Boolean(user.isSuspended),
    suspensionReason: user.suspensionReason,
    teacherApplicationId: user.teacherApplicationId,
    phone: user.phone,
    schoolOrInstitution: user.schoolOrInstitution,
    qualifications: user.qualifications,
    grantedCourseIds: Array.isArray(user.grantedCourseIds) ? user.grantedCourseIds : [],
    subjectAccess: user.subjectAccess && typeof user.subjectAccess === 'object' ? user.subjectAccess : {},
    createdAt: user.createdAt,
  };
}

export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

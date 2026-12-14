import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminAuditLog,
  AdminNotification,
  AdminNotificationType,
  AdmissionRequest,
  AssignmentSubmission,
  BirthdaySettings,
  BirthdayWish,
  ClassroomAttendanceRecord,
  ClassroomChatMessage,
  ClassroomMaterial,
  ClassScheduleRecord,
  Course,
  Enrollment,
  ExamAttempt,
  ExamDate,
  LessonDiscussion,
  LessonReminder,
  LiveChatMessage,
  LiveSession,
  OnlineExam,
  PaymentTransaction,
  PublicUser,
  RoutineSlot,
  ScheduleChangeRequest,
  ScheduleNotification,
  StoredExamMediaAsset,
  StudentSubjectEnrollment,
  TeacherApplication,
  TeacherClassPromptRecord,
  TeacherDocumentRef,
  TeacherExamNotification,
  TeacherMediaAssetRef,
  TeacherSubjectAssignment,
  UserRole,
  VirtualClassroom,
} from '../types/lms.ts';
import {
  SEED_COURSES,
  SEED_EXAM_DATES,
  SEED_LIVE_MESSAGES,
  SEED_LIVE_SESSIONS,
  SEED_ROUTINE_SLOTS,
} from './seedData.ts';
import {
  computeSha256,
  countLocalBackups,
  getRemoteKvConfig,
  listLocalBackupsNewestFirst,
  runRemoteKvCommand,
  unwrapIntegrityEnvelope,
  wrapIntegrityEnvelope,
  writeFileAtomically,
  writeRotatingLocalBackup,
  type StorageDiagnostics,
} from './storage.ts';

export interface StoredUser extends PublicUser {
  passwordHash: string;
  salt: string;
}

export interface AdminConfig {
  claimedHash?: string;
  claimedSalt?: string;
  claimedEmail?: string;
  claimedName?: string;
  claimedAt?: string;
  passcodeUpdatedAt?: string;
  credentialVersion?: number;
  authSource?: 'env' | 'claimed';
  legacyHashPurgedAt?: string;
}

export interface StoredTeacherDocument extends TeacherDocumentRef {
  storageFileName: string;
}

export interface StoredTeacherMediaAsset extends TeacherMediaAssetRef {
  storageFileName: string;
}

export interface StoredTeacherApplication
  extends Omit<TeacherApplication, 'documents' | 'profilePhoto' | 'cvDocument' | 'introVideo'> {
  profilePhoto?: StoredTeacherMediaAsset;
  cvDocument?: StoredTeacherMediaAsset;
  introVideo?: StoredTeacherMediaAsset;
  documents: StoredTeacherDocument[];
}

export interface StoredStudentDocument {
  id: string;
  ownerUserId: string;
  applicantName: string;
  applicantEmail: string;
  originalName: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg';
  sizeBytes: number;
  category: string;
  storageFileName: string;
  verified: boolean;
  uploadedByName: string;
  uploadedAt: string;
}

export interface StoredPasswordResetRecord {
  id: string;
  userId: string;
  userName: string;
  email: string;
  role: 'student' | 'instructor';
  purpose?: 'password_reset' | 'student_invite';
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
  virtualClassrooms: VirtualClassroom[];
  classroomAttendance: ClassroomAttendanceRecord[];
  classroomMaterials: ClassroomMaterial[];
  classroomMessages: ClassroomChatMessage[];
  reminders: LessonReminder[];
  teacherApplications: StoredTeacherApplication[];
  studentDocuments: StoredStudentDocument[];
  passwordResets: StoredPasswordResetRecord[];
  adminNotifications: AdminNotification[];
  adminAuditLogs: AdminAuditLog[];
  adminConfig: AdminConfig;
  onlineExams: OnlineExam[];
  examAttempts: ExamAttempt[];
  examNotifications: TeacherExamNotification[];
  examMediaAssets: StoredExamMediaAsset[];
  birthdayWishes: BirthdayWish[];
  birthdaySettings: BirthdaySettings;
  teacherClassPrompts: TeacherClassPromptRecord[];
  studentSubjectEnrollments: StudentSubjectEnrollment[];
  teacherSubjectAssignments: TeacherSubjectAssignment[];
  classSchedules: ClassScheduleRecord[];
  scheduleChangeRequests: ScheduleChangeRequest[];
  scheduleNotifications: ScheduleNotification[];
}

export const DEFAULT_BIRTHDAY_SETTINGS: BirthdaySettings = {
  enabled: true,
  animationsEnabled: true,
  wishesEnabled: true,
  requireWishApproval: false,
  bannerStyle: 'royal_gold',
  notificationsEnabled: true,
  upcomingWindowDays: 30,
};

const BUNDLED_DATA_DIR = path.resolve(process.cwd(), 'data');
let resolvedDataDirCache: string | null = null;

function isDirWritable(dirPath: string): boolean {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
    fs.accessSync(dirPath, fs.constants.W_OK);
    const probe = path.join(dirPath, `.write-probe-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
    fs.writeFileSync(probe, '1', 'utf-8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

export function resolveWritableDataDir(): string {
  if (resolvedDataDirCache) {
    return resolvedDataDirCache;
  }

  const customDir = process.env.BHG_DATA_DIR?.trim();
  if (customDir && isDirWritable(customDir)) {
    resolvedDataDirCache = customDir;
    return resolvedDataDirCache;
  }

  // Prefer persistent local /data when writable outside serverless read-only bundles
  if (process.env.VERCEL !== '1' && isDirWritable(BUNDLED_DATA_DIR)) {
    resolvedDataDirCache = BUNDLED_DATA_DIR;
    return resolvedDataDirCache;
  }

  const tmpDir = '/tmp/bhg-data';
  if (!fs.existsSync(tmpDir)) {
    fs.mkdirSync(tmpDir, { recursive: true });
  }

  const tmpDbFile = path.join(tmpDir, 'bhg-lms.json');
  const bundledDbFile = path.join(BUNDLED_DATA_DIR, 'bhg-lms.json');
  if (!fs.existsSync(tmpDbFile) && fs.existsSync(bundledDbFile)) {
    try {
      fs.copyFileSync(bundledDbFile, tmpDbFile);
    } catch {
      // Fall back to fresh DB initialization if copy fails
    }
  }

  resolvedDataDirCache = tmpDir;
  return resolvedDataDirCache;
}

function getDbFilePath(): string {
  return path.join(resolveWritableDataDir(), 'bhg-lms.json');
}

// Ephemeral fallback if neither SESSION_SECRET nor Upstash Redis is configured
const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const REMOTE_SESSION_SECRET_KEY = 'bhg:security:session-secret:v1';
let resolvedRemoteSessionSecret: string | null = null;
let pendingRemoteSecretLoad: Promise<void> | null = null;
let warnedMissingSecret = false;

export function isSessionSecretConfiguredViaEnv(): boolean {
  const configured = process.env.SESSION_SECRET?.trim();
  return Boolean(configured && configured.length >= 16);
}

export function isSessionSecretShared(): boolean {
  return isSessionSecretConfiguredViaEnv() || Boolean(resolvedRemoteSessionSecret);
}

export async function ensureSharedSessionSecretFromRemote(): Promise<void> {
  if (isSessionSecretConfiguredViaEnv() || resolvedRemoteSessionSecret || !isRemoteStorageConfigured()) {
    return;
  }
  if (pendingRemoteSecretLoad) {
    await pendingRemoteSecretLoad;
    return;
  }
  pendingRemoteSecretLoad = (async () => {
    try {
      const existing = await runRemoteKvCommand<string | null>(['GET', REMOTE_SESSION_SECRET_KEY], 5000);
      if (existing.ok && typeof existing.result === 'string' && existing.result.trim().length >= 32) {
        resolvedRemoteSessionSecret = existing.result.trim();
        return;
      }
      const generated = crypto.randomBytes(32).toString('hex');
      const nx = await runRemoteKvCommand<string | null>(['SET', REMOTE_SESSION_SECRET_KEY, generated, 'NX'], 5000);
      if (nx.ok && nx.result === 'OK') {
        resolvedRemoteSessionSecret = generated;
        return;
      }
      const winner = await runRemoteKvCommand<string | null>(['GET', REMOTE_SESSION_SECRET_KEY], 5000);
      if (winner.ok && typeof winner.result === 'string' && winner.result.trim().length >= 32) {
        resolvedRemoteSessionSecret = winner.result.trim();
      }
    } catch (err) {
      console.warn(
        '[BHG-SECURITY] Unable to load shared session signing key from Upstash Redis:',
        err instanceof Error ? err.message : err
      );
    } finally {
      pendingRemoteSecretLoad = null;
    }
  })();
  await pendingRemoteSecretLoad;
}

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (resolvedRemoteSessionSecret) {
    return resolvedRemoteSessionSecret;
  }
  if (!warnedMissingSecret && (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1')) {
    warnedMissingSecret = true;
    console.warn(
      '[BHG-SECURITY] SESSION_SECRET environment variable (>=16 chars) is not set and Upstash Redis shared secret is unavailable. Sessions will not survive cold starts across serverless instances.'
    );
  }
  return FALLBACK_SESSION_SECRET;
}

function ensureDataDir(): void {
  const dir = resolveWritableDataDir();
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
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
    virtualClassrooms: [],
    classroomAttendance: [],
    classroomMaterials: [],
    classroomMessages: [],
    reminders: [],
    teacherApplications: [],
    studentDocuments: [],
    passwordResets: [],
    adminNotifications: [],
    adminAuditLogs: [],
    adminConfig: {},
    onlineExams: [],
    examAttempts: [],
    examNotifications: [],
    examMediaAssets: [],
    birthdayWishes: [],
    birthdaySettings: { ...DEFAULT_BIRTHDAY_SETTINGS },
    teacherClassPrompts: [],
    studentSubjectEnrollments: [],
    teacherSubjectAssignments: [],
    classSchedules: [],
    scheduleChangeRequests: [],
    scheduleNotifications: [],
  };
}

let cachedDb: LmsDatabase | null = null;
let lastLocalBackupMs = 0;
let lastBackedUpRecordCount = -1;
let lastSavedAtIso: string | null = null;
let lastHydratedAtIso: string | null = null;
let lastHydratedAtMs = 0;
let lastStorageError: string | null = null;
let lastRemoteWriteOk = true;
let lastRemoteWriteError: string | null = null;
let lastRemoteHydrationOk = true;
let integrityOkFlag = true;
let pendingRemoteWrite: Promise<void> = Promise.resolve();
let remoteSeedChecked = false;

export function isRemoteHydrationHealthy(): boolean {
  return !isRemoteStorageConfigured() || lastRemoteHydrationOk;
}

const REMOTE_DB_KEY = 'bhg:lms:db:v1';
const REMOTE_BACKUP_LATEST_KEY = 'bhg:lms:backup:latest';
const REMOTE_BACKUP_INITIAL_KEY = 'bhg:lms:backup:initial';

function isValidPartialDbObject(candidate: unknown): candidate is Partial<LmsDatabase> & {
  scheduledMeetings?: Array<Record<string, unknown>>;
} {
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return false;
  }
  const obj = candidate as Record<string, unknown>;
  // At minimum, a valid BHG database has an array for users or courses
  const hasCoreCollection = Array.isArray(obj.users) || Array.isArray(obj.courses);
  if (!hasCoreCollection) {
    return false;
  }
  // Ensure any present array collections are genuinely arrays (not corrupted primitives)
  const arrayKeys = [
    'users',
    'courses',
    'enrollments',
    'assignments',
    'discussions',
    'liveSessions',
    'liveMessages',
    'admissions',
    'examDates',
    'payments',
    'routineSlots',
    'virtualClassrooms',
    'classroomAttendance',
    'classroomMaterials',
    'classroomMessages',
    'reminders',
    'teacherApplications',
    'studentDocuments',
    'passwordResets',
    'adminNotifications',
    'adminAuditLogs',
    'onlineExams',
    'examAttempts',
    'examNotifications',
    'examMediaAssets',
    'birthdayWishes',
    'teacherClassPrompts',
    'studentSubjectEnrollments',
    'teacherSubjectAssignments',
    'classSchedules',
    'scheduleChangeRequests',
    'scheduleNotifications',
  ];
  for (const key of arrayKeys) {
    if (key in obj && obj[key] !== undefined && !Array.isArray(obj[key])) {
      return false;
    }
  }
  return true;
}

function countCriticalRecords(db: LmsDatabase): number {
  return (
    db.users.length +
    db.payments.length +
    db.admissions.length +
    db.enrollments.length +
    db.assignments.length +
    db.virtualClassrooms.length +
    db.teacherApplications.length +
    db.onlineExams.length +
    db.examAttempts.length +
    db.birthdayWishes.length +
    db.studentSubjectEnrollments.length +
    db.teacherSubjectAssignments.length +
    db.classSchedules.length
  );
}

export function isRemoteStorageConfigured(): boolean {
  return getRemoteKvConfig().configured;
}

export function getStorageDiagnostics(): StorageDiagnostics {
  const kv = getRemoteKvConfig();
  const dataDir = resolveWritableDataDir();
  const isTmp = dataDir.startsWith('/tmp');
  const backend = kv.configured ? 'upstash_kv' : isTmp ? 'ephemeral_tmp' : 'local_persistent_disk';
  return {
    backend,
    durable: kv.configured || !isTmp,
    remoteConfigured: kv.configured,
    lastSavedAt: lastSavedAtIso,
    lastHydratedAt: lastHydratedAtIso,
    lastError: lastStorageError,
    integrityOk: integrityOkFlag,
    backupCount: countLocalBackups(dataDir),
  };
}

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

function normalizeParsedDb(
  parsed: Partial<LmsDatabase> & { scheduledMeetings?: Array<Record<string, unknown>> }
): LmsDatabase {
  const rawCourses =
    Array.isArray(parsed.courses) && parsed.courses.length > 0 ? parsed.courses : SEED_COURSES;
  const rawRoutineSlots =
    Array.isArray(parsed.routineSlots) && parsed.routineSlots.length > 0
      ? parsed.routineSlots
      : SEED_ROUTINE_SLOTS;
  const routineSlots = rawRoutineSlots.map((slot) => {
    const cleaned: RoutineSlot = {
      id: slot.id,
      day: slot.day,
      timeSlot: slot.timeSlot,
      track: slot.track,
      subject:
        slot.id === 'rtn-shs-thu' && slot.subject.includes('Integrated Science')
          ? slot.subject.replace(/Integrated Science/g, 'General Science')
          : slot.subject,
      activityType: slot.activityType,
      title: slot.title,
      lmsPath: slot.lmsPath,
      instructorName: slot.instructorName,
      classroomId: slot.classroomId,
      classroomJoinPath: slot.classroomJoinPath,
      classroomScheduledAt: slot.classroomScheduledAt,
    };
    return cleaned;
  });

  // Safe one-way migration of any legacy scheduled meeting entries into B.H.G Virtual Classrooms
  const existingClassrooms: VirtualClassroom[] = Array.isArray(parsed.virtualClassrooms)
    ? parsed.virtualClassrooms.map((c) => ({
        ...c,
        assignedTeacherIds: Array.isArray(c.assignedTeacherIds) ? c.assignedTeacherIds : [],
        teacherNames: Array.isArray(c.teacherNames) ? c.teacherNames : [],
        recipientUserIds: Array.isArray(c.recipientUserIds) ? c.recipientUserIds : [],
        admittedStudentIds: Array.isArray(c.admittedStudentIds) ? c.admittedStudentIds : [],
        mutedParticipantIds: Array.isArray(c.mutedParticipantIds) ? c.mutedParticipantIds : [],
        cameraBlockedParticipantIds: Array.isArray(c.cameraBlockedParticipantIds)
          ? c.cameraBlockedParticipantIds
          : [],
        raisedHandParticipantIds: Array.isArray(c.raisedHandParticipantIds) ? c.raisedHandParticipantIds : [],
        removedParticipantIds: Array.isArray(c.removedParticipantIds) ? c.removedParticipantIds : [],
        maxParticipants: typeof c.maxParticipants === 'number' ? c.maxParticipants : 100,
      }))
    : [];

  if (existingClassrooms.length === 0 && Array.isArray(parsed.scheduledMeetings) && parsed.scheduledMeetings.length > 0) {
    for (const legacy of parsed.scheduledMeetings) {
      const legacyId =
        typeof legacy.id === 'string' && legacy.id
          ? legacy.id
          : `cls-${crypto.randomBytes(4).toString('hex')}`;
      const roomId = legacyId.startsWith('cls-') ? legacyId : `cls-${legacyId}`;
      existingClassrooms.push({
        id: roomId,
        roomName: `bhg-${roomId.replace(/[^a-zA-Z0-9_-]/g, '')}`,
        joinPath: `/classroom?room=${encodeURIComponent(roomId)}`,
        courseId: String(legacy.courseId || ''),
        courseTitle: String(legacy.courseTitle || 'B.H.G Course'),
        subjectName: String(legacy.subjectName || 'General Subject'),
        level: (legacy.level as VirtualClassroom['level']) || 'JHS / BECE',
        className: typeof legacy.className === 'string' ? legacy.className : undefined,
        category: typeof legacy.category === 'string' ? legacy.category : undefined,
        programme: typeof legacy.programme === 'string' ? legacy.programme : undefined,
        businessOption: typeof legacy.businessOption === 'string' ? legacy.businessOption : undefined,
        topic: String(legacy.topic || 'Scheduled Live Lesson'),
        date: String(legacy.date || new Date().toISOString().slice(0, 10)),
        time: String(legacy.time || '16:00'),
        startTimeIso: String(legacy.startTimeIso || new Date().toISOString()),
        durationMinutes: Number(legacy.durationMinutes) || 60,
        maxParticipants: 100,
        status: 'scheduled',
        reminderLeadMinutes:
          (Number(legacy.reminderLeadMinutes) as VirtualClassroom['reminderLeadMinutes']) || 15,
        remindAtIso: String(legacy.remindAtIso || new Date().toISOString()),
        reminderStatus: legacy.reminderStatus === 'delivered' ? 'delivered' : 'scheduled',
        deliveredAt: typeof legacy.deliveredAt === 'string' ? legacy.deliveredAt : undefined,
        reminderId: typeof legacy.reminderId === 'string' ? legacy.reminderId : undefined,
        assignedTeacherIds: [],
        teacherNames: Array.isArray(legacy.teacherNames) ? legacy.teacherNames.map(String) : [],
        studentCount: Number(legacy.studentCount) || 0,
        teacherCount: Number(legacy.teacherCount) || 0,
        recipientUserIds: Array.isArray(legacy.recipientUserIds) ? legacy.recipientUserIds.map(String) : [],
        admittedStudentIds: [],
        mutedParticipantIds: [],
        cameraBlockedParticipantIds: [],
        raisedHandParticipantIds: [],
        removedParticipantIds: [],
        createdByUserId: String(legacy.createdByUserId || 'admin'),
        createdByName: String(legacy.createdByName || 'B.H.G Administration'),
        createdAt: String(legacy.createdAt || new Date().toISOString()),
        updatedAt: String(legacy.updatedAt || new Date().toISOString()),
      });
    }
  }

  const sanitizedReminders: LessonReminder[] = Array.isArray(parsed.reminders)
    ? parsed.reminders.map((r) => ({
        id: r.id,
        classroomId: r.classroomId,
        classroomJoinPath:
          r.classroomJoinPath || (r.classroomId ? `/classroom?room=${encodeURIComponent(r.classroomId)}` : '/classroom'),
        routineSlotId: r.routineSlotId,
        routineDay: r.routineDay,
        courseId: r.courseId,
        matchedCourseIds: r.matchedCourseIds,
        courseTitle: r.courseTitle,
        subject: r.subject,
        level: r.level,
        className: r.className,
        category: r.category,
        programme: r.programme,
        businessOption: r.businessOption,
        lessonId: r.lessonId,
        lessonTitle: r.lessonTitle,
        scheduledTime: r.scheduledTime,
        date: r.date,
        time: r.time,
        startTimeIso: r.startTimeIso,
        durationMinutes: r.durationMinutes,
        reminderLeadMinutes: r.reminderLeadMinutes,
        remindAtIso: r.remindAtIso,
        reminderStatus: r.reminderStatus,
        deliveredAt: r.deliveredAt,
        recipientUserIds: Array.isArray(r.recipientUserIds) ? r.recipientUserIds : [],
        recipientEmails: Array.isArray(r.recipientEmails) ? r.recipientEmails : [],
        teacherNames: Array.isArray(r.teacherNames) ? r.teacherNames : [],
        studentCount: Number(r.studentCount) || 0,
        teacherCount: Number(r.teacherCount) || 0,
        studentReminderMessage: r.studentReminderMessage,
        teacherReminderMessage: r.teacherReminderMessage,
        readByUserIds: Array.isArray(r.readByUserIds) ? r.readByUserIds : [],
        createdBy: r.createdBy,
        createdAt: r.createdAt,
      }))
    : [];

  const normalizedUsers = Array.isArray(parsed.users)
    ? parsed.users
        .filter((u): u is LmsDatabase['users'][number] => Boolean(u && typeof u === 'object' && typeof u.id === 'string'))
        .map((u) => ({
          ...u,
          name: typeof u.name === 'string' ? u.name : 'B.H.G Member',
          email: typeof u.email === 'string' ? u.email : '',
          gradeLevel: typeof u.gradeLevel === 'string' ? u.gradeLevel : '',
          grantedCourseIds: Array.isArray(u.grantedCourseIds) ? u.grantedCourseIds.filter((id): id is string => typeof id === 'string') : [],
          subjectAccess:
            u.subjectAccess && typeof u.subjectAccess === 'object' && !Array.isArray(u.subjectAccess)
              ? u.subjectAccess
              : {},
          assignedSubjects: Array.isArray(u.assignedSubjects) ? u.assignedSubjects : undefined,
        }))
    : [];

  const normalizedCourses = mergeCoursesWithSeeds(rawCourses).map((c) => ({
    ...c,
    outcomes: Array.isArray(c.outcomes) ? c.outcomes : [],
    modules: Array.isArray(c.modules)
      ? c.modules.map((m) => ({
          ...m,
          lessons: Array.isArray(m.lessons)
            ? m.lessons.map((l) => ({
                ...l,
                contentMarkdown: Array.isArray(l.contentMarkdown)
                  ? l.contentMarkdown
                  : typeof l.contentMarkdown === 'string'
                    ? [l.contentMarkdown]
                    : [],
                quizQuestions: Array.isArray(l.quizQuestions) ? l.quizQuestions : undefined,
              }))
            : [],
        }))
      : [],
  }));

  const normalizedEnrollments = Array.isArray(parsed.enrollments)
    ? parsed.enrollments
        .filter((e): e is LmsDatabase['enrollments'][number] => Boolean(e && typeof e === 'object' && typeof e.id === 'string'))
        .map((e) => ({
          ...e,
          completedLessonIds: Array.isArray(e.completedLessonIds) ? e.completedLessonIds : [],
          quizScores: e.quizScores && typeof e.quizScores === 'object' ? e.quizScores : {},
          notesByLesson: e.notesByLesson && typeof e.notesByLesson === 'object' ? e.notesByLesson : {},
        }))
    : [];

  const normalizedPayments = Array.isArray(parsed.payments)
    ? parsed.payments
        .filter((p): p is LmsDatabase['payments'][number] => Boolean(p && typeof p === 'object' && typeof p.id === 'string'))
        .map((p) => ({
          ...p,
          selectedElectives: Array.isArray(p.selectedElectives) ? p.selectedElectives : [],
          courseIds: Array.isArray(p.courseIds) ? p.courseIds : [],
        }))
    : [];

  const normalizedTeacherApps = Array.isArray(parsed.teacherApplications)
    ? parsed.teacherApplications
        .filter((a): a is LmsDatabase['teacherApplications'][number] => Boolean(a && typeof a === 'object' && typeof a.id === 'string'))
        .map((a) => ({
          ...a,
          fullName: typeof a.fullName === 'string' ? a.fullName : 'Applicant',
          email: typeof a.email === 'string' ? a.email : '',
          phone: typeof a.phone === 'string' ? a.phone : '',
          educationalLevels: Array.isArray(a.educationalLevels) ? a.educationalLevels : [],
          subjectsTaught: Array.isArray(a.subjectsTaught) ? a.subjectsTaught : [],
          documents: Array.isArray(a.documents) ? a.documents : [],
        }))
    : [];

  const normalizedOnlineExams = Array.isArray(parsed.onlineExams)
    ? parsed.onlineExams
        .filter((e): e is LmsDatabase['onlineExams'][number] => Boolean(e && typeof e === 'object' && typeof e.id === 'string'))
        .map((e) => ({
          ...e,
          assignedClasses: Array.isArray(e.assignedClasses) ? e.assignedClasses : [],
          assignedStudentIds: Array.isArray(e.assignedStudentIds) ? e.assignedStudentIds : [],
          questions: Array.isArray(e.questions) ? e.questions : [],
        }))
    : [];

  const normalizedExamAttempts = Array.isArray(parsed.examAttempts)
    ? parsed.examAttempts
        .filter((a): a is LmsDatabase['examAttempts'][number] => Boolean(a && typeof a === 'object' && typeof a.id === 'string'))
        .map((a) => ({
          ...a,
          answers: a.answers && typeof a.answers === 'object' ? a.answers : {},
          violations: Array.isArray(a.violations) ? a.violations : [],
        }))
    : [];

  const normalizedAdmissions = Array.isArray(parsed.admissions)
    ? parsed.admissions
        .filter((a): a is LmsDatabase['admissions'][number] => Boolean(a && typeof a === 'object' && typeof a.id === 'string'))
        .map((a) => ({
          ...a,
          referenceCode: typeof a.referenceCode === 'string' && a.referenceCode ? a.referenceCode : a.id,
          type:
            a.type === 'bece' || a.type === 'home-tuition' || a.type === 'online-tuition'
              ? a.type
              : ('online-tuition' as const),
          applicantName: typeof a.applicantName === 'string' && a.applicantName ? a.applicantName : 'Applicant',
          subjects: Array.isArray(a.subjects)
            ? a.subjects.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            : [],
          status:
            a.status === 'pending_review' ||
            a.status === 'approved' ||
            a.status === 'tutor_assigned' ||
            a.status === 'enrolled'
              ? a.status
              : ('pending_review' as const),
          createdAt: typeof a.createdAt === 'string' && a.createdAt ? a.createdAt : new Date().toISOString(),
          updatedAt:
            typeof a.updatedAt === 'string' && a.updatedAt
              ? a.updatedAt
              : typeof a.createdAt === 'string' && a.createdAt
                ? a.createdAt
                : new Date().toISOString(),
        }))
    : [];

  const normalizedStudentDocuments = Array.isArray(parsed.studentDocuments)
    ? parsed.studentDocuments
        .filter((d): d is LmsDatabase['studentDocuments'][number] => Boolean(d && typeof d === 'object' && typeof d.id === 'string'))
        .map((d) => ({
          ...d,
          originalName: typeof d.originalName === 'string' && d.originalName ? d.originalName : 'document',
          mimeType:
            d.mimeType === 'application/pdf' || d.mimeType === 'image/png' || d.mimeType === 'image/jpeg'
              ? d.mimeType
              : ('application/pdf' as const),
          sizeBytes: Number.isFinite(Number(d.sizeBytes)) ? Number(d.sizeBytes) : 0,
          applicantName: typeof d.applicantName === 'string' ? d.applicantName : 'Student',
          applicantEmail: typeof d.applicantEmail === 'string' ? d.applicantEmail : '',
          uploadedAt: typeof d.uploadedAt === 'string' && d.uploadedAt ? d.uploadedAt : new Date().toISOString(),
        }))
    : [];

  const normalizedStudentSubjectEnrollments: StudentSubjectEnrollment[] = Array.isArray(
    parsed.studentSubjectEnrollments
  )
    ? parsed.studentSubjectEnrollments.filter(
        (e): e is StudentSubjectEnrollment => Boolean(e && typeof e === 'object' && typeof e.id === 'string')
      )
    : [];

  // Preserve existing legacy active students who already had grantedCourseIds prior to the 5-stage system
  const courseByIdForMigration = new Map(normalizedCourses.map((c) => [c.id, c]));
  for (const stu of normalizedUsers) {
    if (stu.role !== 'student') continue;
    const legacyGranted = Array.isArray(stu.grantedCourseIds) ? stu.grantedCourseIds : [];
    const hasExplicitEnrollments = normalizedStudentSubjectEnrollments.some((e) => e.studentId === stu.id);
    if (legacyGranted.length > 0 && !hasExplicitEnrollments) {
      const nowIso = stu.createdAt || new Date().toISOString();
      for (const cid of legacyGranted) {
        const course = courseByIdForMigration.get(cid);
        if (!course) continue;
        const subjectName = (course.subjectName || course.subject || course.title).trim();
        const category =
          course.level === 'Upper Primary'
            ? 'Upper Primary Subjects'
            : course.level === 'JHS / BECE'
              ? course.category === 'core'
                ? 'JHS Core Subjects'
                : 'JHS Other Subjects'
              : course.category === 'core'
                ? 'WASSCE Core Subjects'
                : 'WASSCE Elective Subjects';
        const programme =
          course.level === 'SHS / WASSCE' && course.category === 'elective' && course.shsProgramme
            ? course.shsProgramme === 'Science'
              ? 'General Science Programme'
              : `${course.shsProgramme} Programme`
            : undefined;
        const subjectKey = `${course.level}::${category}::${programme || ''}::${subjectName}`;
        normalizedStudentSubjectEnrollments.push({
          id: `sse-mig-${stu.id.slice(-6)}-${cid.slice(0, 12)}`,
          studentId: stu.id,
          studentName: stu.name,
          studentEmail: stu.email,
          studentGradeLevel: stu.gradeLevel || 'JHS 1',
          subjectKey,
          subjectName,
          level: course.level,
          category,
          programme,
          linkedCourseId: course.id,
          status: 'active',
          assignedByAdminId: 'system-migration',
          assignedByAdminName: 'B.H.G Legacy Migration',
          assignedAt: nowIso,
          updatedAt: nowIso,
        });
      }
      if (!stu.packageStatus) {
        stu.packageStatus = 'active';
      }
    }
  }

  return {
    users: normalizedUsers,
    courses: normalizedCourses,
    enrollments: normalizedEnrollments,
    assignments: Array.isArray(parsed.assignments) ? parsed.assignments : [],
    discussions: Array.isArray(parsed.discussions) ? parsed.discussions : [],
    liveSessions:
      Array.isArray(parsed.liveSessions) && parsed.liveSessions.length > 0
        ? parsed.liveSessions
        : SEED_LIVE_SESSIONS,
    liveMessages: Array.isArray(parsed.liveMessages) ? parsed.liveMessages : SEED_LIVE_MESSAGES,
    admissions: normalizedAdmissions,
    examDates: Array.isArray(parsed.examDates) ? parsed.examDates : SEED_EXAM_DATES,
    payments: normalizedPayments,
    routineSlots,
    virtualClassrooms: existingClassrooms,
    classroomAttendance: Array.isArray(parsed.classroomAttendance) ? parsed.classroomAttendance : [],
    classroomMaterials: Array.isArray(parsed.classroomMaterials) ? parsed.classroomMaterials : [],
    classroomMessages: Array.isArray(parsed.classroomMessages) ? parsed.classroomMessages : [],
    reminders: sanitizedReminders,
    teacherApplications: normalizedTeacherApps,
    studentDocuments: normalizedStudentDocuments,
    passwordResets: Array.isArray(parsed.passwordResets) ? parsed.passwordResets : [],
    adminNotifications: Array.isArray(parsed.adminNotifications) ? parsed.adminNotifications : [],
    adminAuditLogs: Array.isArray(parsed.adminAuditLogs) ? parsed.adminAuditLogs : [],
    adminConfig: parsed.adminConfig && typeof parsed.adminConfig === 'object' ? parsed.adminConfig : {},
    onlineExams: normalizedOnlineExams,
    examAttempts: normalizedExamAttempts,
    examNotifications: Array.isArray(parsed.examNotifications) ? parsed.examNotifications : [],
    examMediaAssets: Array.isArray(parsed.examMediaAssets) ? parsed.examMediaAssets : [],
    birthdayWishes: Array.isArray(parsed.birthdayWishes) ? parsed.birthdayWishes : [],
    birthdaySettings:
      parsed.birthdaySettings && typeof parsed.birthdaySettings === 'object'
        ? {
            ...DEFAULT_BIRTHDAY_SETTINGS,
            ...parsed.birthdaySettings,
          }
        : { ...DEFAULT_BIRTHDAY_SETTINGS },
    teacherClassPrompts: Array.isArray(parsed.teacherClassPrompts) ? parsed.teacherClassPrompts : [],
    studentSubjectEnrollments: normalizedStudentSubjectEnrollments,
    teacherSubjectAssignments: Array.isArray(parsed.teacherSubjectAssignments)
      ? parsed.teacherSubjectAssignments.filter(
          (a): a is TeacherSubjectAssignment => Boolean(a && typeof a === 'object' && typeof a.id === 'string')
        )
      : [],
    classSchedules: Array.isArray(parsed.classSchedules)
      ? parsed.classSchedules
          .filter((s): s is ClassScheduleRecord => Boolean(s && typeof s === 'object' && typeof s.id === 'string'))
          .map((s) => ({
            ...s,
            attachments: Array.isArray(s.attachments) ? s.attachments : [],
            previousTeacherIds: Array.isArray(s.previousTeacherIds) ? s.previousTeacherIds : [],
          }))
      : [],
    scheduleChangeRequests: Array.isArray(parsed.scheduleChangeRequests)
      ? parsed.scheduleChangeRequests.filter(
          (r): r is ScheduleChangeRequest => Boolean(r && typeof r === 'object' && typeof r.id === 'string')
        )
      : [],
    scheduleNotifications: Array.isArray(parsed.scheduleNotifications)
      ? parsed.scheduleNotifications.filter(
          (n): n is ScheduleNotification => Boolean(n && typeof n === 'object' && typeof n.id === 'string')
        )
      : [],
  };
}

function readAndVerifyLocalDbFile(filePath: string): LmsDatabase | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const checksumPath = `${filePath}.sha256`;
    if (fs.existsSync(checksumPath)) {
      const expected = fs.readFileSync(checksumPath, 'utf-8').trim();
      const actual = computeSha256(raw);
      if (expected && actual !== expected) {
        console.error(`[BHG-DB] Checksum mismatch detected on ${filePath}; attempting backup recovery.`);
        return null;
      }
    }
    const unwrapped = unwrapIntegrityEnvelope(raw, isValidPartialDbObject);
    if ('reason' in unwrapped) {
      console.error(`[BHG-DB] Integrity check failed on ${filePath}: ${unwrapped.reason}`);
      return null;
    }
    return normalizeParsedDb(unwrapped.data);
  } catch (err) {
    console.error(`[BHG-DB] Failed reading ${filePath}:`, err instanceof Error ? err.message : err);
    return null;
  }
}

function writeLocalDbWithIntegrity(db: LmsDatabase, skipRemote = false): void {
  ensureDataDir();
  const dataDir = resolveWritableDataDir();
  const dbFile = getDbFilePath();
  const serialized = JSON.stringify(db, null, 2);

  const nowMs = Date.now();
  const currentRecordCount = countCriticalRecords(db);
  const shouldWriteBackup =
    fs.existsSync(dbFile) &&
    (lastLocalBackupMs === 0 ||
      nowMs - lastLocalBackupMs >= 60_000 ||
      currentRecordCount > lastBackedUpRecordCount);

  if (shouldWriteBackup) {
    try {
      const prevRaw = fs.readFileSync(dbFile, 'utf-8');
      if (prevRaw.length > 20) {
        writeRotatingLocalBackup(dataDir, prevRaw, 8);
        lastLocalBackupMs = nowMs;
        lastBackedUpRecordCount = currentRecordCount;
      }
    } catch {
      // non-fatal backup read failure
    }
  }

  writeFileAtomically(dbFile, serialized);
  writeFileAtomically(`${dbFile}.sha256`, computeSha256(serialized));
  lastSavedAtIso = new Date().toISOString();
  integrityOkFlag = true;

  if (!skipRemote && isRemoteStorageConfigured()) {
    const { raw } = wrapIntegrityEnvelope(db);
    lastRemoteWriteOk = true;
    lastRemoteWriteError = null;
    pendingRemoteWrite = pendingRemoteWrite
      .then(async () => {
        const current = await runRemoteKvCommand<string | null>(['GET', REMOTE_DB_KEY]);
        if (current.ok && typeof current.result === 'string' && current.result.length > 20) {
          await runRemoteKvCommand(['SET', REMOTE_BACKUP_LATEST_KEY, current.result]).catch(() => {});
        }
        const saved = await runRemoteKvCommand(['SET', REMOTE_DB_KEY, raw], 12_000);
        if ('error' in saved) {
          lastStorageError = saved.error;
          lastRemoteWriteOk = false;
          lastRemoteWriteError = saved.error;
          console.error('[BHG-DB] Remote KV write failed:', saved.error);
        } else {
          lastStorageError = null;
          lastRemoteWriteOk = true;
          lastRemoteWriteError = null;
          lastSavedAtIso = new Date().toISOString();
        }
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Remote persistence error.';
        lastStorageError = msg;
        lastRemoteWriteOk = false;
        lastRemoteWriteError = msg;
        console.error('[BHG-DB] Remote persistence queue error:', msg);
      });
  }
}

export function getDb(): LmsDatabase {
  if (cachedDb) {
    return cachedDb;
  }
  ensureDataDir();
  const dataDir = resolveWritableDataDir();
  const dbFile = getDbFilePath();

  const primary = readAndVerifyLocalDbFile(dbFile);
  if (primary) {
    cachedDb = primary;
    integrityOkFlag = true;
    return cachedDb;
  }

  // Automatic corruption self-healing: attempt newest valid backup before falling back to seed
  const backups = listLocalBackupsNewestFirst(dataDir);
  for (const backupPath of backups) {
    const recovered = readAndVerifyLocalDbFile(backupPath);
    if (recovered) {
      console.warn(`[BHG-DB] Recovered database from verified backup: ${path.basename(backupPath)}`);
      cachedDb = recovered;
      try {
        writeLocalDbWithIntegrity(recovered, true);
      } catch {
        // non-fatal mirror error in read-only or contended serverless tmp
      }
      return cachedDb;
    }
  }

  // Check bundled seed file if running in a fresh writable dir
  const bundledFile = path.join(BUNDLED_DATA_DIR, 'bhg-lms.json');
  if (bundledFile !== dbFile) {
    const fromBundle = readAndVerifyLocalDbFile(bundledFile);
    if (fromBundle) {
      cachedDb = fromBundle;
      try {
        writeLocalDbWithIntegrity(fromBundle, true);
      } catch {
        // non-fatal mirror error in read-only or contended serverless tmp
      }
      return cachedDb;
    }
  }

  const initial = createInitialDb();
  try {
    writeLocalDbWithIntegrity(initial, true);
  } catch {
    // non-fatal mirror error in read-only or contended serverless tmp
  }
  cachedDb = initial;
  return cachedDb;
}

export async function hydrateDbFromRemote(force = false): Promise<LmsDatabase> {
  if (!isRemoteStorageConfigured()) {
    return getDb();
  }

  try {
    // Hydrate shared session secret first so multi-instance token verification works consistently even before SESSION_SECRET env is configured
    await ensureSharedSessionSecretFromRemote();
    // Wait for any in-flight remote write from this process before reading
    await pendingRemoteWrite;

    const nowMs = Date.now();
    // On serverless (VERCEL=1), always refresh if >1500ms stale so multi-instance reads stay fresh
    const freshnessWindowMs = process.env.VERCEL === '1' ? 1500 : 10_000;
    if (!force && cachedDb && nowMs - lastHydratedAtMs < freshnessWindowMs) {
      return cachedDb;
    }

    const remote = await runRemoteKvCommand<string | null>(['GET', REMOTE_DB_KEY]);
    if ('error' in remote) {
      lastStorageError = remote.error;
      lastRemoteHydrationOk = false;
      return getDb();
    }

    if (typeof remote.result === 'string' && remote.result.length > 2) {
      const unwrapped = unwrapIntegrityEnvelope(remote.result, isValidPartialDbObject);
      if (!('reason' in unwrapped)) {
        const normalized = normalizeParsedDb(unwrapped.data);
        cachedDb = normalized;
        lastHydratedAtIso = new Date().toISOString();
        lastHydratedAtMs = Date.now();
        lastStorageError = null;
        lastRemoteHydrationOk = true;
        integrityOkFlag = true;
        // Keep local mirror synced without re-triggering remote write
        try {
          writeLocalDbWithIntegrity(normalized, true);
        } catch {
          // non-fatal mirror error
        }
        return normalized;
      }

      // Primary remote key corrupted — attempt automatic restore from remote backup
      console.error('[BHG-DB] Primary remote KV payload failed integrity check; attempting backup restore:', unwrapped.reason);
      const backup = await runRemoteKvCommand<string | null>(['GET', REMOTE_BACKUP_LATEST_KEY]);
      if (backup.ok && typeof backup.result === 'string') {
        const recovered = unwrapIntegrityEnvelope(backup.result, isValidPartialDbObject);
        if (!('reason' in recovered)) {
          const normalized = normalizeParsedDb(recovered.data);
          cachedDb = normalized;
          lastHydratedAtIso = new Date().toISOString();
          lastHydratedAtMs = Date.now();
          lastStorageError = 'Recovered primary cloud DB from latest verified cloud backup.';
          lastRemoteHydrationOk = true;
          await runRemoteKvCommand(['SET', REMOTE_DB_KEY, backup.result]);
          return normalized;
        }
      }
      integrityOkFlag = false;
      lastStorageError = unwrapped.reason;
      lastRemoteHydrationOk = false;
      return getDb();
    }

    // First-time non-destructive migration: remote store is empty; migrate existing local/bundled DB using SET NX
    const localDb = getDb();
    if (!remoteSeedChecked) {
      remoteSeedChecked = true;
      const { raw } = wrapIntegrityEnvelope(localDb);
      const nxResult = await runRemoteKvCommand<string | null>(['SET', REMOTE_DB_KEY, raw, 'NX']);
      if (nxResult.ok && nxResult.result === 'OK') {
        await runRemoteKvCommand(['SET', REMOTE_BACKUP_INITIAL_KEY, raw, 'NX']);
        lastHydratedAtIso = new Date().toISOString();
        lastHydratedAtMs = Date.now();
        lastStorageError = null;
        lastRemoteHydrationOk = true;
      } else if (nxResult.ok && nxResult.result === null) {
        // Another instance seeded concurrently — hydrate its authoritative data cleanly
        return hydrateDbFromRemote(true);
      } else {
        lastRemoteHydrationOk = false;
      }
    } else {
      lastRemoteHydrationOk = true;
    }
    return localDb;
  } catch (err) {
    lastStorageError = err instanceof Error ? err.message : 'Remote hydration error.';
    lastRemoteHydrationOk = false;
    console.error('[BHG-DB] Unexpected hydration error; falling back to local DB:', lastStorageError);
    return getDb();
  }
}

export async function flushPendingDbWrites(): Promise<void> {
  await pendingRemoteWrite;
}

export async function flushPendingDbWritesStrict(): Promise<{ ok: boolean; error?: string }> {
  await pendingRemoteWrite;
  if (isRemoteStorageConfigured() && !lastRemoteWriteOk) {
    return { ok: false, error: lastRemoteWriteError || 'Failed to persist record to production database.' };
  }
  return { ok: true };
}

export function pushAdminNotification(
  db: LmsDatabase,
  input: {
    type: AdminNotificationType;
    title: string;
    message: string;
    targetType: AdminNotification['targetType'];
    targetId: string;
    applicantName?: string;
    applicantEmail?: string;
  }
): AdminNotification {
  const item: AdminNotification = {
    id: `ntf_${crypto.randomUUID()}`,
    type: input.type,
    title: input.title,
    message: input.message,
    targetType: input.targetType,
    targetId: input.targetId,
    applicantName: input.applicantName,
    applicantEmail: input.applicantEmail,
    reviewed: false,
    createdAt: new Date().toISOString(),
  };
  db.adminNotifications.unshift(item);
  if (db.adminNotifications.length > 300) {
    db.adminNotifications = db.adminNotifications.slice(0, 300);
  }
  return item;
}

export function recordAdminAuditLog(
  db: LmsDatabase,
  input: {
    adminUserId: string;
    adminName: string;
    action: string;
    targetType: AdminAuditLog['targetType'];
    targetId: string;
    targetLabel: string;
    details?: string;
  }
): AdminAuditLog {
  const entry: AdminAuditLog = {
    id: `aud_${crypto.randomUUID()}`,
    adminUserId: input.adminUserId,
    adminName: input.adminName,
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId,
    targetLabel: input.targetLabel,
    details: input.details,
    createdAt: new Date().toISOString(),
  };
  db.adminAuditLogs.unshift(entry);
  if (db.adminAuditLogs.length > 500) {
    db.adminAuditLogs = db.adminAuditLogs.slice(0, 500);
  }
  return entry;
}

export function saveDb(db: LmsDatabase): void {
  if (!isValidPartialDbObject(db)) {
    integrityOkFlag = false;
    throw new Error('Refusing to persist invalid database structure.');
  }
  cachedDb = db;
  writeLocalDbWithIntegrity(db, false);
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  if (
    typeof password !== 'string' ||
    typeof hash !== 'string' ||
    typeof salt !== 'string' ||
    !hash ||
    !salt
  ) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, 'hex');
    if (derived.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

// In-memory salted scrypt verifier cache for ADMIN_PASSCODE so env verification uses
// salted scrypt + constant-time 64-byte comparison without length-timing leakage.
// Always keyed strictly by the current env passcode digest; previous env values are never retained.
let cachedEnvVerifier: { sha256: string; hash: string; salt: string } | null = null;

export function getConfiguredEnvAdminPasscode(): string {
  return process.env.ADMIN_PASSCODE?.trim() || '';
}

export function verifyEnvAdminPasscode(candidate: string): boolean {
  const envPasscode = getConfiguredEnvAdminPasscode();
  if (!envPasscode || typeof candidate !== 'string' || candidate.length === 0) {
    return false;
  }
  const currentDigest = crypto.createHash('sha256').update(envPasscode, 'utf-8').digest('hex');
  if (!cachedEnvVerifier || !safeCompareStrings(cachedEnvVerifier.sha256, currentDigest)) {
    const { hash, salt } = hashPassword(envPasscode);
    cachedEnvVerifier = { sha256: currentDigest, hash, salt };
  }
  return verifyPassword(candidate, cachedEnvVerifier.hash, cachedEnvVerifier.salt);
}

export type AdminAuthMode = 'env' | 'claimed' | 'unclaimed';

export function getActiveAdminAuthMode(db: LmsDatabase): AdminAuthMode {
  if (getConfiguredEnvAdminPasscode().length > 0) {
    return 'env';
  }
  if (db.adminConfig?.claimedHash && db.adminConfig?.claimedSalt) {
    return 'claimed';
  }
  return 'unclaimed';
}

/**
 * Computes a deterministic session-binding tag for the SINGLE active administrator credential.
 * Any passcode rotation, env var update, or auth-source switch changes this tag and
 * immediately invalidates all previously issued administrator sessions.
 */
export function computeActiveAdminAuthTag(db: LmsDatabase): string | null {
  const mode = getActiveAdminAuthMode(db);
  if (mode === 'env') {
    const envDigest = crypto.createHash('sha256').update(getConfiguredEnvAdminPasscode(), 'utf-8').digest('hex');
    return crypto
      .createHmac('sha256', getSessionSecret())
      .update(`bhg-admin-auth:v2:env:${envDigest}`)
      .digest('hex')
      .slice(0, 32);
  }
  if (mode === 'claimed' && db.adminConfig?.claimedHash) {
    const version = Math.max(1, Number(db.adminConfig.credentialVersion) || 1);
    return crypto
      .createHmac('sha256', getSessionSecret())
      .update(`bhg-admin-auth:v2:claimed:${version}:${db.adminConfig.claimedHash}`)
      .digest('hex')
      .slice(0, 32);
  }
  return null;
}

/**
 * When ADMIN_PASSCODE is configured via server environment variables, purge any dormant
 * database-stored claimedHash/claimedSalt (preserving administrator profile metadata) so
 * two separate credentials can never coexist or resurface if the env var is later changed.
 */
export function purgeLegacyClaimedHashIfEnvActive(db: LmsDatabase): boolean {
  if (getConfiguredEnvAdminPasscode().length === 0) {
    return false;
  }
  if (!db.adminConfig) {
    db.adminConfig = {};
  }
  const hadLegacyHash = Boolean(db.adminConfig.claimedHash || db.adminConfig.claimedSalt);
  if (!hadLegacyHash) {
    return false;
  }
  const nowIso = new Date().toISOString();
  delete db.adminConfig.claimedHash;
  delete db.adminConfig.claimedSalt;
  db.adminConfig.authSource = 'env';
  db.adminConfig.legacyHashPurgedAt = nowIso;
  recordAdminAuditLog(db, {
    adminUserId: 'admin-root',
    adminName: db.adminConfig.claimedName || 'B.H.G Administrator',
    action: 'admin_legacy_hash_purged',
    targetType: 'system',
    targetId: 'admin-root',
    targetLabel: 'Administrator Credential Policy',
    details:
      'Removed dormant database-claimed passcode hash because ADMIN_PASSCODE server environment variable is active.',
  });
  return true;
}

export interface SessionPayload {
  userId: string;
  role: UserRole;
  name: string;
  email: string;
  exp: number;
  adminAuthTag?: string;
}

export function isAuthorizedAdminSession(db: LmsDatabase, session: SessionPayload | null): boolean {
  if (!session || session.role !== 'admin') {
    return false;
  }
  // Only the canonical primary administrator identity is authorized unless explicit multi-admin support is added
  if (session.userId !== 'admin-root') {
    return false;
  }
  if (typeof session.adminAuthTag !== 'string' || session.adminAuthTag.length === 0) {
    return false;
  }
  const expectedTag = computeActiveAdminAuthTag(db);
  if (!expectedTag) {
    return false;
  }
  return safeCompareStrings(session.adminAuthTag, expectedTag);
}

export function signSessionToken(user: PublicUser, options?: { adminAuthTag?: string }): string {
  const payload: SessionPayload = {
    userId: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
    exp: Date.now() + 24 * 60 * 60 * 1000,
    ...(options?.adminAuthTag ? { adminAuthTag: options.adminAuthTag } : {}),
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

export function signScopedToken<T extends Record<string, unknown>>(purpose: string, payload: T, ttlMs: number): string {
  const envelope = {
    p: purpose,
    d: payload,
    exp: Date.now() + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(envelope), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`scoped:${purpose}:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyScopedToken<T extends Record<string, unknown>>(purpose: string, token: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`scoped:${purpose}:${encoded}`)
    .digest('base64url');
  if (!safeCompareStrings(sig, expectedSig)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      p?: string;
      d?: T;
      exp?: number;
    };
    if (parsed.p !== purpose || !parsed.d || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed.d;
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
    studentCode: user.studentCode,
    name: user.name,
    email: user.email,
    role: user.role,
    gradeLevel: user.gradeLevel,
    academicCategory: user.academicCategory,
    academicYear: user.academicYear,
    academicTerm: user.academicTerm,
    shsProgramme: user.shsProgramme,
    subjectSpecialization: user.subjectSpecialization,
    assignedSubjects: Array.isArray(user.assignedSubjects) ? user.assignedSubjects : undefined,
    selectedSubjects: Array.isArray(user.selectedSubjects) ? user.selectedSubjects : undefined,
    selectedCourseIds: Array.isArray(user.selectedCourseIds) ? user.selectedCourseIds : undefined,
    tuitionPackageId: user.tuitionPackageId,
    tuitionPackageName: user.tuitionPackageName,
    packageStatus: user.packageStatus,
    packageExpiresAt: user.packageExpiresAt,
    packageUpdatedAt: user.packageUpdatedAt,
    admissionStatus: user.admissionStatus,
    approvalRejectionReason: user.approvalRejectionReason,
    approvedAt: user.approvedAt,
    approvedBy: user.approvedBy,
    registrationSource: user.registrationSource,
    requiresPasswordSetup: Boolean(user.requiresPasswordSetup),
    invitationStatus: user.invitationStatus,
    invitedAt: user.invitedAt,
    activatedAt: user.activatedAt,
    teacherStatus,
    isSuspended: Boolean(user.isSuspended),
    suspensionReason: user.suspensionReason,
    teacherApplicationId: user.teacherApplicationId,
    phone: user.phone,
    whatsappPhone: user.whatsappPhone,
    parentContact: user.parentContact,
    dateOfBirth: user.dateOfBirth,
    birthdayVisibility: user.birthdayVisibility !== false,
    classPromptPreferences: user.classPromptPreferences
      ? {
          whatsappEnabled: user.classPromptPreferences.whatsappEnabled !== false,
          portalPromptEnabled: user.classPromptPreferences.portalPromptEnabled !== false,
          leadHours: user.classPromptPreferences.leadHours || 12,
          whatsappPhone: user.classPromptPreferences.whatsappPhone || user.whatsappPhone || user.phone,
          updatedAt: user.classPromptPreferences.updatedAt,
        }
      : undefined,
    schoolOrInstitution: user.schoolOrInstitution,
    qualifications: user.qualifications,
    grantedCourseIds: Array.isArray(user.grantedCourseIds) ? user.grantedCourseIds : [],
    subjectAccess: user.subjectAccess && typeof user.subjectAccess === 'object' ? user.subjectAccess : {},
    examPermissions:
      user.role === 'instructor'
        ? {
            canCreateExams: user.examPermissions?.canCreateExams ?? true,
            canPublishExams: user.examPermissions?.canPublishExams ?? true,
            updatedAt: user.examPermissions?.updatedAt,
            updatedBy: user.examPermissions?.updatedBy,
          }
        : user.examPermissions,
    createdAt: user.createdAt,
  };
}

export function sanitizeText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

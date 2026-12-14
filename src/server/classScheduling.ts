import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  getAllCatalogSubjects,
  makeTeacherSubjectKey,
  resolveTeacherAssignedSubjects,
} from '../lib/curriculumCatalog.ts';
import type {
  AdminSchedulingOverviewResponse,
  AdminSchedulingStudentRow,
  AdminSchedulingTeacherRow,
  ClassScheduleAttachment,
  ClassScheduleRecord,
  ClassScheduleStatus,
  Course,
  LevelTrack,
  PublicUser,
  ScheduleChangeRequest,
  ScheduleConflictItem,
  ScheduleMeetingPlatform,
  ScheduleNotification,
  ScheduleNotificationType,
  SchedulingCatalogSubject,
  StudentActivationStage,
  StudentAdmissionStatus,
  StudentMyAcademicsResponse,
  StudentMyScheduleItem,
  StudentMySubjectItem,
  StudentPackageStatus,
  StudentSubjectEnrollment,
  TeacherAssignedClassItem,
  TeacherAssignedClassesResponse,
  TeacherSubjectAssignment,
} from '../types/lms.ts';
import {
  getDb,
  pushAdminNotification,
  recordAdminAuditLog,
  saveDb,
  type LmsDatabase,
  type SessionPayload,
  type StoredUser,
} from './db.ts';

export interface ClassSchedulingAuthRequest extends Request {
  authUser?: SessionPayload;
}

export interface ClassSchedulingRouteDeps {
  requireAuth: (req: ClassSchedulingAuthRequest, res: Response, next: NextFunction) => void;
  requireVerifiedStaff: (req: ClassSchedulingAuthRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: ClassSchedulingAuthRequest, res: Response, next: NextFunction) => void;
  enrichPublicUser: (user: StoredUser, courses: Course[]) => PublicUser;
}

const VALID_PLATFORMS: ScheduleMeetingPlatform[] = [
  'Google Meet',
  'Zoom',
  'Microsoft Teams',
  'B.H.G Virtual Classroom',
  'Other',
];

const VALID_LEVELS: LevelTrack[] = ['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'];

function cleanText(value: unknown, maxLen = 400): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isValidTime24(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * Ghana (Africa/Accra) observes GMT (UTC+00:00) year-round without daylight saving transitions.
 */
function ghanaDateTimeToIso(dateStr: string, timeStr: string): string {
  return `${dateStr}T${timeStr}:00.000Z`;
}

function isSafeMeetingUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && !/[\r\n]/.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isStudentApproved(user: StoredUser): boolean {
  if (user.role !== 'student') return false;
  if (user.isSuspended) return false;
  if (
    user.admissionStatus === 'pending_review' ||
    user.admissionStatus === 'waitlisted' ||
    user.admissionStatus === 'rejected' ||
    user.admissionStatus === 'suspended'
  ) {
    return false;
  }
  return true;
}

export function resolveEffectivePackageStatus(
  db: LmsDatabase,
  student: StoredUser
): StudentPackageStatus {
  if (student.packageStatus) {
    if (
      student.packageStatus === 'active' &&
      student.packageExpiresAt &&
      Date.parse(student.packageExpiresAt) < Date.now()
    ) {
      return 'expired';
    }
    return student.packageStatus;
  }
  const userPayments = db.payments.filter((p) => p.userId === student.id);
  if (userPayments.some((p) => p.status === 'verified')) return 'active';
  if (userPayments.some((p) => p.status === 'pending_verification')) return 'pending';
  return 'not_registered';
}

export interface StudentActivationSummary {
  stage: StudentActivationStage;
  stepNumber: number;
  label: string;
  isApproved: boolean;
  isPaymentVerified: boolean;
  hasAllocatedSubjects: boolean;
  allocatedSubjectCount: number;
  isAccountActive: boolean;
  packageStatus: StudentPackageStatus;
  blockingReason?: string;
}

export function computeStudentActivationState(
  db: LmsDatabase,
  student: StoredUser
): StudentActivationSummary {
  const packageStatus = resolveEffectivePackageStatus(db, student);
  const activeEnrollments = db.studentSubjectEnrollments.filter(
    (e) => e.studentId === student.id && e.status === 'active'
  );
  const allocatedSubjectCount = activeEnrollments.length;
  const hasAllocatedSubjects = allocatedSubjectCount > 0;
  const isPaymentVerified = packageStatus === 'active';

  if (student.isSuspended || student.admissionStatus === 'suspended') {
    return {
      stage: 'suspended',
      stepNumber: 0,
      label: 'Suspended',
      isApproved: false,
      isPaymentVerified,
      hasAllocatedSubjects,
      allocatedSubjectCount,
      isAccountActive: false,
      packageStatus,
      blockingReason:
        student.suspensionReason ||
        'Your student account is currently suspended. Contact B.H.G Administration for assistance.',
    };
  }

  if (student.admissionStatus === 'rejected') {
    return {
      stage: 'rejected',
      stepNumber: 0,
      label: 'Application Rejected',
      isApproved: false,
      isPaymentVerified,
      hasAllocatedSubjects,
      allocatedSubjectCount,
      isAccountActive: false,
      packageStatus,
      blockingReason:
        student.approvalRejectionReason ||
        'Your student application was not approved. Please contact B.H.G Administration.',
    };
  }

  if (!isStudentApproved(student)) {
    return {
      stage: 'pending_approval',
      stepNumber: 1,
      label: 'Pending Administrator Approval',
      isApproved: false,
      isPaymentVerified,
      hasAllocatedSubjects,
      allocatedSubjectCount,
      isAccountActive: false,
      packageStatus,
      blockingReason:
        'Your account is registered and awaiting Administrator approval. Learning materials, subjects, and live classes remain locked until approved.',
    };
  }

  if (!isPaymentVerified) {
    const label =
      packageStatus === 'pending'
        ? 'Approved – Payment Pending Verification'
        : packageStatus === 'expired'
          ? 'Approved – Package Expired'
          : packageStatus === 'suspended'
            ? 'Approved – Package Suspended'
            : 'Approved – Awaiting Payment';
    return {
      stage: 'approved_awaiting_payment',
      stepNumber: 2,
      label,
      isApproved: true,
      isPaymentVerified: false,
      hasAllocatedSubjects,
      allocatedSubjectCount,
      isAccountActive: false,
      packageStatus,
      blockingReason:
        packageStatus === 'pending'
          ? 'Your student application is approved and your payment is awaiting Administrator verification. Access will unlock once verified and subjects are allocated.'
          : 'Your student application is approved! Complete your learning package payment online or via Mobile Money / Bank Transfer for Administrator verification.',
    };
  }

  if (!hasAllocatedSubjects) {
    return {
      stage: 'payment_verified_awaiting_subjects',
      stepNumber: 3,
      label: 'Payment Verified – Awaiting Subject Allocation',
      isApproved: true,
      isPaymentVerified: true,
      hasAllocatedSubjects: false,
      allocatedSubjectCount: 0,
      isAccountActive: false,
      packageStatus,
      blockingReason:
        'Your payment has been verified! B.H.G Administration is finalizing your subject allocation. Your courses, materials, and class schedules will unlock as soon as your subjects are assigned.',
    };
  }

  return {
    stage: 'active',
    stepNumber: 5,
    label: 'Active – Full Access Granted',
    isApproved: true,
    isPaymentVerified: true,
    hasAllocatedSubjects: true,
    allocatedSubjectCount,
    isAccountActive: true,
    packageStatus,
  };
}

export function isTeacherVerifiedAndApproved(user: StoredUser): boolean {
  return user.role === 'instructor' && !user.isSuspended && user.teacherStatus === 'Verified';
}

function computeSectionLabel(item: {
  level: LevelTrack;
  category: string;
  programme?: string;
}): string {
  if (item.level === 'Upper Primary') return 'Upper Primary';
  if (item.level === 'JHS / BECE') {
    return item.category.toLowerCase().includes('core')
      ? 'JHS Core Subjects'
      : 'JHS Elective Subjects';
  }
  if (item.category.toLowerCase().includes('core')) {
    return 'WASSCE / SHS Core Subjects';
  }
  const prog = (item.programme || '').toLowerCase();
  if (prog.includes('science')) return 'WASSCE General Science';
  if (prog.includes('arts')) return 'WASSCE General Arts';
  if (prog.includes('business')) return 'WASSCE Business';
  return 'WASSCE Elective Subjects';
}

export function buildSchedulingCatalog(db: LmsDatabase): SchedulingCatalogSubject[] {
  const baseCatalog = getAllCatalogSubjects(db.courses);
  const byKey = new Map<string, SchedulingCatalogSubject>();

  for (const item of baseCatalog) {
    const key = makeTeacherSubjectKey({
      level: item.level,
      category: item.category,
      programme: item.programme,
      subjectName: item.subjectName,
    });
    if (!byKey.has(key)) {
      byKey.set(key, {
        subjectKey: key,
        subjectName: item.subjectName,
        level: item.level,
        category: item.category,
        programme: item.programme,
        businessOption: item.businessOption,
        linkedCourseId: item.linkedCourseId,
        sectionLabel: computeSectionLabel(item),
      });
    }
  }

  // Also include any custom admin-created courses not already represented in the canonical catalog
  for (const course of db.courses) {
    const level: LevelTrack = VALID_LEVELS.includes(course.level) ? course.level : 'JHS / BECE';
    const subjectName = (course.subjectName || course.subject || course.title).trim();
    const lowerName = subjectName.toLowerCase();
    const alreadyInCatalog = Array.from(byKey.values()).some(
      (c) =>
        c.linkedCourseId === course.id ||
        (c.level === level && c.subjectName.trim().toLowerCase() === lowerName)
    );
    if (alreadyInCatalog) continue;

    const category =
      level === 'Upper Primary'
        ? 'Upper Primary Subjects'
        : level === 'JHS / BECE'
          ? course.category === 'core'
            ? 'JHS Core Subjects'
            : 'JHS Other Subjects'
          : course.category === 'core'
            ? 'WASSCE Core Subjects'
            : 'WASSCE Elective Subjects';
    const programme =
      level === 'SHS / WASSCE' && course.category === 'elective' && course.shsProgramme
        ? course.shsProgramme === 'Science'
          ? 'General Science Programme'
          : `${course.shsProgramme} Programme`
        : undefined;
    const key = makeTeacherSubjectKey({ level, category, programme, subjectName });
    if (!byKey.has(key)) {
      byKey.set(key, {
        subjectKey: key,
        subjectName,
        level,
        category,
        programme,
        linkedCourseId: course.id,
        sectionLabel: computeSectionLabel({ level, category, programme }),
      });
    }
  }

  return Array.from(byKey.values());
}

export function getTeacherAuthorizedSubjects(
  teacher: StoredUser,
  db: LmsDatabase,
  catalog: SchedulingCatalogSubject[]
): SchedulingCatalogSubject[] {
  const catalogByKey = new Map(catalog.map((c) => [c.subjectKey, c]));
  const result = new Map<string, SchedulingCatalogSubject>();

  const registerRawSubject = (raw: {
    level: LevelTrack;
    category: string;
    programme?: string;
    businessOption?: string;
    subjectName: string;
    linkedCourseId?: string;
  }) => {
    const key = makeTeacherSubjectKey(raw);
    const matched = catalogByKey.get(key);
    if (matched) {
      result.set(matched.subjectKey, matched);
      return;
    }
    const lowerName = raw.subjectName.trim().toLowerCase();
    const byNameAndLevel = catalog.find(
      (c) => c.level === raw.level && c.subjectName.trim().toLowerCase() === lowerName
    );
    if (byNameAndLevel) {
      result.set(byNameAndLevel.subjectKey, byNameAndLevel);
      return;
    }
    result.set(key, {
      subjectKey: key,
      subjectName: raw.subjectName,
      level: raw.level,
      category: raw.category || 'Core Subjects',
      programme: raw.programme,
      businessOption: raw.businessOption,
      linkedCourseId: raw.linkedCourseId || '',
      sectionLabel: computeSectionLabel({
        level: raw.level,
        category: raw.category || 'Core Subjects',
        programme: raw.programme,
      }),
    });
  };

  // 1. Structured assignedSubjects on the teacher profile
  if (Array.isArray(teacher.assignedSubjects)) {
    for (const s of teacher.assignedSubjects) {
      if (s && s.subjectName) registerRawSubject(s);
    }
  }

  // 2. Subjects declared on the teacher's verified/approved application
  const linkedApps = db.teacherApplications.filter(
    (app) =>
      app.userId === teacher.id ||
      app.email.trim().toLowerCase() === teacher.email.trim().toLowerCase()
  );
  for (const app of linkedApps) {
    if (Array.isArray(app.subjectsTaught)) {
      for (const s of app.subjectsTaught) {
        if (s && s.subjectName) registerRawSubject(s);
      }
    }
  }

  // 3. Active teacherSubjectAssignments already approved by Admin
  for (const asgn of db.teacherSubjectAssignments) {
    if (asgn.teacherId === teacher.id && asgn.isActive) {
      const cat = catalogByKey.get(asgn.subjectKey);
      if (cat) {
        result.set(cat.subjectKey, cat);
      } else {
        registerRawSubject({
          level: asgn.level,
          category: asgn.category,
          programme: asgn.programme,
          businessOption: asgn.businessOption,
          subjectName: asgn.subjectName,
          linkedCourseId: asgn.linkedCourseId,
        });
      }
    }
  }

  // 4. Fallback via legacy curriculum resolver (for older teacher accounts with subjectSpecialization text)
  if (result.size === 0) {
    const resolved = resolveTeacherAssignedSubjects(teacher, db.courses);
    for (const s of resolved) {
      if (s && s.subjectName) registerRawSubject(s);
    }
  }

  return Array.from(result.values());
}

function getActiveEnrolledStudentsForSubject(
  db: LmsDatabase,
  subjectKey: string
): Array<{
  id: string;
  studentCode: string;
  name: string;
  email: string;
  gradeLevel: string;
}> {
  const activeIds = new Set(
    db.studentSubjectEnrollments
      .filter((e) => e.status === 'active' && e.subjectKey === subjectKey)
      .map((e) => e.studentId)
  );
  const students: Array<{
    id: string;
    studentCode: string;
    name: string;
    email: string;
    gradeLevel: string;
  }> = [];
  for (const user of db.users) {
    if (activeIds.has(user.id) && computeStudentActivationState(db, user).isAccountActive) {
      students.push({
        id: user.id,
        studentCode: user.studentCode || user.id.slice(0, 8).toUpperCase(),
        name: user.name,
        email: user.email,
        gradeLevel: user.gradeLevel || 'JHS 1',
      });
    }
  }
  return students.sort((a, b) => a.name.localeCompare(b.name));
}

export function syncStudentLegacyFields(db: LmsDatabase, student: StoredUser): void {
  const activation = computeStudentActivationState(db, student);
  const activeEnrollments = db.studentSubjectEnrollments.filter(
    (e) => e.studentId === student.id && e.status === 'active'
  );
  const linkedCourseIds = Array.from(
    new Set(activeEnrollments.map((e) => e.linkedCourseId).filter((id) => Boolean(id)))
  );

  // IMPORTANT: Preserve student.selectedSubjects as the student's registration preference.
  // Authoritative course access (grantedCourseIds) is ONLY unlocked when ALL 5-stage activation rules pass!
  if (!activation.isAccountActive) {
    student.grantedCourseIds = [];
    return;
  }

  student.grantedCourseIds = linkedCourseIds;

  if (!student.subjectAccess || typeof student.subjectAccess !== 'object') {
    student.subjectAccess = {};
  }
  const nowIso = new Date().toISOString();
  for (const cid of linkedCourseIds) {
    if (!student.subjectAccess[cid] || student.subjectAccess[cid].status !== 'granted') {
      student.subjectAccess[cid] = {
        courseId: cid,
        status: 'granted',
        grantedAt: nowIso,
        note: 'Active Student Subject Allocation',
      };
    }
    const hasEnrollment = db.enrollments.some((e) => e.userId === student.id && e.courseId === cid);
    if (!hasEnrollment) {
      db.enrollments.push({
        id: `enr_${crypto.randomUUID()}`,
        userId: student.id,
        courseId: cid,
        enrolledAt: nowIso,
        completedLessonIds: [],
        quizScores: {},
        notesByLesson: {},
      });
    }
  }
}

function syncTeacherLegacyFields(db: LmsDatabase, teacher: StoredUser): void {
  const activeAssignments = db.teacherSubjectAssignments.filter(
    (a) => a.teacherId === teacher.id && a.isActive
  );
  const existing = Array.isArray(teacher.assignedSubjects) ? teacher.assignedSubjects : [];
  const merged = new Map<string, (typeof existing)[number]>();
  for (const item of existing) {
    merged.set(makeTeacherSubjectKey(item), item);
  }
  for (const a of activeAssignments) {
    merged.set(a.subjectKey, {
      level: a.level,
      category: a.category,
      programme: a.programme,
      businessOption: a.businessOption,
      subjectName: a.subjectName,
      linkedCourseId: a.linkedCourseId,
    });
  }
  teacher.assignedSubjects = Array.from(merged.values());
}

export function detectScheduleConflicts(
  db: LmsDatabase,
  candidate: {
    teacherId: string;
    level: LevelTrack;
    className: string;
    subjectKey: string;
    scheduledDate: string;
    startTime: string;
    endTime: string;
    meetingLink: string;
  },
  excludeScheduleId?: string
): ScheduleConflictItem[] {
  const conflicts: ScheduleConflictItem[] = [];
  const startMs = Date.parse(ghanaDateTimeToIso(candidate.scheduledDate, candidate.startTime));
  const endMs = Date.parse(ghanaDateTimeToIso(candidate.scheduledDate, candidate.endTime));
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return conflicts;
  }

  const normalizedClass = candidate.className.trim().toLowerCase();
  const normalizedLink = candidate.meetingLink.trim().toLowerCase();
  const isExternalSharedLink =
    normalizedLink.startsWith('http://') || normalizedLink.startsWith('https://');

  for (const existing of db.classSchedules) {
    if (existing.id === excludeScheduleId) continue;
    if (existing.status === 'cancelled') continue;

    const exStartMs = Date.parse(existing.startTimeIso);
    const exEndMs = Date.parse(existing.endTimeIso);
    if (!Number.isFinite(exStartMs) || !Number.isFinite(exEndMs)) continue;

    const overlaps = startMs < exEndMs && endMs > exStartMs;
    if (!overlaps) continue;

    if (existing.teacherId === candidate.teacherId) {
      conflicts.push({
        kind: 'teacher',
        conflictingScheduleId: existing.id,
        title: existing.title,
        subjectName: existing.subjectName,
        className: existing.className,
        teacherName: existing.teacherName,
        scheduledDate: existing.scheduledDate,
        startTime: existing.startTime,
        endTime: existing.endTime,
        reason: `Teacher ${existing.teacherName} is already assigned to "${existing.title}" (${existing.subjectName}) on ${existing.scheduledDate} from ${existing.startTime} to ${existing.endTime}.`,
      });
    }

    if (
      existing.level === candidate.level &&
      existing.className.trim().toLowerCase() === normalizedClass
    ) {
      conflicts.push({
        kind: 'class',
        conflictingScheduleId: existing.id,
        title: existing.title,
        subjectName: existing.subjectName,
        className: existing.className,
        teacherName: existing.teacherName,
        scheduledDate: existing.scheduledDate,
        startTime: existing.startTime,
        endTime: existing.endTime,
        reason: `Class ${existing.className} (${existing.level}) already has "${existing.title}" (${existing.subjectName}) scheduled on ${existing.scheduledDate} from ${existing.startTime} to ${existing.endTime}.`,
      });
    }

    if (
      isExternalSharedLink &&
      existing.meetingLink.trim().toLowerCase() === normalizedLink &&
      existing.teacherId !== candidate.teacherId
    ) {
      conflicts.push({
        kind: 'meeting',
        conflictingScheduleId: existing.id,
        title: existing.title,
        subjectName: existing.subjectName,
        className: existing.className,
        teacherName: existing.teacherName,
        scheduledDate: existing.scheduledDate,
        startTime: existing.startTime,
        endTime: existing.endTime,
        reason: `The meeting link overlaps with another published lesson "${existing.title}" on ${existing.scheduledDate} from ${existing.startTime} to ${existing.endTime}.`,
      });
    }
  }

  // Also check overlap against existing published B.H.G Virtual Classrooms
  for (const room of db.virtualClassrooms) {
    if (room.status === 'ended') continue;
    const roomStartMs = Date.parse(room.startTimeIso);
    const roomEndMs = roomStartMs + Math.max(15, Number(room.durationMinutes) || 60) * 60_000;
    if (!Number.isFinite(roomStartMs) || !Number.isFinite(roomEndMs)) continue;
    if (!(startMs < roomEndMs && endMs > roomStartMs)) continue;

    const roomDate = room.date || room.startTimeIso.slice(0, 10);
    const roomStart = room.time || room.startTimeIso.slice(11, 16);
    const roomEnd = new Date(roomEndMs).toISOString().slice(11, 16);

    if (
      Array.isArray(room.assignedTeacherIds) &&
      room.assignedTeacherIds.includes(candidate.teacherId)
    ) {
      conflicts.push({
        kind: 'meeting',
        conflictingScheduleId: room.id,
        title: room.topic,
        subjectName: room.subjectName,
        className: room.className || room.level,
        teacherName: (room.teacherNames || []).join(', ') || 'Assigned Teacher',
        scheduledDate: roomDate,
        startTime: roomStart,
        endTime: roomEnd,
        reason: `Selected teacher already has a published B.H.G Virtual Classroom "${room.topic}" on ${roomDate} from ${roomStart} to ${roomEnd}.`,
      });
    } else if (
      room.level === candidate.level &&
      (room.className || '').trim().toLowerCase() === normalizedClass
    ) {
      conflicts.push({
        kind: 'meeting',
        conflictingScheduleId: room.id,
        title: room.topic,
        subjectName: room.subjectName,
        className: room.className || room.level,
        teacherName: (room.teacherNames || []).join(', ') || 'Assigned Teacher',
        scheduledDate: roomDate,
        startTime: roomStart,
        endTime: roomEnd,
        reason: `Class ${room.className || room.level} already has a published Virtual Classroom "${room.topic}" on ${roomDate} from ${roomStart} to ${roomEnd}.`,
      });
    }
  }

  return conflicts;
}

export function createNotification(
  db: LmsDatabase,
  payload: {
    recipientUserId: string;
    recipientRole: 'admin' | 'instructor' | 'student';
    type: ScheduleNotificationType;
    title: string;
    message: string;
    scheduleId?: string;
    subjectKey?: string;
    subjectName?: string;
  }
): ScheduleNotification {
  const entry: ScheduleNotification = {
    id: `snotif-${crypto.randomBytes(6).toString('hex')}`,
    recipientUserId: payload.recipientUserId,
    recipientRole: payload.recipientRole,
    type: payload.type,
    title: payload.title,
    message: payload.message,
    scheduleId: payload.scheduleId,
    subjectKey: payload.subjectKey,
    subjectName: payload.subjectName,
    read: false,
    createdAt: new Date().toISOString(),
  };
  db.scheduleNotifications.unshift(entry);
  if (db.scheduleNotifications.length > 1200) {
    db.scheduleNotifications = db.scheduleNotifications.slice(0, 1200);
  }
  return entry;
}

function notifyAdmins(
  db: LmsDatabase,
  payload: {
    scheduleNotifType: ScheduleNotificationType;
    adminNotifType:
      | 'teacher_assigned'
      | 'schedule_published'
      | 'schedule_updated'
      | 'schedule_cancelled'
      | 'schedule_change_requested';
    title: string;
    message: string;
    targetId: string;
    scheduleId?: string;
    subjectKey?: string;
    subjectName?: string;
  }
): void {
  pushAdminNotification(db, {
    type: payload.adminNotifType,
    title: payload.title,
    message: payload.message,
    targetType: 'schedule',
    targetId: payload.targetId,
  });
  const adminUsers = db.users.filter((u) => u.role === 'admin');
  const recipientIds = adminUsers.length > 0 ? adminUsers.map((u) => u.id) : ['admin'];
  for (const adminId of recipientIds) {
    createNotification(db, {
      recipientUserId: adminId,
      recipientRole: 'admin',
      type: payload.scheduleNotifType,
      title: payload.title,
      message: payload.message,
      scheduleId: payload.scheduleId,
      subjectKey: payload.subjectKey,
      subjectName: payload.subjectName,
    });
  }
}

export function registerClassSchedulingRoutes(
  app: Express,
  deps: ClassSchedulingRouteDeps
): void {
  const { requireAuth, requireVerifiedStaff, requireAdmin } = deps;

  // ==========================================================================
  // 1. ADMINISTRATOR – OVERVIEW, APPROVED STUDENTS, TEACHER ASSIGNMENTS, SCHEDULES
  // ==========================================================================

  app.get('/api/admin/scheduling/overview', requireAdmin, (_req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const catalog = buildSchedulingCatalog(db);
    const nowMs = Date.now();

    const activeEnrollments = db.studentSubjectEnrollments.filter((e) => e.status === 'active');
    const activeTeacherAssignments = db.teacherSubjectAssignments.filter((a) => a.isActive);

    const studentRows: AdminSchedulingStudentRow[] = db.users
      .filter((u) => u.role === 'student')
      .map((student) => {
        const approved = isStudentApproved(student);
        const enrollments = activeEnrollments.filter((e) => e.studentId === student.id);
        return {
          id: student.id,
          studentCode: student.studentCode || student.id.slice(0, 8).toUpperCase(),
          name: student.name,
          email: student.email,
          phone: student.phone,
          gradeLevel: student.gradeLevel || 'JHS 1',
          admissionStatus: student.isSuspended
            ? 'suspended'
            : student.admissionStatus || (approved ? 'approved' : 'pending_review'),
          isApproved: approved,
          isSuspended: Boolean(student.isSuspended),
          createdAt: student.createdAt,
          enrollments,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const approvedStudents = studentRows.filter((s) => s.isApproved);
    const pendingStudents = studentRows.filter((s) => !s.isApproved);

    const verifiedTeachers: AdminSchedulingTeacherRow[] = db.users
      .filter((u) => isTeacherVerifiedAndApproved(u))
      .map((teacher) => {
        const authorizedSubjects = getTeacherAuthorizedSubjects(teacher, db, catalog);
        const activeAssignments = activeTeacherAssignments.filter((a) => a.teacherId === teacher.id);
        const teacherSchedules = db.classSchedules.filter(
          (s) => s.teacherId === teacher.id && s.status !== 'cancelled'
        );
        const upcomingCount = teacherSchedules.filter(
          (s) => s.status === 'published' && Date.parse(s.endTimeIso) >= nowMs
        ).length;
        return {
          id: teacher.id,
          name: teacher.name,
          email: teacher.email,
          phone: teacher.phone,
          teacherStatus: teacher.teacherStatus || 'Verified',
          isVerified: true,
          isSuspended: Boolean(teacher.isSuspended),
          subjectSpecialization: teacher.subjectSpecialization,
          authorizedSubjects,
          activeAssignments,
          assignedLessonsCount: teacherSchedules.length,
          upcomingLessonsCount: upcomingCount,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const enrichedSchedules = db.classSchedules
      .map((schedule) => {
        const enrolledStudents = getActiveEnrolledStudentsForSubject(db, schedule.subjectKey);
        return {
          ...schedule,
          enrolledStudentCount: enrolledStudents.length,
          enrolledStudents: enrolledStudents.map((s) => ({
            id: s.id,
            name: s.name,
            email: s.email,
            gradeLevel: s.gradeLevel,
          })),
        };
      })
      .sort((a, b) => Date.parse(a.startTimeIso) - Date.parse(b.startTimeIso));

    const publishedActiveSchedules = enrichedSchedules.filter((s) => s.status === 'published');
    const upcomingLessons = publishedActiveSchedules.filter((s) => Date.parse(s.endTimeIso) >= nowMs);
    const teachersWithAssignedLessonsSet = new Set(
      enrichedSchedules
        .filter((s) => s.status !== 'cancelled' && Boolean(s.teacherId))
        .map((s) => s.teacherId)
    );
    const lessonsRequiringTeacherCount = enrichedSchedules.filter(
      (s) =>
        s.status !== 'cancelled' &&
        (!s.teacherId ||
          !verifiedTeachers.some((t) => t.id === s.teacherId))
    ).length;

    const adminNotifications = db.scheduleNotifications
      .filter((n) => n.recipientRole === 'admin')
      .slice(0, 60);

    const payload: AdminSchedulingOverviewResponse = {
      summary: {
        totalApprovedStudents: approvedStudents.length,
        pendingStudentsCount: pendingStudents.length,
        totalVerifiedTeachers: verifiedTeachers.length,
        totalAvailableSubjects: catalog.length,
        totalStudentSubjectEnrollments: activeEnrollments.length,
        totalScheduledLessons: enrichedSchedules.filter((s) => s.status !== 'cancelled').length,
        upcomingLessonsCount: upcomingLessons.length,
        teachersWithAssignedLessonsCount: teachersWithAssignedLessonsSet.size,
        lessonsRequiringTeacherCount,
        pendingChangeRequestsCount: db.scheduleChangeRequests.filter((r) => r.status === 'pending').length,
      },
      approvedStudents,
      pendingStudents,
      verifiedTeachers,
      catalogSubjects: catalog,
      studentEnrollments: activeEnrollments,
      teacherAssignments: activeTeacherAssignments,
      schedules: enrichedSchedules,
      changeRequests: db.scheduleChangeRequests,
      notifications: adminNotifications,
    };

    res.json(payload);
  });

  // Approve a pending student so they become eligible for subject enrollment
  app.post('/api/admin/scheduling/students/:studentId/approve', requireAdmin, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const studentId = cleanText(req.params.studentId, 120);
    const student = db.users.find((u) => u.id === studentId && u.role === 'student');
    if (!student) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }

    student.admissionStatus = 'approved';
    student.isSuspended = false;

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: 'Approved student for subject enrollment',
      targetType: 'student',
      targetId: student.id,
      targetLabel: `${student.name} (${student.email})`,
    });

    saveDb(db);
    res.json({ ok: true, studentId: student.id, admissionStatus: student.admissionStatus });
  });

  // Bulk assign / synchronize subjects for an APPROVED student (prevents duplicates, enforces approval)
  app.put('/api/admin/scheduling/students/:studentId/enrollments', requireAdmin, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const studentId = cleanText(req.params.studentId, 120);
    const student = db.users.find((u) => u.id === studentId && u.role === 'student');
    if (!student) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }
    if (!isStudentApproved(student)) {
      res.status(403).json({
        error: 'Only approved students are eligible for normal subject enrollment. Approve this student first.',
      });
      return;
    }

    const rawKeys: unknown[] | null = Array.isArray(req.body?.subjectKeys) ? req.body.subjectKeys : null;
    if (!rawKeys) {
      res.status(400).json({ error: 'subjectKeys array is required.' });
      return;
    }

    const catalog = buildSchedulingCatalog(db);
    const catalogByKey = new Map(catalog.map((c) => [c.subjectKey, c]));
    const desiredKeys: string[] = Array.from(
      new Set<string>(
        rawKeys
          .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          .map((k) => k.trim())
      )
    );

    const invalidKeys = desiredKeys.filter((k) => !catalogByKey.has(k));
    if (invalidKeys.length > 0) {
      res.status(400).json({ error: `Unknown subject key(s): ${invalidKeys.join(', ')}` });
      return;
    }

    const nowIso = new Date().toISOString();
    const addedNames: string[] = [];
    const removedNames: string[] = [];

    // Mark removed enrollments
    for (const existing of db.studentSubjectEnrollments) {
      if (existing.studentId === student.id && existing.status === 'active') {
        if (!desiredKeys.includes(existing.subjectKey)) {
          existing.status = 'removed';
          existing.updatedAt = nowIso;
          removedNames.push(existing.subjectName);
        }
      }
    }

    // Add missing enrollments (prevent duplicates)
    for (const key of desiredKeys) {
      const subject = catalogByKey.get(key)!;
      const alreadyActive = db.studentSubjectEnrollments.find(
        (e) => e.studentId === student.id && e.subjectKey === key && e.status === 'active'
      );
      if (!alreadyActive) {
        db.studentSubjectEnrollments.push({
          id: `sse-${crypto.randomBytes(6).toString('hex')}`,
          studentId: student.id,
          studentName: student.name,
          studentEmail: student.email,
          studentGradeLevel: student.gradeLevel || 'JHS 1',
          subjectKey: subject.subjectKey,
          subjectName: subject.subjectName,
          level: subject.level,
          category: subject.category,
          programme: subject.programme,
          businessOption: subject.businessOption,
          linkedCourseId: subject.linkedCourseId,
          status: 'active',
          assignedByAdminId: req.authUser!.userId,
          assignedByAdminName: req.authUser!.name,
          assignedAt: nowIso,
          updatedAt: nowIso,
        });
        addedNames.push(subject.subjectName);
      }
    }

    syncStudentLegacyFields(db, student);

    if (addedNames.length > 0 || removedNames.length > 0) {
      const summaryParts: string[] = [];
      if (addedNames.length > 0) summaryParts.push(`Enrolled in: ${addedNames.join(', ')}`);
      if (removedNames.length > 0) summaryParts.push(`Removed from: ${removedNames.join(', ')}`);

      createNotification(db, {
        recipientUserId: student.id,
        recipientRole: 'student',
        type: 'enrollment_updated',
        title: 'Your Enrolled Subjects Have Been Updated',
        message: `${summaryParts.join(' · ')}. Visit My Subjects and My Class Schedule to view your classes.`,
      });

      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: 'Updated student subject enrollments',
        targetType: 'student',
        targetId: student.id,
        targetLabel: `${student.name} (${student.email})`,
        details: summaryParts.join(' | '),
      });
    }

    saveDb(db);
    const activeEnrollments = db.studentSubjectEnrollments.filter(
      (e) => e.studentId === student.id && e.status === 'active'
    );
    res.json({
      enrollments: activeEnrollments,
      addedSubjects: addedNames,
      removedSubjects: removedNames,
    });
  });

  // Add a single subject enrollment for an APPROVED student (explicit duplicate check)
  app.post('/api/admin/scheduling/students/:studentId/enrollments', requireAdmin, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const studentId = cleanText(req.params.studentId, 120);
    const subjectKey = cleanText(req.body?.subjectKey, 240);

    const student = db.users.find((u) => u.id === studentId && u.role === 'student');
    if (!student) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }
    if (!isStudentApproved(student)) {
      res.status(403).json({
        error: 'Only approved students can be enrolled in subjects.',
      });
      return;
    }

    const catalog = buildSchedulingCatalog(db);
    const subject = catalog.find((c) => c.subjectKey === subjectKey);
    if (!subject) {
      res.status(400).json({ error: 'Selected subject was not found in the B.H.G curriculum catalog.' });
      return;
    }

    const duplicate = db.studentSubjectEnrollments.find(
      (e) => e.studentId === student.id && e.subjectKey === subject.subjectKey && e.status === 'active'
    );
    if (duplicate) {
      res.status(409).json({
        error: `${student.name} is already enrolled in ${subject.subjectName} (${subject.level}).`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const record: StudentSubjectEnrollment = {
      id: `sse-${crypto.randomBytes(6).toString('hex')}`,
      studentId: student.id,
      studentName: student.name,
      studentEmail: student.email,
      studentGradeLevel: student.gradeLevel || 'JHS 1',
      subjectKey: subject.subjectKey,
      subjectName: subject.subjectName,
      level: subject.level,
      category: subject.category,
      programme: subject.programme,
      businessOption: subject.businessOption,
      linkedCourseId: subject.linkedCourseId,
      status: 'active',
      assignedByAdminId: req.authUser!.userId,
      assignedByAdminName: req.authUser!.name,
      assignedAt: nowIso,
      updatedAt: nowIso,
    };

    db.studentSubjectEnrollments.push(record);
    syncStudentLegacyFields(db, student);

    createNotification(db, {
      recipientUserId: student.id,
      recipientRole: 'student',
      type: 'enrollment_updated',
      title: `Enrolled in ${subject.subjectName}`,
      message: `You have been enrolled in ${subject.subjectName} (${subject.level}). Published class schedules for this subject are now available in your dashboard.`,
      subjectKey: subject.subjectKey,
      subjectName: subject.subjectName,
    });

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: `Enrolled student in ${subject.subjectName}`,
      targetType: 'student',
      targetId: student.id,
      targetLabel: `${student.name} (${student.email})`,
      details: `${subject.level} · ${subject.category}`,
    });

    saveDb(db);
    res.status(201).json({ enrollment: record });
  });

  // Remove a subject enrollment for a student
  app.delete(
    '/api/admin/scheduling/students/:studentId/enrollments/:enrollmentId',
    requireAdmin,
    (req: ClassSchedulingAuthRequest, res: Response) => {
      const db = getDb();
      const studentId = cleanText(req.params.studentId, 120);
      const enrollmentId = cleanText(req.params.enrollmentId, 120);

      const enrollment = db.studentSubjectEnrollments.find(
        (e) => e.id === enrollmentId && e.studentId === studentId && e.status === 'active'
      );
      if (!enrollment) {
        res.status(404).json({ error: 'Active subject enrollment not found.' });
        return;
      }

      enrollment.status = 'removed';
      enrollment.updatedAt = new Date().toISOString();

      const student = db.users.find((u) => u.id === studentId);
      if (student) {
        syncStudentLegacyFields(db, student);
        createNotification(db, {
          recipientUserId: student.id,
          recipientRole: 'student',
          type: 'enrollment_updated',
          title: `Subject Enrollment Updated`,
          message: `You have been removed from ${enrollment.subjectName} (${enrollment.level}) by Administration.`,
          subjectKey: enrollment.subjectKey,
          subjectName: enrollment.subjectName,
        });
      }

      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: `Removed student from ${enrollment.subjectName}`,
        targetType: 'student',
        targetId: studentId,
        targetLabel: `${enrollment.studentName} (${enrollment.studentEmail})`,
      });

      saveDb(db);
      res.json({ ok: true });
    }
  );

  // ==========================================================================
  // 2. ADMINISTRATOR – TEACHER SUBJECT ASSIGNMENTS (VERIFIED & AUTHORIZED ONLY)
  // ==========================================================================

  app.post('/api/admin/scheduling/teacher-assignments', requireAdmin, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const teacherId = cleanText(req.body?.teacherId, 120);
    const subjectKey = cleanText(req.body?.subjectKey, 240);

    const teacher = db.users.find((u) => u.id === teacherId && u.role === 'instructor');
    if (!teacher) {
      res.status(404).json({ error: 'Teacher account not found.' });
      return;
    }
    if (!isTeacherVerifiedAndApproved(teacher)) {
      res.status(403).json({
        error: 'Only verified and approved teachers are eligible for teaching assignments.',
      });
      return;
    }

    const catalog = buildSchedulingCatalog(db);
    const subject = catalog.find((c) => c.subjectKey === subjectKey);
    if (!subject) {
      res.status(400).json({ error: 'Selected subject was not found in the B.H.G curriculum catalog.' });
      return;
    }

    const authorizedSubjects = getTeacherAuthorizedSubjects(teacher, db, catalog);
    const isAuthorized = authorizedSubjects.some((s) => s.subjectKey === subject.subjectKey);
    if (!isAuthorized) {
      res.status(403).json({
        error: `${teacher.name} is not qualified or authorized to teach ${subject.subjectName} (${subject.level}). A teacher may only be assigned to subjects they are authorized to teach.`,
      });
      return;
    }

    const duplicate = db.teacherSubjectAssignments.find(
      (a) => a.teacherId === teacher.id && a.subjectKey === subject.subjectKey && a.isActive
    );
    if (duplicate) {
      res.status(409).json({
        error: `${teacher.name} is already assigned to teach ${subject.subjectName} (${subject.level}).`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const assignment: TeacherSubjectAssignment = {
      id: `tsa-${crypto.randomBytes(6).toString('hex')}`,
      teacherId: teacher.id,
      teacherName: teacher.name,
      teacherEmail: teacher.email,
      subjectKey: subject.subjectKey,
      subjectName: subject.subjectName,
      level: subject.level,
      category: subject.category,
      programme: subject.programme,
      businessOption: subject.businessOption,
      linkedCourseId: subject.linkedCourseId,
      isActive: true,
      assignedByAdminId: req.authUser!.userId,
      assignedByAdminName: req.authUser!.name,
      assignedAt: nowIso,
      updatedAt: nowIso,
    };

    db.teacherSubjectAssignments.push(assignment);
    syncTeacherLegacyFields(db, teacher);

    createNotification(db, {
      recipientUserId: teacher.id,
      recipientRole: 'instructor',
      type: 'teacher_assigned',
      title: `Subject Assignment Confirmed: ${subject.subjectName}`,
      message: `Administration has assigned you to teach ${subject.subjectName} (${subject.level} · ${subject.category}).`,
      subjectKey: subject.subjectKey,
      subjectName: subject.subjectName,
    });

    notifyAdmins(db, {
      scheduleNotifType: 'teacher_assigned',
      adminNotifType: 'teacher_assigned',
      title: `Teacher Assigned: ${teacher.name} → ${subject.subjectName}`,
      message: `${teacher.name} (${teacher.email}) is now assigned to ${subject.subjectName} (${subject.level}).`,
      targetId: assignment.id,
      subjectKey: subject.subjectKey,
      subjectName: subject.subjectName,
    });

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: `Assigned teacher to ${subject.subjectName}`,
      targetType: 'teacher',
      targetId: teacher.id,
      targetLabel: `${teacher.name} (${teacher.email})`,
      details: `${subject.level} · ${subject.subjectName}`,
    });

    saveDb(db);
    res.status(201).json({ assignment });
  });

  app.delete(
    '/api/admin/scheduling/teacher-assignments/:assignmentId',
    requireAdmin,
    (req: ClassSchedulingAuthRequest, res: Response) => {
      const db = getDb();
      const assignmentId = cleanText(req.params.assignmentId, 120);
      const assignment = db.teacherSubjectAssignments.find((a) => a.id === assignmentId && a.isActive);
      if (!assignment) {
        res.status(404).json({ error: 'Active teacher subject assignment not found.' });
        return;
      }

      assignment.isActive = false;
      assignment.updatedAt = new Date().toISOString();

      createNotification(db, {
        recipientUserId: assignment.teacherId,
        recipientRole: 'instructor',
        type: 'teacher_removed',
        title: `Subject Assignment Removed: ${assignment.subjectName}`,
        message: `Administration has removed your subject assignment for ${assignment.subjectName} (${assignment.level}).`,
        subjectKey: assignment.subjectKey,
        subjectName: assignment.subjectName,
      });

      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: `Removed teacher assignment for ${assignment.subjectName}`,
        targetType: 'teacher',
        targetId: assignment.teacherId,
        targetLabel: `${assignment.teacherName} (${assignment.teacherEmail})`,
      });

      saveDb(db);
      res.json({ ok: true });
    }
  );

  // ==========================================================================
  // 3. ADMINISTRATOR – CLASS SCHEDULE CREATION, CONFLICT CHECK, REASSIGNMENT & CANCELLATION
  // ==========================================================================

  app.post('/api/admin/scheduling/schedules/check-conflicts', requireAdmin, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const teacherId = cleanText(req.body?.teacherId, 120);
    const level = cleanText(req.body?.level, 40) as LevelTrack;
    const className = cleanText(req.body?.className, 80);
    const subjectKey = cleanText(req.body?.subjectKey, 240);
    const scheduledDate = cleanText(req.body?.scheduledDate, 20);
    const startTime = cleanText(req.body?.startTime, 10);
    const endTime = cleanText(req.body?.endTime, 10);
    const meetingLink = cleanText(req.body?.meetingLink, 500);
    const excludeScheduleId = cleanText(req.body?.excludeScheduleId, 120) || undefined;

    if (!isValidIsoDate(scheduledDate) || !isValidTime24(startTime) || !isValidTime24(endTime)) {
      res.status(400).json({ error: 'Provide a valid date (YYYY-MM-DD), start time, and end time (HH:mm).' });
      return;
    }
    if (endTime <= startTime) {
      res.status(400).json({ error: 'End time must be later than start time.' });
      return;
    }

    const conflicts = detectScheduleConflicts(
      db,
      {
        teacherId,
        level: VALID_LEVELS.includes(level) ? level : 'JHS / BECE',
        className,
        subjectKey,
        scheduledDate,
        startTime,
        endTime,
        meetingLink,
      },
      excludeScheduleId
    );

    res.json({ hasConflict: conflicts.length > 0, conflicts });
  });

  app.post('/api/admin/scheduling/schedules', requireAdmin, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const catalog = buildSchedulingCatalog(db);

    const subjectKey = cleanText(req.body?.subjectKey, 240);
    const className = cleanText(req.body?.className, 80);
    const title = cleanText(req.body?.title, 180);
    const description = cleanText(req.body?.description, 1200);
    const instructions = cleanText(req.body?.instructions, 1600);
    const teacherId = cleanText(req.body?.teacherId, 120);
    const scheduledDate = cleanText(req.body?.scheduledDate, 20);
    const startTime = cleanText(req.body?.startTime, 10);
    const endTime = cleanText(req.body?.endTime, 10);
    const meetingPlatformRaw = cleanText(req.body?.meetingPlatform, 60) as ScheduleMeetingPlatform;
    const meetingPlatform: ScheduleMeetingPlatform = VALID_PLATFORMS.includes(meetingPlatformRaw)
      ? meetingPlatformRaw
      : 'Google Meet';
    let meetingLink = cleanText(req.body?.meetingLink, 500);
    if (!meetingLink && meetingPlatform === 'B.H.G Virtual Classroom') {
      meetingLink = '/classroom';
    }
    const allowTeacherNotes = req.body?.allowTeacherNotes !== false;

    const subject = catalog.find((c) => c.subjectKey === subjectKey);
    if (!subject) {
      res.status(400).json({ error: 'Please select a valid subject from the B.H.G curriculum.' });
      return;
    }
    if (!className) {
      res.status(400).json({ error: 'Academic class or level label (e.g. JHS 2, SHS 3 Science) is required.' });
      return;
    }
    if (!title) {
      res.status(400).json({ error: 'Lesson or meeting title is required.' });
      return;
    }
    if (!teacherId) {
      res.status(400).json({
        error: 'A verified teacher authorized for this subject must be assigned before publishing a class schedule.',
      });
      return;
    }
    if (!isValidIsoDate(scheduledDate)) {
      res.status(400).json({ error: 'Provide a valid meeting date (YYYY-MM-DD).' });
      return;
    }
    if (!isValidTime24(startTime) || !isValidTime24(endTime)) {
      res.status(400).json({ error: 'Provide valid start and end times in 24-hour HH:mm format.' });
      return;
    }
    if (endTime <= startTime) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }
    if (!isSafeMeetingUrl(meetingLink)) {
      res.status(400).json({
        error: 'Provide a valid meeting link starting with https://, http://, or an internal /classroom link.',
      });
      return;
    }

    const teacher = db.users.find((u) => u.id === teacherId && u.role === 'instructor');
    if (!teacher || !isTeacherVerifiedAndApproved(teacher)) {
      res.status(403).json({
        error: 'The selected teacher is not verified and approved. Only verified teachers can be assigned to lessons.',
      });
      return;
    }

    const authorizedSubjects = getTeacherAuthorizedSubjects(teacher, db, catalog);
    const canTeachSubject = authorizedSubjects.some((s) => s.subjectKey === subject.subjectKey);
    if (!canTeachSubject) {
      res.status(403).json({
        error: `${teacher.name} is not authorized to teach ${subject.subjectName} (${subject.level}). Select a verified teacher authorized for this subject.`,
      });
      return;
    }

    // Conflict detection — block double-booking unless conflict is resolved
    const conflicts = detectScheduleConflicts(db, {
      teacherId: teacher.id,
      level: subject.level,
      className,
      subjectKey: subject.subjectKey,
      scheduledDate,
      startTime,
      endTime,
      meetingLink,
    });
    if (conflicts.length > 0) {
      res.status(409).json({
        error: `Schedule conflict detected: ${conflicts[0].reason}`,
        conflicts,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const schedule: ClassScheduleRecord = {
      id: `sched-${crypto.randomBytes(6).toString('hex')}`,
      level: subject.level,
      className,
      subjectKey: subject.subjectKey,
      subjectName: subject.subjectName,
      category: subject.category,
      programme: subject.programme,
      businessOption: subject.businessOption,
      linkedCourseId: subject.linkedCourseId,
      title,
      description,
      instructions,
      teacherId: teacher.id,
      teacherName: teacher.name,
      teacherEmail: teacher.email,
      scheduledDate,
      startTime,
      endTime,
      startTimeIso: ghanaDateTimeToIso(scheduledDate, startTime),
      endTimeIso: ghanaDateTimeToIso(scheduledDate, endTime),
      meetingPlatform,
      meetingLink,
      status: 'published',
      allowTeacherNotes,
      teacherNotes: '',
      attachments: [],
      previousTeacherIds: [],
      createdByAdminId: req.authUser!.userId,
      createdByAdminName: req.authUser!.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.classSchedules.push(schedule);

    // Notify assigned teacher
    createNotification(db, {
      recipientUserId: teacher.id,
      recipientRole: 'instructor',
      type: 'teacher_assigned',
      title: `New Class Assigned: ${schedule.subjectName} — ${schedule.title}`,
      message: `You have been assigned to teach "${schedule.title}" (${schedule.subjectName}, ${schedule.className}) on ${schedule.scheduledDate} from ${schedule.startTime} to ${schedule.endTime} GMT via ${schedule.meetingPlatform}.`,
      scheduleId: schedule.id,
      subjectKey: schedule.subjectKey,
      subjectName: schedule.subjectName,
    });

    // Notify ONLY enrolled approved students for this subject
    const enrolledStudents = getActiveEnrolledStudentsForSubject(db, schedule.subjectKey);
    for (const st of enrolledStudents) {
      createNotification(db, {
        recipientUserId: st.id,
        recipientRole: 'student',
        type: 'lesson_scheduled',
        title: `New ${schedule.subjectName} Class Scheduled`,
        message: `"${schedule.title}" with ${teacher.name} is scheduled for ${schedule.scheduledDate} (${schedule.startTime}–${schedule.endTime} GMT) on ${schedule.meetingPlatform}.`,
        scheduleId: schedule.id,
        subjectKey: schedule.subjectKey,
        subjectName: schedule.subjectName,
      });
    }

    // Notify Administrator & record audit log
    notifyAdmins(db, {
      scheduleNotifType: 'lesson_scheduled',
      adminNotifType: 'schedule_published',
      title: `Schedule Published: ${schedule.subjectName} (${schedule.className})`,
      message: `"${schedule.title}" assigned to ${teacher.name} on ${schedule.scheduledDate} (${schedule.startTime}–${schedule.endTime}). Notified ${enrolledStudents.length} enrolled student(s).`,
      targetId: schedule.id,
      scheduleId: schedule.id,
      subjectKey: schedule.subjectKey,
      subjectName: schedule.subjectName,
    });

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: `Published class schedule "${schedule.title}"`,
      targetType: 'schedule',
      targetId: schedule.id,
      targetLabel: `${schedule.subjectName} · ${schedule.className}`,
      details: `Teacher: ${teacher.name} | ${schedule.scheduledDate} ${schedule.startTime}-${schedule.endTime} | Students notified: ${enrolledStudents.length}`,
    });

    saveDb(db);
    res.status(201).json({
      schedule: {
        ...schedule,
        enrolledStudentCount: enrolledStudents.length,
        enrolledStudents: enrolledStudents.map((s) => ({
          id: s.id,
          name: s.name,
          email: s.email,
          gradeLevel: s.gradeLevel,
        })),
      },
      notifiedStudentsCount: enrolledStudents.length,
    });
  });

  // Update schedule details, reschedule time/date, or reassign teacher (immediately grants new & revokes old)
  app.patch('/api/admin/scheduling/schedules/:scheduleId', requireAdmin, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const scheduleId = cleanText(req.params.scheduleId, 120);
    const schedule = db.classSchedules.find((s) => s.id === scheduleId);
    if (!schedule) {
      res.status(404).json({ error: 'Class schedule not found.' });
      return;
    }

    const catalog = buildSchedulingCatalog(db);
    const nextClassName =
      typeof req.body?.className === 'string' ? cleanText(req.body.className, 80) : schedule.className;
    const nextTitle = typeof req.body?.title === 'string' ? cleanText(req.body.title, 180) : schedule.title;
    const nextDescription =
      typeof req.body?.description === 'string' ? cleanText(req.body.description, 1200) : schedule.description;
    const nextInstructions =
      typeof req.body?.instructions === 'string' ? cleanText(req.body.instructions, 1600) : schedule.instructions;
    const nextDate =
      typeof req.body?.scheduledDate === 'string'
        ? cleanText(req.body.scheduledDate, 20)
        : schedule.scheduledDate;
    const nextStartTime =
      typeof req.body?.startTime === 'string' ? cleanText(req.body.startTime, 10) : schedule.startTime;
    const nextEndTime =
      typeof req.body?.endTime === 'string' ? cleanText(req.body.endTime, 10) : schedule.endTime;
    const nextPlatformRaw =
      typeof req.body?.meetingPlatform === 'string'
        ? (cleanText(req.body.meetingPlatform, 60) as ScheduleMeetingPlatform)
        : schedule.meetingPlatform;
    const nextPlatform: ScheduleMeetingPlatform = VALID_PLATFORMS.includes(nextPlatformRaw)
      ? nextPlatformRaw
      : schedule.meetingPlatform;
    const nextMeetingLink =
      typeof req.body?.meetingLink === 'string'
        ? cleanText(req.body.meetingLink, 500)
        : schedule.meetingLink;
    const nextTeacherId =
      typeof req.body?.teacherId === 'string' ? cleanText(req.body.teacherId, 120) : schedule.teacherId;
    const nextAllowTeacherNotes =
      typeof req.body?.allowTeacherNotes === 'boolean'
        ? req.body.allowTeacherNotes
        : schedule.allowTeacherNotes;
    const nextStatusRaw =
      typeof req.body?.status === 'string' ? (cleanText(req.body.status, 20) as ClassScheduleStatus) : schedule.status;
    const nextStatus: ClassScheduleStatus =
      nextStatusRaw === 'published' || nextStatusRaw === 'completed' || nextStatusRaw === 'cancelled'
        ? nextStatusRaw
        : schedule.status;

    if (!nextClassName || !nextTitle) {
      res.status(400).json({ error: 'Class name and lesson title are required.' });
      return;
    }
    if (!nextTeacherId) {
      res.status(400).json({ error: 'Every scheduled lesson must have an assigned verified teacher.' });
      return;
    }
    if (!isValidIsoDate(nextDate) || !isValidTime24(nextStartTime) || !isValidTime24(nextEndTime)) {
      res.status(400).json({ error: 'Provide a valid date (YYYY-MM-DD) and start/end times (HH:mm).' });
      return;
    }
    if (nextEndTime <= nextStartTime) {
      res.status(400).json({ error: 'End time must be after start time.' });
      return;
    }
    if (!isSafeMeetingUrl(nextMeetingLink)) {
      res.status(400).json({ error: 'Provide a valid https://, http://, or /classroom meeting link.' });
      return;
    }

    const nextTeacher = db.users.find((u) => u.id === nextTeacherId && u.role === 'instructor');
    if (!nextTeacher || !isTeacherVerifiedAndApproved(nextTeacher)) {
      res.status(403).json({
        error: 'The selected teacher is not verified and approved for teaching assignments.',
      });
      return;
    }

    const authorizedSubjects = getTeacherAuthorizedSubjects(nextTeacher, db, catalog);
    if (!authorizedSubjects.some((s) => s.subjectKey === schedule.subjectKey)) {
      res.status(403).json({
        error: `${nextTeacher.name} is not authorized to teach ${schedule.subjectName} (${schedule.level}).`,
      });
      return;
    }

    if (nextStatus !== 'cancelled') {
      const conflicts = detectScheduleConflicts(
        db,
        {
          teacherId: nextTeacher.id,
          level: schedule.level,
          className: nextClassName,
          subjectKey: schedule.subjectKey,
          scheduledDate: nextDate,
          startTime: nextStartTime,
          endTime: nextEndTime,
          meetingLink: nextMeetingLink,
        },
        schedule.id
      );
      if (conflicts.length > 0) {
        res.status(409).json({
          error: `Schedule conflict detected: ${conflicts[0].reason}`,
          conflicts,
        });
        return;
      }
    }

    const oldTeacherId = schedule.teacherId;
    const oldTeacherName = schedule.teacherName;
    const teacherChanged = oldTeacherId !== nextTeacher.id;
    const timingChanged =
      schedule.scheduledDate !== nextDate ||
      schedule.startTime !== nextStartTime ||
      schedule.endTime !== nextEndTime;

    if (teacherChanged) {
      schedule.previousTeacherIds = Array.from(new Set([...(schedule.previousTeacherIds || []), oldTeacherId]));
    }

    schedule.className = nextClassName;
    schedule.title = nextTitle;
    schedule.description = nextDescription;
    schedule.instructions = nextInstructions;
    schedule.scheduledDate = nextDate;
    schedule.startTime = nextStartTime;
    schedule.endTime = nextEndTime;
    schedule.startTimeIso = ghanaDateTimeToIso(nextDate, nextStartTime);
    schedule.endTimeIso = ghanaDateTimeToIso(nextDate, nextEndTime);
    schedule.meetingPlatform = nextPlatform;
    schedule.meetingLink = nextMeetingLink;
    schedule.teacherId = nextTeacher.id;
    schedule.teacherName = nextTeacher.name;
    schedule.teacherEmail = nextTeacher.email;
    schedule.allowTeacherNotes = nextAllowTeacherNotes;
    schedule.status = nextStatus;
    schedule.updatedAt = new Date().toISOString();

    const enrolledStudents = getActiveEnrolledStudentsForSubject(db, schedule.subjectKey);

    if (teacherChanged) {
      // Immediately notify revoked teacher
      createNotification(db, {
        recipientUserId: oldTeacherId,
        recipientRole: 'instructor',
        type: 'teacher_removed',
        title: `Class Reassigned: ${schedule.subjectName} — ${schedule.title}`,
        message: `"${schedule.title}" (${schedule.scheduledDate}, ${schedule.startTime}–${schedule.endTime} GMT) has been reassigned to another teacher. Access has been removed from your My Assigned Classes list.`,
        scheduleId: schedule.id,
        subjectKey: schedule.subjectKey,
        subjectName: schedule.subjectName,
      });

      // Immediately notify newly assigned teacher
      createNotification(db, {
        recipientUserId: nextTeacher.id,
        recipientRole: 'instructor',
        type: 'teacher_assigned',
        title: `New Class Assigned: ${schedule.subjectName} — ${schedule.title}`,
        message: `You have been assigned to teach "${schedule.title}" (${schedule.className}) on ${schedule.scheduledDate} from ${schedule.startTime} to ${schedule.endTime} GMT via ${schedule.meetingPlatform}.`,
        scheduleId: schedule.id,
        subjectKey: schedule.subjectKey,
        subjectName: schedule.subjectName,
      });

      // Notify ONLY affected enrolled students about teacher change
      for (const st of enrolledStudents) {
        createNotification(db, {
          recipientUserId: st.id,
          recipientRole: 'student',
          type: 'teacher_changed',
          title: `Teacher Updated for ${schedule.subjectName}`,
          message: `"${schedule.title}" on ${schedule.scheduledDate} (${schedule.startTime}–${schedule.endTime} GMT) will now be taught by ${nextTeacher.name}.`,
          scheduleId: schedule.id,
          subjectKey: schedule.subjectKey,
          subjectName: schedule.subjectName,
        });
      }
    }

    if (timingChanged) {
      createNotification(db, {
        recipientUserId: nextTeacher.id,
        recipientRole: 'instructor',
        type: 'lesson_rescheduled',
        title: `Class Rescheduled: ${schedule.title}`,
        message: `"${schedule.title}" (${schedule.subjectName}) has been rescheduled to ${schedule.scheduledDate} from ${schedule.startTime} to ${schedule.endTime} GMT.`,
        scheduleId: schedule.id,
        subjectKey: schedule.subjectKey,
        subjectName: schedule.subjectName,
      });

      for (const st of enrolledStudents) {
        createNotification(db, {
          recipientUserId: st.id,
          recipientRole: 'student',
          type: 'lesson_rescheduled',
          title: `Class Rescheduled: ${schedule.subjectName}`,
          message: `"${schedule.title}" with ${nextTeacher.name} has been moved to ${schedule.scheduledDate} (${schedule.startTime}–${schedule.endTime} GMT).`,
          scheduleId: schedule.id,
          subjectKey: schedule.subjectKey,
          subjectName: schedule.subjectName,
        });
      }
    }

    notifyAdmins(db, {
      scheduleNotifType: teacherChanged ? 'teacher_changed' : 'lesson_rescheduled',
      adminNotifType: 'schedule_updated',
      title: teacherChanged
        ? `Teacher Reassigned: ${schedule.title}`
        : `Class Schedule Updated: ${schedule.title}`,
      message: teacherChanged
        ? `Reassigned "${schedule.title}" (${schedule.subjectName}) from ${oldTeacherName} to ${nextTeacher.name}.`
        : `Updated "${schedule.title}" (${schedule.scheduledDate} ${schedule.startTime}–${schedule.endTime}).`,
      targetId: schedule.id,
      scheduleId: schedule.id,
      subjectKey: schedule.subjectKey,
      subjectName: schedule.subjectName,
    });

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: teacherChanged
        ? `Reassigned schedule teacher (${oldTeacherName} -> ${nextTeacher.name})`
        : `Updated class schedule "${schedule.title}"`,
      targetType: 'schedule',
      targetId: schedule.id,
      targetLabel: `${schedule.subjectName} · ${schedule.className}`,
      details: `${schedule.scheduledDate} ${schedule.startTime}-${schedule.endTime} | Teacher: ${nextTeacher.name}`,
    });

    saveDb(db);
    res.json({
      schedule: {
        ...schedule,
        enrolledStudentCount: enrolledStudents.length,
        enrolledStudents: enrolledStudents.map((s) => ({
          id: s.id,
          name: s.name,
          email: s.email,
          gradeLevel: s.gradeLevel,
        })),
      },
      teacherChanged,
      timingChanged,
    });
  });

  // Cancel a scheduled class (notifies assigned teacher + enrolled students)
  app.post('/api/admin/scheduling/schedules/:scheduleId/cancel', requireAdmin, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const scheduleId = cleanText(req.params.scheduleId, 120);
    const reason = cleanText(req.body?.reason, 500) || 'Cancelled by B.H.G Administration';
    const schedule = db.classSchedules.find((s) => s.id === scheduleId);
    if (!schedule) {
      res.status(404).json({ error: 'Class schedule not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    schedule.status = 'cancelled';
    schedule.cancellationReason = reason;
    schedule.cancelledAt = nowIso;
    schedule.updatedAt = nowIso;

    // Notify assigned teacher
    createNotification(db, {
      recipientUserId: schedule.teacherId,
      recipientRole: 'instructor',
      type: 'lesson_cancelled',
      title: `Class Cancelled: ${schedule.subjectName} — ${schedule.title}`,
      message: `"${schedule.title}" scheduled for ${schedule.scheduledDate} (${schedule.startTime}–${schedule.endTime} GMT) has been cancelled. Reason: ${reason}`,
      scheduleId: schedule.id,
      subjectKey: schedule.subjectKey,
      subjectName: schedule.subjectName,
    });

    // Notify ONLY enrolled approved students for this subject
    const enrolledStudents = getActiveEnrolledStudentsForSubject(db, schedule.subjectKey);
    for (const st of enrolledStudents) {
      createNotification(db, {
        recipientUserId: st.id,
        recipientRole: 'student',
        type: 'lesson_cancelled',
        title: `Class Cancelled: ${schedule.subjectName}`,
        message: `"${schedule.title}" scheduled for ${schedule.scheduledDate} (${schedule.startTime}–${schedule.endTime} GMT) has been cancelled. Reason: ${reason}`,
        scheduleId: schedule.id,
        subjectKey: schedule.subjectKey,
        subjectName: schedule.subjectName,
      });
    }

    notifyAdmins(db, {
      scheduleNotifType: 'lesson_cancelled',
      adminNotifType: 'schedule_cancelled',
      title: `Class Cancelled: ${schedule.title}`,
      message: `Cancelled "${schedule.title}" (${schedule.subjectName}, ${schedule.scheduledDate}). Notified ${schedule.teacherName} and ${enrolledStudents.length} student(s).`,
      targetId: schedule.id,
      scheduleId: schedule.id,
      subjectKey: schedule.subjectKey,
      subjectName: schedule.subjectName,
    });

    recordAdminAuditLog(db, {
      adminUserId: req.authUser!.userId,
      adminName: req.authUser!.name,
      action: `Cancelled class schedule "${schedule.title}"`,
      targetType: 'schedule',
      targetId: schedule.id,
      targetLabel: `${schedule.subjectName} · ${schedule.className}`,
      details: `Reason: ${reason}`,
    });

    saveDb(db);
    res.json({ schedule, notifiedStudentsCount: enrolledStudents.length });
  });

  // Resolve a teacher's schedule change request
  app.post(
    '/api/admin/scheduling/change-requests/:requestId/resolve',
    requireAdmin,
    (req: ClassSchedulingAuthRequest, res: Response) => {
      const db = getDb();
      const requestId = cleanText(req.params.requestId, 120);
      const decision = cleanText(req.body?.decision, 20);
      const adminResponseNote = cleanText(req.body?.adminResponseNote, 600);
      const applyRequestedTime = req.body?.applyRequestedTime === true;

      if (decision !== 'approved' && decision !== 'declined') {
        res.status(400).json({ error: 'Decision must be "approved" or "declined".' });
        return;
      }

      const changeReq = db.scheduleChangeRequests.find((r) => r.id === requestId);
      if (!changeReq) {
        res.status(404).json({ error: 'Schedule change request not found.' });
        return;
      }

      const schedule = db.classSchedules.find((s) => s.id === changeReq.scheduleId);
      if (decision === 'approved' && applyRequestedTime && schedule) {
        const nextDate = changeReq.requestedDate || schedule.scheduledDate;
        const nextStart = changeReq.requestedStartTime || schedule.startTime;
        const nextEnd = changeReq.requestedEndTime || schedule.endTime;

        if (isValidIsoDate(nextDate) && isValidTime24(nextStart) && isValidTime24(nextEnd) && nextEnd > nextStart) {
          const conflicts = detectScheduleConflicts(
            db,
            {
              teacherId: schedule.teacherId,
              level: schedule.level,
              className: schedule.className,
              subjectKey: schedule.subjectKey,
              scheduledDate: nextDate,
              startTime: nextStart,
              endTime: nextEnd,
              meetingLink: schedule.meetingLink,
            },
            schedule.id
          );
          if (conflicts.length > 0) {
            res.status(409).json({
              error: `Cannot apply requested time due to conflict: ${conflicts[0].reason}`,
              conflicts,
            });
            return;
          }

          schedule.scheduledDate = nextDate;
          schedule.startTime = nextStart;
          schedule.endTime = nextEnd;
          schedule.startTimeIso = ghanaDateTimeToIso(nextDate, nextStart);
          schedule.endTimeIso = ghanaDateTimeToIso(nextDate, nextEnd);
          schedule.updatedAt = new Date().toISOString();

          const enrolledStudents = getActiveEnrolledStudentsForSubject(db, schedule.subjectKey);
          for (const st of enrolledStudents) {
            createNotification(db, {
              recipientUserId: st.id,
              recipientRole: 'student',
              type: 'lesson_rescheduled',
              title: `Class Rescheduled: ${schedule.subjectName}`,
              message: `"${schedule.title}" with ${schedule.teacherName} has been rescheduled to ${nextDate} (${nextStart}–${nextEnd} GMT).`,
              scheduleId: schedule.id,
              subjectKey: schedule.subjectKey,
              subjectName: schedule.subjectName,
            });
          }
        }
      }

      changeReq.status = decision;
      changeReq.adminResponseNote = adminResponseNote || undefined;
      changeReq.resolvedByAdminName = req.authUser!.name;
      changeReq.resolvedAt = new Date().toISOString();

      createNotification(db, {
        recipientUserId: changeReq.teacherId,
        recipientRole: 'instructor',
        type: 'change_resolved',
        title: `Schedule Change Request ${decision === 'approved' ? 'Approved' : 'Declined'}`,
        message: `Your change request for "${changeReq.scheduleTitle}" was ${decision} by Administration.${adminResponseNote ? ` Note: ${adminResponseNote}` : ''}`,
        scheduleId: changeReq.scheduleId,
        subjectName: changeReq.subjectName,
      });

      recordAdminAuditLog(db, {
        adminUserId: req.authUser!.userId,
        adminName: req.authUser!.name,
        action: `${decision === 'approved' ? 'Approved' : 'Declined'} schedule change request`,
        targetType: 'schedule',
        targetId: changeReq.scheduleId,
        targetLabel: `${changeReq.scheduleTitle} (${changeReq.teacherName})`,
        details: adminResponseNote || undefined,
      });

      saveDb(db);
      res.json({ changeRequest: changeReq, schedule: schedule || null });
    }
  );

  // ==========================================================================
  // 4. TEACHER DASHBOARD – MY ASSIGNED CLASSES & PERMITTED SCHEDULE MANAGEMENT
  // ==========================================================================

  app.get('/api/teacher/assigned-classes', requireVerifiedStaff, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.userId;
    const isAdmin = req.authUser!.role === 'admin';
    const teacher = db.users.find((u) => u.id === userId);
    const catalog = buildSchedulingCatalog(db);
    const nowMs = Date.now();

    // STRICT OWNERSHIP: Teachers ONLY see classes assigned specifically to them.
    const visibleSchedules = db.classSchedules
      .filter((s) => (isAdmin ? true : s.teacherId === userId))
      .filter((s) => s.status !== 'draft')
      .map((s): TeacherAssignedClassItem => {
        const enrolledStudents = getActiveEnrolledStudentsForSubject(db, s.subjectKey);
        const isUpcoming = s.status === 'published' && Date.parse(s.endTimeIso) >= nowMs;
        return {
          ...s,
          enrolledStudentCount: enrolledStudents.length,
          enrolledStudents,
          isUpcoming,
        };
      });

    const upcomingClasses = visibleSchedules
      .filter((c) => c.isUpcoming)
      .sort((a, b) => Date.parse(a.startTimeIso) - Date.parse(b.startTimeIso));

    const previousClasses = visibleSchedules
      .filter((c) => !c.isUpcoming)
      .sort((a, b) => Date.parse(b.startTimeIso) - Date.parse(a.startTimeIso));

    const changeRequests = db.scheduleChangeRequests
      .filter((r) => (isAdmin ? true : r.teacherId === userId))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const notifications = db.scheduleNotifications
      .filter((n) => n.recipientUserId === userId)
      .slice(0, 50);

    const payload: TeacherAssignedClassesResponse = {
      teacherId: userId,
      teacherName: teacher?.name || req.authUser!.name,
      authorizedSubjects: teacher ? getTeacherAuthorizedSubjects(teacher, db, catalog) : [],
      activeSubjectAssignments: db.teacherSubjectAssignments.filter(
        (a) => a.teacherId === userId && a.isActive
      ),
      upcomingClasses,
      previousClasses,
      changeRequests,
      notifications,
      unreadNotificationCount: notifications.filter((n) => !n.read).length,
    };

    res.json(payload);
  });

  // Single schedule detail for teacher — STRICT 403 if assigned to a different teacher
  app.get('/api/teacher/assigned-classes/:scheduleId', requireVerifiedStaff, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const scheduleId = cleanText(req.params.scheduleId, 120);
    const schedule = db.classSchedules.find((s) => s.id === scheduleId);
    if (!schedule) {
      res.status(404).json({ error: 'Scheduled class not found.' });
      return;
    }
    if (req.authUser!.role !== 'admin' && schedule.teacherId !== req.authUser!.userId) {
      res.status(403).json({
        error: 'Access denied. You are not assigned to teach this scheduled class.',
      });
      return;
    }

    const enrolledStudents = getActiveEnrolledStudentsForSubject(db, schedule.subjectKey);
    const isUpcoming = schedule.status === 'published' && Date.parse(schedule.endTimeIso) >= Date.now();
    res.json({
      schedule: {
        ...schedule,
        enrolledStudentCount: enrolledStudents.length,
        enrolledStudents,
        isUpcoming,
      },
    });
  });

  // Teacher updates permitted lesson info (notes, instructions, attachments) for OWN assigned class only
  app.patch('/api/teacher/assigned-classes/:scheduleId', requireVerifiedStaff, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const scheduleId = cleanText(req.params.scheduleId, 120);
    const schedule = db.classSchedules.find((s) => s.id === scheduleId);
    if (!schedule) {
      res.status(404).json({ error: 'Scheduled class not found.' });
      return;
    }
    if (req.authUser!.role !== 'admin' && schedule.teacherId !== req.authUser!.userId) {
      res.status(403).json({
        error: 'Access denied. You can only update lesson notes for classes assigned to you.',
      });
      return;
    }
    if (req.authUser!.role !== 'admin' && !schedule.allowTeacherNotes) {
      res.status(403).json({
        error: 'Administrator has locked lesson notes editing for this schedule.',
      });
      return;
    }

    if (typeof req.body?.teacherNotes === 'string') {
      schedule.teacherNotes = cleanText(req.body.teacherNotes, 3000);
    }
    if (typeof req.body?.instructions === 'string') {
      schedule.instructions = cleanText(req.body.instructions, 1600);
    }
    if (req.body?.newAttachment && typeof req.body.newAttachment === 'object') {
      const attTitle = cleanText(req.body.newAttachment.title, 180);
      const attUrl = cleanText(req.body.newAttachment.url, 500);
      const attNote = cleanText(req.body.newAttachment.note, 500);
      if (!attTitle) {
        res.status(400).json({ error: 'Attachment title is required.' });
        return;
      }
      if (attUrl && !isSafeMeetingUrl(attUrl)) {
        res.status(400).json({ error: 'Attachment link must start with https:// or http://.' });
        return;
      }
      const attachment: ClassScheduleAttachment = {
        id: `att-${crypto.randomBytes(5).toString('hex')}`,
        title: attTitle,
        url: attUrl || undefined,
        note: attNote || undefined,
        addedByUserId: req.authUser!.userId,
        addedByName: req.authUser!.name,
        addedAt: new Date().toISOString(),
      };
      schedule.attachments = [...(schedule.attachments || []), attachment];
    }
    if (typeof req.body?.removeAttachmentId === 'string') {
      const remId = cleanText(req.body.removeAttachmentId, 80);
      schedule.attachments = (schedule.attachments || []).filter((a) => a.id !== remId);
    }

    schedule.updatedAt = new Date().toISOString();
    saveDb(db);

    const enrolledStudents = getActiveEnrolledStudentsForSubject(db, schedule.subjectKey);
    res.json({
      schedule: {
        ...schedule,
        enrolledStudentCount: enrolledStudents.length,
        enrolledStudents,
        isUpcoming: schedule.status === 'published' && Date.parse(schedule.endTimeIso) >= Date.now(),
      },
    });
  });

  // Teacher requests a schedule change (Admin retains final control & receives notification)
  app.post(
    '/api/teacher/assigned-classes/:scheduleId/change-request',
    requireVerifiedStaff,
    (req: ClassSchedulingAuthRequest, res: Response) => {
      const db = getDb();
      const scheduleId = cleanText(req.params.scheduleId, 120);
      const schedule = db.classSchedules.find((s) => s.id === scheduleId);
      if (!schedule) {
        res.status(404).json({ error: 'Scheduled class not found.' });
        return;
      }
      if (req.authUser!.role !== 'admin' && schedule.teacherId !== req.authUser!.userId) {
        res.status(403).json({
          error: 'Access denied. You can only request schedule changes for your own assigned classes.',
        });
        return;
      }

      const reason = cleanText(req.body?.reason, 800);
      if (!reason) {
        res.status(400).json({ error: 'Please explain the reason for the schedule change request.' });
        return;
      }

      const requestedDate = cleanText(req.body?.requestedDate, 20) || undefined;
      const requestedStartTime = cleanText(req.body?.requestedStartTime, 10) || undefined;
      const requestedEndTime = cleanText(req.body?.requestedEndTime, 10) || undefined;

      if (requestedDate && !isValidIsoDate(requestedDate)) {
        res.status(400).json({ error: 'Requested date must be in YYYY-MM-DD format.' });
        return;
      }
      if (requestedStartTime && !isValidTime24(requestedStartTime)) {
        res.status(400).json({ error: 'Requested start time must be in HH:mm format.' });
        return;
      }
      if (requestedEndTime && !isValidTime24(requestedEndTime)) {
        res.status(400).json({ error: 'Requested end time must be in HH:mm format.' });
        return;
      }
      if (requestedStartTime && requestedEndTime && requestedEndTime <= requestedStartTime) {
        res.status(400).json({ error: 'Requested end time must be after requested start time.' });
        return;
      }

      const requestRecord: ScheduleChangeRequest = {
        id: `scr-${crypto.randomBytes(6).toString('hex')}`,
        scheduleId: schedule.id,
        scheduleTitle: schedule.title,
        subjectName: schedule.subjectName,
        className: schedule.className,
        teacherId: req.authUser!.userId,
        teacherName: req.authUser!.name,
        teacherEmail: req.authUser!.email,
        currentDate: schedule.scheduledDate,
        currentStartTime: schedule.startTime,
        currentEndTime: schedule.endTime,
        requestedDate,
        requestedStartTime,
        requestedEndTime,
        reason,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };

      db.scheduleChangeRequests.unshift(requestRecord);

      notifyAdmins(db, {
        scheduleNotifType: 'change_requested',
        adminNotifType: 'schedule_change_requested',
        title: `Schedule Change Requested by ${req.authUser!.name}`,
        message: `${req.authUser!.name} requested a schedule change for "${schedule.title}" (${schedule.subjectName}, ${schedule.scheduledDate} ${schedule.startTime}–${schedule.endTime}). Reason: ${reason}`,
        targetId: requestRecord.id,
        scheduleId: schedule.id,
        subjectKey: schedule.subjectKey,
        subjectName: schedule.subjectName,
      });

      saveDb(db);
      res.status(201).json({ changeRequest: requestRecord });
    }
  );

  // ==========================================================================
  // 5. STUDENT DASHBOARD – MY SUBJECTS & MY CLASS SCHEDULE (STRICT BACKEND ISOLATION)
  // ==========================================================================

  app.get('/api/student/my-academics', requireAuth, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.userId;
    const student = db.users.find((u) => u.id === userId);
    if (!student) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    const activation =
      student.role === 'student'
        ? computeStudentActivationState(db, student)
        : {
            stage: 'active' as StudentActivationStage,
            stepNumber: 5,
            label: 'Active – Full Access Granted',
            isApproved: true,
            isPaymentVerified: true,
            hasAllocatedSubjects: true,
            allocatedSubjectCount: 0,
            isAccountActive: true,
            packageStatus: 'active' as StudentPackageStatus,
          };
    const approved = activation.isApproved;
    const nowMs = Date.now();

    // STRICT 5-STAGE ISOLATION: Students ONLY access allocated subjects & schedules when account is ACTIVE
    const myActiveEnrollments = activation.isAccountActive
      ? db.studentSubjectEnrollments.filter((e) => e.studentId === student.id && e.status === 'active')
      : [];
    const enrolledSubjectKeys = new Set(myActiveEnrollments.map((e) => e.subjectKey));

    // STRICT ISOLATION: Only published/cancelled/completed schedules for enrolled subjects when account is active
    const mySchedules: StudentMyScheduleItem[] = activation.isAccountActive
      ? db.classSchedules
          .filter((s) => s.status !== 'draft' && enrolledSubjectKeys.has(s.subjectKey))
          .map((s) => ({
            ...s,
            isUpcoming: s.status === 'published' && Date.parse(s.endTimeIso) >= nowMs,
          }))
          .sort((a, b) => Date.parse(a.startTimeIso) - Date.parse(b.startTimeIso))
      : [];

    const upcomingSchedules = mySchedules.filter((s) => s.isUpcoming);
    const pastSchedules = mySchedules
      .filter((s) => !s.isUpcoming)
      .sort((a, b) => Date.parse(b.startTimeIso) - Date.parse(a.startTimeIso));

    const mySubjects: StudentMySubjectItem[] = myActiveEnrollments.map((enr) => {
      // Collect verified teachers assigned to this subject (via teacher assignments or published schedules)
      const teacherMap = new Map<string, { id: string; name: string; email: string }>();
      for (const a of db.teacherSubjectAssignments) {
        if (a.isActive && a.subjectKey === enr.subjectKey) {
          teacherMap.set(a.teacherId, { id: a.teacherId, name: a.teacherName, email: a.teacherEmail });
        }
      }
      for (const s of mySchedules) {
        if (s.subjectKey === enr.subjectKey && s.status === 'published') {
          teacherMap.set(s.teacherId, { id: s.teacherId, name: s.teacherName, email: s.teacherEmail });
        }
      }
      const upcomingCount = upcomingSchedules.filter((s) => s.subjectKey === enr.subjectKey).length;

      return {
        enrollmentId: enr.id,
        subjectKey: enr.subjectKey,
        subjectName: enr.subjectName,
        level: enr.level,
        category: enr.category,
        programme: enr.programme,
        businessOption: enr.businessOption,
        linkedCourseId: enr.linkedCourseId,
        assignedAt: enr.assignedAt,
        assignedTeachers: Array.from(teacherMap.values()),
        upcomingLessonsCount: upcomingCount,
      };
    });

    const notifications = db.scheduleNotifications
      .filter((n) => n.recipientUserId === student.id)
      .slice(0, 50);

    const payments = db.payments
      .filter((p) => p.userId === student.id)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    const effectiveAdmissionStatus: StudentAdmissionStatus = student.isSuspended
      ? 'suspended'
      : student.admissionStatus || (approved ? 'approved' : 'pending_review');

    const payload: StudentMyAcademicsResponse = {
      studentId: student.id,
      studentName: student.name,
      gradeLevel: student.gradeLevel || 'JHS 1',
      isApproved: approved,
      admissionStatus: effectiveAdmissionStatus,
      packageStatus: activation.packageStatus,
      activationStage: activation.stage,
      activationStepNumber: activation.stepNumber,
      activationStageLabel: activation.label,
      isAccountActive: activation.isAccountActive,
      isPaymentVerified: activation.isPaymentVerified,
      blockingReason: activation.blockingReason,
      selectedSubjects: Array.isArray(student.selectedSubjects) ? student.selectedSubjects : [],
      tuitionPackageId: student.tuitionPackageId,
      tuitionPackageName: student.tuitionPackageName,
      packageExpiresAt: student.packageExpiresAt,
      payments,
      mySubjects,
      mySchedules,
      upcomingSchedules,
      pastSchedules,
      notifications,
      unreadNotificationCount: notifications.filter((n) => !n.read).length,
    };

    res.json(payload);
  });

  // Strict backend guard for direct student subject URL/API access
  app.get('/api/student/my-subjects/:subjectKey', requireAuth, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const subjectKey = cleanText(req.params.subjectKey, 240);
    const userId = req.authUser!.userId;
    const user = db.users.find((u) => u.id === userId);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    if (user.role === 'student') {
      const activation = computeStudentActivationState(db, user);
      if (!activation.isAccountActive) {
        res.status(403).json({
          error:
            activation.blockingReason ||
            'Your student account is not yet active. Approval, verified payment, and subject allocation are required.',
          activationStage: activation.stage,
        });
        return;
      }
      const enrollment = db.studentSubjectEnrollments.find(
        (e) => e.studentId === user.id && e.subjectKey === subjectKey && e.status === 'active'
      );
      if (!enrollment) {
        res.status(403).json({
          error: 'Access denied. You are not enrolled in this subject.',
        });
        return;
      }
      const schedules = db.classSchedules
        .filter((s) => s.status !== 'draft' && s.subjectKey === subjectKey)
        .sort((a, b) => Date.parse(a.startTimeIso) - Date.parse(b.startTimeIso));
      res.json({ enrollment, schedules });
      return;
    }

    res.status(403).json({ error: 'Use the teacher or administrator endpoint for staff access.' });
  });

  // Strict backend guard for direct student schedule URL/API access
  app.get('/api/student/my-schedules/:scheduleId', requireAuth, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const scheduleId = cleanText(req.params.scheduleId, 120);
    const schedule = db.classSchedules.find((s) => s.id === scheduleId && s.status !== 'draft');
    if (!schedule) {
      res.status(404).json({ error: 'Class schedule not found.' });
      return;
    }

    if (req.authUser!.role === 'student') {
      const student = db.users.find((u) => u.id === req.authUser!.userId);
      if (!student) {
        res.status(403).json({ error: 'Access denied. Student account not found.' });
        return;
      }
      const activation = computeStudentActivationState(db, student);
      if (!activation.isAccountActive) {
        res.status(403).json({
          error:
            activation.blockingReason ||
            'Access denied. Your student account must be approved, payment-verified, and allocated subjects before joining scheduled classes.',
          activationStage: activation.stage,
        });
        return;
      }
      const isEnrolled = db.studentSubjectEnrollments.some(
        (e) => e.studentId === student.id && e.subjectKey === schedule.subjectKey && e.status === 'active'
      );
      if (!isEnrolled) {
        res.status(403).json({
          error: 'Access denied. You are not enrolled in the subject for this scheduled class.',
        });
        return;
      }
    }

    res.json({
      schedule: {
        ...schedule,
        isUpcoming: schedule.status === 'published' && Date.parse(schedule.endTimeIso) >= Date.now(),
      },
    });
  });

  // ==========================================================================
  // 6. SCHEDULE NOTIFICATIONS (MARK READ FOR CURRENT USER ONLY)
  // ==========================================================================

  app.post('/api/scheduling/notifications/:notificationId/read', requireAuth, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const notificationId = cleanText(req.params.notificationId, 120);
    const notif = db.scheduleNotifications.find((n) => n.id === notificationId);
    if (!notif) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    const isOwner =
      notif.recipientUserId === req.authUser!.userId ||
      (req.authUser!.role === 'admin' && notif.recipientRole === 'admin');
    if (!isOwner) {
      res.status(403).json({ error: 'You cannot modify another user’s notification.' });
      return;
    }

    notif.read = true;
    saveDb(db);
    res.json({ notification: notif });
  });

  app.post('/api/scheduling/notifications/read-all', requireAuth, (req: ClassSchedulingAuthRequest, res: Response) => {
    const db = getDb();
    const userId = req.authUser!.userId;
    const isAdmin = req.authUser!.role === 'admin';
    let updated = 0;

    for (const notif of db.scheduleNotifications) {
      if (
        !notif.read &&
        (notif.recipientUserId === userId || (isAdmin && notif.recipientRole === 'admin'))
      ) {
        notif.read = true;
        updated += 1;
      }
    }
    if (updated > 0) {
      saveDb(db);
    }
    res.json({ ok: true, updated });
  });
}

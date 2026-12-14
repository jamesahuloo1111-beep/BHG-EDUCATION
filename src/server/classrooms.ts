import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Type } from '@google/genai';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  getDb,
  getStorageDiagnostics,
  isRemoteStorageConfigured,
  resolveWritableDataDir,
  sanitizeText,
  saveDb,
  type SessionPayload,
} from './db.ts';
import { computeStudentActivationState } from './classScheduling.ts';
import { getGeminiClient, getGeminiTtsClient } from './gemini.ts';
import {
  closeLiveKitRoom,
  ensureLiveKitRoom,
  getLiveKitConfig,
  getLiveKitPublicStatus,
  listLiveKitParticipantsSafe,
  MAX_CLASSROOM_PARTICIPANTS,
  mintClassroomToken,
  muteAllStudentsInLiveKit,
  removeLiveKitParticipant,
  setLiveKitParticipantPermissions,
} from './livekit.ts';
import {
  broadcastClassroomEvent,
  closeSignalingRoom,
  disconnectClassroomPeer,
  getIceServers,
  getLiveSignalingParticipants,
} from './signaling.ts';
import {
  closeHttpSignalRoom,
  getHttpSignalPeers,
  joinHttpSignalRoom,
  leaveHttpSignalRoom,
  pollHttpSignals,
  publishHttpSignalEvent,
  removeHttpSignalPeer,
  sendHttpSignal,
} from './signalingStore.ts';
import { deletePersistedBlob, loadPersistedBlob, savePersistedBlob } from './storage.ts';
import { isSubjectAssignedToTeacher } from '../lib/curriculumCatalog.ts';
import { getCourseCategory } from '../lib/packages.ts';
import type {
  ClassroomAttendanceRecord,
  ClassroomChatMessage,
  ClassroomJoinMode,
  ClassroomMaterial,
  Course,
  IncomingCallSummary,
  LessonReminder,
  LevelTrack,
  MeetingDirectoryEntry,
  MeetingInviteResponse,
  MeetingParticipantSummary,
  MeetingSessionKind,
  PublicUser,
  ReminderLeadMinutes,
  RoutineDay,
  RoutineSlot,
  VirtualClassroom,
} from '../types/lms.ts';

export interface ClassroomAuthRequest extends Request {
  authUser?: SessionPayload;
}

export interface RegisterClassroomRoutesDeps {
  requireAuth: (req: ClassroomAuthRequest, res: Response, next: NextFunction) => void;
  requireVerifiedStaff: (req: ClassroomAuthRequest, res: Response, next: NextFunction) => void;
  requireAdmin: (req: ClassroomAuthRequest, res: Response, next: NextFunction) => void;
  getTeacherAccessRejectionReason: (db: ReturnType<typeof getDb>, session: SessionPayload) => string | null;
  enrichPublicUser: (user: ReturnType<typeof getDb>['users'][number], courses: Course[]) => PublicUser;
  parseGhanaDateTime: (dateStr: string, timeStr: string) => Date | null;
  formatGhanaDateTimeLabel: (isoString: string, durationMinutes?: number) => string;
  findCoursesForRoutineSlot: (courses: Course[], slot: RoutineSlot) => Course[];
  isServerlessEnvironment: boolean;
}

type AiClassroomUpdatedEntry = {
  routineSlotId?: string;
  routineDay?: RoutineDay;
  classroomId: string;
  classroomJoinPath: string;
  courseId: string;
  courseTitle: string;
  subject: string;
  level: LevelTrack;
  lessonId: string;
  lessonTitle: string;
  scheduledAt: string;
};

type AiClassroomExecutionResult =
  | {
      ok: true;
      status: 201;
      data: {
        summary: string;
        updatedLessons: AiClassroomUpdatedEntry[];
        updatedRoutineSlots: RoutineSlot[];
        classrooms: VirtualClassroom[];
        reminders: LessonReminder[];
        recipientsNotified: number;
      };
    }
  | { ok: false; status: number; error: string };

export function registerVirtualClassroomRoutes(
  app: Express,
  deps: RegisterClassroomRoutesDeps
): {
  processDueReminders: () => void;
  canUserAccessClassroom: (
    db: ReturnType<typeof getDb>,
    classroom: VirtualClassroom,
    session: SessionPayload
  ) => { allowed: boolean; isHost: boolean; reason?: string };
} {
  const {
    requireAuth,
    requireVerifiedStaff,
    requireAdmin,
    getTeacherAccessRejectionReason,
    enrichPublicUser,
    parseGhanaDateTime,
    formatGhanaDateTimeLabel,
    findCoursesForRoutineSlot,
    isServerlessEnvironment,
  } = deps;

  function matchTeachersForSubjectAndCourse(
    users: ReturnType<typeof getDb>['users'],
    subjectLabel: string,
    instructorNames: string[]
  ) {
    const subjLower = subjectLabel.toLowerCase();
    const subjWords = subjLower
      .split(/[^a-z]+/)
      .filter(
        (w) =>
          w.length >= 4 &&
          !['core', 'elective', 'studies', 'electives', 'track', 'subjects', 'programme'].includes(w)
      );
    const lowerInstructors = new Set(instructorNames.map((n) => n.toLowerCase()));

    return users.filter((u) => {
      if (u.role !== 'instructor') return false;
      if ((u.teacherStatus || 'Pending Verification') !== 'Verified' || u.isSuspended) return false;
      if (lowerInstructors.has(u.name.toLowerCase())) return true;
      if (Array.isArray(u.assignedSubjects) && u.assignedSubjects.length > 0) {
        const assignedMatch = u.assignedSubjects.some((asg) => {
          const asgLower = asg.subjectName.toLowerCase();
          return asgLower === subjLower || subjLower.includes(asgLower) || asgLower.includes(subjLower);
        });
        if (assignedMatch) return true;
      }
      const spec = (u.subjectSpecialization || '').toLowerCase();
      if (!spec) return false;
      if (spec === 'general studies') return true;
      if (subjLower.includes(spec) || spec.includes(subjLower)) return true;
      return subjWords.some((w) => spec.includes(w));
    });
  }

  function isUserClassroomHost(
    db: ReturnType<typeof getDb>,
    classroom: VirtualClassroom,
    session: SessionPayload
  ): boolean {
    if (session.role === 'admin') return true;
    if (session.role !== 'instructor') return false;
    if (getTeacherAccessRejectionReason(db, session)) return false;
    if (classroom.createdByUserId === session.userId) return true;
    if (classroom.assignedTeacherIds.includes(session.userId)) return true;
    const rawUser = db.users.find((u) => u.id === session.userId);
    if (!rawUser) return false;
    const enriched = enrichPublicUser(rawUser, db.courses);
    return isSubjectAssignedToTeacher(
      enriched,
      { courseId: classroom.courseId, subjectName: classroom.subjectName, level: classroom.level },
      db.courses
    );
  }

  function canUserAccessClassroom(
    db: ReturnType<typeof getDb>,
    classroom: VirtualClassroom,
    session: SessionPayload
  ): { allowed: boolean; isHost: boolean; reason?: string } {
    if (session.role === 'admin') {
      return { allowed: true, isHost: true };
    }

    if (session.role === 'instructor') {
      const rejection = getTeacherAccessRejectionReason(db, session);
      if (rejection) {
        return { allowed: false, isHost: false, reason: rejection };
      }
      if (isUserClassroomHost(db, classroom, session)) {
        return { allowed: true, isHost: true };
      }
      if (classroom.removedParticipantIds.includes(session.userId)) {
        return {
          allowed: false,
          isHost: false,
          reason: 'You were removed from this session by the host or administrator.',
        };
      }
      const isMeetingInvite =
        (Array.isArray(classroom.invitedUserIds) && classroom.invitedUserIds.includes(session.userId)) ||
        ((classroom.sessionKind === 'meeting' || classroom.sessionKind === 'group_call') &&
          classroom.recipientUserIds.includes(session.userId));
      if (isMeetingInvite) {
        return { allowed: true, isHost: false };
      }
      return {
        allowed: false,
        isHost: false,
        reason: 'Teachers can only access virtual classrooms for subjects assigned to their profile or meetings they were invited to.',
      };
    }

    if (classroom.removedParticipantIds.includes(session.userId)) {
      return {
        allowed: false,
        isHost: false,
        reason: 'You were removed from this classroom by the teacher or administrator.',
      };
    }

    const user = db.users.find((u) => u.id === session.userId);
    if (!user) {
      return { allowed: false, isHost: false, reason: 'Student account not found.' };
    }

    if (user.role === 'student') {
      const activation = computeStudentActivationState(db, user);
      if (!activation.isAccountActive) {
        return {
          allowed: false,
          isHost: false,
          reason:
            activation.blockingReason ||
            'Your student account must be approved, payment-verified, and allocated subjects before joining live classrooms.',
        };
      }
    }

    if (
      classroom.admittedStudentIds.includes(user.id) ||
      (Array.isArray(classroom.invitedUserIds) && classroom.invitedUserIds.includes(user.id))
    ) {
      return { allowed: true, isHost: false };
    }

    const grantedSet = new Set(Array.isArray(user.grantedCourseIds) ? user.grantedCourseIds : []);
    const enrolledSet = new Set(db.enrollments.filter((e) => e.userId === user.id).map((e) => e.courseId));

    if (classroom.recipientUserIds.includes(user.id)) {
      return { allowed: true, isHost: false };
    }
    if (classroom.courseId && (grantedSet.has(classroom.courseId) || enrolledSet.has(classroom.courseId))) {
      return { allowed: true, isHost: false };
    }

    return {
      allowed: false,
      isHost: false,
      reason: 'You must have active enrollment, verified subject access, or a meeting invitation to join this session.',
    };
  }

  function resolveClassroomMaterialsDir(): string {
    const dir = path.join(resolveWritableDataDir(), 'classroom-materials');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  function computeNextWeekdayGhanaDate(
    dayName: RoutineDay,
    timeStr: string
  ): { date: string; time: string; startIso: string } {
    const dayIndexMap: Record<RoutineDay, number> = {
      Monday: 1,
      Tuesday: 2,
      Wednesday: 3,
      Thursday: 4,
      Friday: 5,
      Saturday: 6,
    };
    const now = new Date();
    const targetDow = dayIndexMap[dayName] ?? 1;
    const currentDow = now.getUTCDay();
    const deltaDays = (targetDow - currentDow + 7) % 7;
    const match = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    let hours = 16;
    let minutes = 0;
    if (match) {
      hours = Number(match[1]);
      minutes = Number(match[2]);
      const meridiem = match[3]?.toUpperCase();
      if (meridiem === 'PM' && hours < 12) hours += 12;
      if (meridiem === 'AM' && hours === 12) hours = 0;
    }
    const target = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + deltaDays, hours, minutes, 0)
    );
    if (target.getTime() < now.getTime() - 10 * 60 * 1000) {
      target.setUTCDate(target.getUTCDate() + 7);
    }
    const yyyy = target.getUTCFullYear();
    const mm = String(target.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(target.getUTCDate()).padStart(2, '0');
    const hh = String(target.getUTCHours()).padStart(2, '0');
    const min = String(target.getUTCMinutes()).padStart(2, '0');
    return {
      date: `${yyyy}-${mm}-${dd}`,
      time: `${hh}:${min}`,
      startIso: target.toISOString(),
    };
  }

  function createVirtualClassroomRecord(
    db: ReturnType<typeof getDb>,
    params: {
      course: Course;
      subjectName?: string;
      className?: string;
      category?: string;
      programme?: string;
      businessOption?: string;
      topic: string;
      description?: string;
      date: string;
      time: string;
      startTimeIso: string;
      durationMinutes: number;
      reminderLeadMinutes: ReminderLeadMinutes;
      createdByUserId: string;
      createdByName: string;
      assignedTeacherIds?: string[];
      allowAudioOnly?: boolean;
      routineSlotId?: string;
      routineDay?: RoutineDay;
      customStudentMsg?: string;
      customTeacherMsg?: string;
    }
  ): { classroom: VirtualClassroom; reminder: LessonReminder; matchedStudentsCount: number } {
    const startMs = Date.parse(params.startTimeIso);
    const remindAtMs = startMs - params.reminderLeadMinutes * 60_000;
    const nowIso = new Date().toISOString();
    const isDueNow = params.reminderLeadMinutes === 0 || remindAtMs <= Date.now();
    const reminderStatus = isDueNow ? 'delivered' : 'scheduled';
    const effectiveSubject = params.subjectName || params.course.subjectName || params.course.subject;
    const effectiveClass = params.className || params.course.class || params.course.level;
    const scheduledTime = formatGhanaDateTimeLabel(params.startTimeIso, params.durationMinutes);

    const matchedStudents = db.users.filter((u) => {
      if (u.role !== 'student') return false;
      const hasGrant = Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(params.course.id);
      const hasEnroll = db.enrollments.some((e) => e.userId === u.id && e.courseId === params.course.id);
      return hasGrant || hasEnroll;
    });

    const matchedTeachers = matchTeachersForSubjectAndCourse(db.users, effectiveSubject, [
      params.course.instructorName,
      params.createdByName,
    ]);

    const teacherIdSet = new Set<string>(params.assignedTeacherIds || []);
    for (const t of matchedTeachers) teacherIdSet.add(t.id);
    if (params.createdByUserId && params.createdByUserId !== 'admin') {
      const creator = db.users.find((u) => u.id === params.createdByUserId);
      if (creator?.role === 'instructor') teacherIdSet.add(creator.id);
    }

    const recipientSet = new Set<string>();
    const emailSet = new Set<string>();
    for (const st of matchedStudents) {
      recipientSet.add(st.id);
      emailSet.add(st.email);
    }
    for (const tid of teacherIdSet) {
      recipientSet.add(tid);
      const t = db.users.find((u) => u.id === tid);
      if (t?.email) emailSet.add(t.email);
    }

    const teacherNameSet = new Set<string>([params.createdByName]);
    for (const tid of teacherIdSet) {
      const t = db.users.find((u) => u.id === tid);
      if (t?.name) teacherNameSet.add(t.name);
    }
    if (params.course.instructorName) teacherNameSet.add(params.course.instructorName);

    const classroomId = `cls-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const roomName = `bhg-${classroomId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const joinPath = `/classroom?room=${encodeURIComponent(classroomId)}`;
    const reminderId = `rem-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const firstLesson = params.course.modules[0]?.lessons[0];

    const classLabel = effectiveClass ? ` (${effectiveClass})` : '';
    const studentMsg =
      params.customStudentMsg ||
      `Class Reminder (${scheduledTime}): Join your B.H.G Virtual Classroom for ${effectiveSubject}${classLabel} — "${params.topic}". Open your portal or click Join Virtual Classroom.`;
    const teacherMsg =
      params.customTeacherMsg ||
      `Teaching Reminder (${scheduledTime}): Host ${effectiveSubject}${classLabel} — "${params.topic}" in B.H.G Virtual Classroom.`;

    const classroom: VirtualClassroom = {
      id: classroomId,
      roomName,
      joinPath,
      courseId: params.course.id,
      courseTitle: params.course.title,
      subjectName: effectiveSubject,
      level: params.course.level,
      className: effectiveClass,
      category: params.category || params.course.category,
      programme: params.programme || params.course.programme,
      businessOption: params.businessOption,
      topic: params.topic,
      description: params.description,
      date: params.date,
      time: params.time,
      startTimeIso: params.startTimeIso,
      durationMinutes: params.durationMinutes,
      maxParticipants: MAX_CLASSROOM_PARTICIPANTS,
      status: 'scheduled',
      allowAudioOnly: params.allowAudioOnly !== false,
      reminderLeadMinutes: params.reminderLeadMinutes,
      remindAtIso: new Date(remindAtMs).toISOString(),
      reminderStatus,
      deliveredAt: isDueNow ? nowIso : undefined,
      reminderId,
      assignedTeacherIds: Array.from(teacherIdSet),
      teacherNames: Array.from(teacherNameSet),
      studentCount: matchedStudents.length,
      teacherCount: Math.max(1, teacherIdSet.size),
      recipientUserIds: Array.from(recipientSet),
      admittedStudentIds: [],
      mutedParticipantIds: [],
      cameraBlockedParticipantIds: [],
      raisedHandParticipantIds: [],
      removedParticipantIds: [],
      createdByUserId: params.createdByUserId,
      createdByName: params.createdByName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (firstLesson) {
      firstLesson.classroomId = classroomId;
      firstLesson.classroomJoinPath = joinPath;
      firstLesson.classroomScheduledAt = scheduledTime;
    }

    const reminder: LessonReminder = {
      id: reminderId,
      classroomId,
      classroomJoinPath: joinPath,
      routineSlotId: params.routineSlotId,
      routineDay: params.routineDay,
      courseId: params.course.id,
      matchedCourseIds: [params.course.id],
      courseTitle: params.course.title,
      subject: effectiveSubject,
      level: params.course.level,
      className: effectiveClass,
      category: classroom.category,
      programme: classroom.programme,
      businessOption: classroom.businessOption,
      lessonId: firstLesson?.id || classroomId,
      lessonTitle: params.topic,
      scheduledTime,
      date: params.date,
      time: params.time,
      startTimeIso: params.startTimeIso,
      durationMinutes: params.durationMinutes,
      reminderLeadMinutes: params.reminderLeadMinutes,
      remindAtIso: classroom.remindAtIso,
      reminderStatus,
      deliveredAt: isDueNow ? nowIso : undefined,
      recipientUserIds: Array.from(recipientSet),
      recipientEmails: Array.from(emailSet),
      teacherNames: classroom.teacherNames,
      studentCount: matchedStudents.length,
      teacherCount: classroom.teacherCount,
      studentReminderMessage: studentMsg,
      teacherReminderMessage: teacherMsg,
      readByUserIds: [],
      createdBy: params.createdByName,
      createdAt: nowIso,
    };

    db.virtualClassrooms.push(classroom);
    db.virtualClassrooms.sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime());
    db.reminders.unshift(reminder);

    return { classroom, reminder, matchedStudentsCount: matchedStudents.length };
  }

  async function executeAiClassroomCommand(
    command: string,
    filterCourseId: string,
    adminUserId: string,
    adminName: string
  ): Promise<AiClassroomExecutionResult> {
    if (command.length < 3) {
      return {
        ok: false,
        status: 400,
        error: 'Please enter or speak a clear instruction for the AI assistant (at least 3 characters).',
      };
    }

    const db = getDb();
    const scopedCourses = filterCourseId ? db.courses.filter((c) => c.id === filterCourseId) : db.courses;

    if (scopedCourses.length === 0) {
      return { ok: false, status: 404, error: 'Selected course was not found.' };
    }

    const courseCatalog = scopedCourses.map((c) => ({
      courseId: c.id,
      title: c.title,
      subject: c.subject,
      level: c.level,
      category: c.category || getCourseCategory(c),
      shsProgramme: c.shsProgramme || null,
      instructorName: c.instructorName,
      lessons: c.modules.flatMap((m) =>
        m.lessons.map((l) => ({ lessonId: l.id, title: l.title, type: l.type }))
      ),
    }));

    const routineCatalog = db.routineSlots.map((slot) => ({
      routineSlotId: slot.id,
      day: slot.day,
      timeSlot: slot.timeSlot,
      track: slot.track,
      subject: slot.subject,
      title: slot.title,
      instructorName: slot.instructorName,
    }));

    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: JSON.stringify({
          instruction: command,
          weeklyRoutineTimetable: routineCatalog,
          availableCourses: courseCatalog,
        }),
        config: {
          systemInstruction: [
            'You are the B.H.G Education Consult AI Academic Operations Assistant in Ghana (Accra).',
            'Your task is to interpret the Administrator command and schedule B.H.G Virtual Classroom sessions along with teacher and student reminders.',
            'RULE 1 (Timetable Matching): If the admin references a day of the week (e.g., Monday, Saturday, all week, tomorrow) or weekly routine/timetable, match exact `routineSlotId` entries from `weeklyRoutineTimetable`.',
            'RULE 2 (Course/Lesson Matching): If the admin mentions a specific subject, level (Upper Primary, JHS / BECE, SHS / WASSCE), or course, pick matching `courseId` and `lessonId` from `availableCourses`.',
            'RULE 3 (Reminder Copy): Write clear, respectful reminder copy separately for Students and Teachers mentioning the day/time, subject, and B.H.G Virtual Classroom participation (video or audio-only mode). Never mention external third-party meeting tools.',
          ].join(' '),
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              scheduledTime: { type: Type.STRING },
              studentReminderMessage: { type: Type.STRING },
              teacherReminderMessage: { type: Type.STRING },
              routineSlotIds: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              targets: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    courseId: { type: Type.STRING },
                    lessonId: { type: Type.STRING },
                  },
                  required: ['courseId', 'lessonId'],
                },
              },
            },
            required: ['summary', 'scheduledTime', 'studentReminderMessage', 'teacherReminderMessage'],
          },
        },
      });

      const parsed = JSON.parse(response.text || '{}') as {
        summary?: string;
        scheduledTime?: string;
        studentReminderMessage?: string;
        teacherReminderMessage?: string;
        routineSlotIds?: string[];
        targets?: { courseId: string; lessonId: string }[];
      };

      const matchedRoutineSlots = (Array.isArray(parsed.routineSlotIds) ? parsed.routineSlotIds : [])
        .map((id) => db.routineSlots.find((s) => s.id === id))
        .filter((s): s is RoutineSlot => Boolean(s));

      const updatedLessons: AiClassroomUpdatedEntry[] = [];
      const updatedRoutineSlots: RoutineSlot[] = [];
      const createdClassrooms: VirtualClassroom[] = [];
      const createdReminders: LessonReminder[] = [];
      const allNotifiedUserIds = new Set<string>();

      for (const slot of matchedRoutineSlots) {
        const matchedCourses = findCoursesForRoutineSlot(db.courses, slot);
        const primaryCourse = matchedCourses[0] || scopedCourses[0];
        if (!primaryCourse) continue;

        const scheduleInfo = computeNextWeekdayGhanaDate(slot.day, slot.timeSlot);
        const { classroom, reminder } = createVirtualClassroomRecord(db, {
          course: primaryCourse,
          subjectName: slot.subject,
          topic: slot.title,
          date: scheduleInfo.date,
          time: scheduleInfo.time,
          startTimeIso: scheduleInfo.startIso,
          durationMinutes: 60,
          reminderLeadMinutes: 0,
          createdByUserId: adminUserId,
          createdByName: adminName,
          routineSlotId: slot.id,
          routineDay: slot.day,
          customStudentMsg: parsed.studentReminderMessage,
          customTeacherMsg: parsed.teacherReminderMessage,
        });

        const scheduledTime = `${slot.day}, ${slot.timeSlot}`;
        slot.classroomId = classroom.id;
        slot.classroomJoinPath = classroom.joinPath;
        slot.classroomScheduledAt = scheduledTime;
        updatedRoutineSlots.push(slot);
        createdClassrooms.push(classroom);
        createdReminders.push(reminder);
        for (const uid of classroom.recipientUserIds) allNotifiedUserIds.add(uid);

        updatedLessons.push({
          routineSlotId: slot.id,
          routineDay: slot.day,
          classroomId: classroom.id,
          classroomJoinPath: classroom.joinPath,
          courseId: primaryCourse.id,
          courseTitle: primaryCourse.title,
          subject: slot.subject,
          level: slot.track,
          lessonId: reminder.lessonId,
          lessonTitle: slot.title,
          scheduledAt: scheduledTime,
        });
      }

      if (updatedLessons.length === 0) {
        const targets =
          Array.isArray(parsed.targets) && parsed.targets.length > 0
            ? parsed.targets
            : scopedCourses.slice(0, 1).map((c) => ({
                courseId: c.id,
                lessonId: c.modules[0]?.lessons[0]?.id || '',
              }));

        const defaultStart = new Date(Date.now() + 30 * 60 * 1000);
        const yyyy = defaultStart.getUTCFullYear();
        const mm = String(defaultStart.getUTCMonth() + 1).padStart(2, '0');
        const dd = String(defaultStart.getUTCDate()).padStart(2, '0');
        const hh = String(defaultStart.getUTCHours()).padStart(2, '0');
        const min = String(defaultStart.getUTCMinutes()).padStart(2, '0');

        for (const t of targets) {
          const course = db.courses.find((c) => c.id === t.courseId);
          if (!course) continue;
          const allCourseLessons = course.modules.flatMap((m) => m.lessons);
          const lesson = allCourseLessons.find((l) => l.id === t.lessonId) || allCourseLessons[0];
          const topic = lesson ? lesson.title : `${course.subject} Live Lesson`;

          const { classroom, reminder } = createVirtualClassroomRecord(db, {
            course,
            subjectName: course.subject,
            topic,
            date: `${yyyy}-${mm}-${dd}`,
            time: `${hh}:${min}`,
            startTimeIso: defaultStart.toISOString(),
            durationMinutes: 60,
            reminderLeadMinutes: 0,
            createdByUserId: adminUserId,
            createdByName: adminName,
            customStudentMsg: parsed.studentReminderMessage,
            customTeacherMsg: parsed.teacherReminderMessage,
          });

          createdClassrooms.push(classroom);
          createdReminders.push(reminder);
          for (const uid of classroom.recipientUserIds) allNotifiedUserIds.add(uid);

          updatedLessons.push({
            classroomId: classroom.id,
            classroomJoinPath: classroom.joinPath,
            courseId: course.id,
            courseTitle: course.title,
            subject: course.subject,
            level: course.level,
            lessonId: lesson?.id || classroom.id,
            lessonTitle: topic,
            scheduledAt: parsed.scheduledTime || reminder.scheduledTime,
          });
        }
      }

      if (updatedLessons.length === 0) {
        return {
          ok: false,
          status: 400,
          error:
            'Could not match any timetable slot or course for your instruction. Please specify a day, subject, or level.',
        };
      }

      saveDb(db);
      return {
        ok: true,
        status: 201,
        data: {
          summary:
            parsed.summary ||
            `Scheduled ${createdClassrooms.length} B.H.G Virtual Classroom session(s) and dispatched reminders to teachers and enrolled students.`,
          updatedLessons,
          updatedRoutineSlots,
          classrooms: createdClassrooms,
          reminders: createdReminders,
          recipientsNotified: allNotifiedUserIds.size,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI classroom command failed.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
      return { ok: false, status, error: message };
    }
  }

  app.post('/api/admin/ai-classroom-command', requireAdmin, async (req: ClassroomAuthRequest, res) => {
    const command = sanitizeText(req.body?.command, 800);
    const filterCourseId = sanitizeText(req.body?.courseId, 80);
    const result = await executeAiClassroomCommand(
      command,
      filterCourseId,
      req.authUser!.userId,
      req.authUser!.name
    );
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(result.status).json(result.data);
  });

  app.post('/api/admin/ai-classroom-voice', requireAdmin, async (req: ClassroomAuthRequest, res) => {
    const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
    const mimeType = sanitizeText(req.body?.mimeType, 80) || 'audio/webm';
    const filterCourseId = sanitizeText(req.body?.courseId, 80);
    const autoExecute = req.body?.autoExecute !== false;

    if (!audioBase64 || audioBase64.length < 40) {
      res.status(400).json({ error: 'Audio recording is empty. Please hold and speak clearly.' });
      return;
    }

    try {
      const ai = getGeminiClient();
      const transcribeResp = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: mimeType.split(';')[0],
                  data: audioBase64,
                },
              },
              {
                text: 'Transcribe this spoken administrator instruction for scheduling B.H.G Virtual Classroom lessons and sending teacher and student reminders in Ghana (e.g. JHS, BECE, SHS, WASSCE, Upper Primary, Mathematics, English, Science). Return only the clean spoken instruction text without quotes.',
              },
            ],
          },
        ],
      });

      const transcript = sanitizeText(transcribeResp.text || '', 800);
      if (transcript.length < 3) {
        res.status(400).json({ error: 'Could not hear a clear instruction. Please try speaking again.' });
        return;
      }

      if (!autoExecute) {
        res.json({ transcript, executed: false });
        return;
      }

      const execResult = await executeAiClassroomCommand(
        transcript,
        filterCourseId,
        req.authUser!.userId,
        req.authUser!.name
      );
      if ('error' in execResult) {
        res.status(execResult.status).json({ error: execResult.error, transcript });
        return;
      }

      res.status(201).json({
        transcript,
        executed: true,
        ...execResult.data,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Voice transcription failed.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/admin/ai-classroom-speak', requireAdmin, async (req, res) => {
    const text = sanitizeText(req.body?.text, 500);
    if (text.length < 2) {
      res.status(400).json({ error: 'Text to speak is required.' });
      return;
    }

    try {
      const ttsAi = getGeminiTtsClient();
      const ttsResponse = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text,
                speechMetadata: {
                  style: 'Clear, calm, professional academic administrator assistant',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const audioBase64 = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        res.status(502).json({ error: 'Voice synthesis returned empty audio.' });
        return;
      }

      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate spoken summary.';
      const status = message.includes('GEMINI_API_KEY') ? 503 : 502;
      res.status(status).json({ error: message });
    }
  });

  function processDueReminders(): void {
    const db = getDb();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let changed = false;

    for (const rem of db.reminders) {
      if (rem.reminderStatus === 'scheduled' && rem.remindAtIso) {
        const remindAtMs = Date.parse(rem.remindAtIso);
        if (Number.isFinite(remindAtMs) && nowMs >= remindAtMs) {
          rem.reminderStatus = 'delivered';
          rem.deliveredAt = nowIso;
          changed = true;
          if (rem.classroomId) {
            const cls = db.virtualClassrooms.find((c) => c.id === rem.classroomId);
            if (cls) {
              cls.reminderStatus = 'delivered';
              cls.deliveredAt = nowIso;
            }
          }
        }
      }
    }

    if (changed) {
      saveDb(db);
    }
  }

  if (!isServerlessEnvironment) {
    const reminderTimer = setInterval(() => {
      try {
        processDueReminders();
      } catch {
        // keep background scheduler resilient
      }
    }, 15_000);
    reminderTimer.unref();
  }

  // --- B.H.G Virtual Classroom Core CRUD, LiveKit Tokens, Moderation, Attendance, Materials & Chat ---
  app.get('/api/classrooms/config-status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      status: {
        ...getLiveKitPublicStatus(),
        signalingTransport: isServerlessEnvironment ? 'http_relay' : 'websocket',
      },
    });
  });

  app.get('/api/classrooms', requireAuth, (req: ClassroomAuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    processDueReminders();
    const db = getDb();
    const session = req.authUser!;
    const sorted = [...db.virtualClassrooms].sort((a, b) => {
      if (a.status === 'live' && b.status !== 'live') return -1;
      if (b.status === 'live' && a.status !== 'live') return 1;
      return new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime();
    });

    if (session.role === 'admin') {
      res.json({ classrooms: sorted });
      return;
    }

    const filtered = sorted.filter((cls) => canUserAccessClassroom(db, cls, session).allowed);
    res.json({ classrooms: filtered });
  });

  app.get('/api/classrooms/:classroomId', requireAuth, (req: ClassroomAuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    processDueReminders();
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, req.authUser!);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied to this virtual classroom.' });
      return;
    }
    res.json({ classroom, isHost: access.isHost });
  });

  app.post('/api/classrooms', requireVerifiedStaff, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const courseId = sanitizeText(req.body?.courseId, 80);
    const subjectNameInput = sanitizeText(req.body?.subjectName, 120);
    const classNameInput = sanitizeText(req.body?.className, 80);
    const categoryInput = sanitizeText(req.body?.category, 80);
    const programmeInput = sanitizeText(req.body?.programme, 80);
    const businessOptionInput = sanitizeText(req.body?.businessOption, 80);
    const topic = sanitizeText(req.body?.topic, 200);
    const description = sanitizeText(req.body?.description, 600);
    const date = sanitizeText(req.body?.date, 20);
    const time = sanitizeText(req.body?.time, 20);
    const durationMinutes = Math.max(15, Math.min(240, Number(req.body?.durationMinutes) || 60));
    const leadRaw = Number(req.body?.reminderLeadMinutes);
    const reminderLeadMinutes: ReminderLeadMinutes =
      leadRaw === 0 || leadRaw === 15 || leadRaw === 30 || leadRaw === 60 ? leadRaw : 15;
    const assignedTeacherIdsInput: string[] = Array.isArray(req.body?.assignedTeacherIds)
      ? req.body.assignedTeacherIds.map((x: unknown) => sanitizeText(x, 80)).filter(Boolean)
      : [];

    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: 'Selected course/subject was not found.' });
      return;
    }
    if (topic.length < 3) {
      res.status(400).json({ error: 'Please enter a lesson topic (at least 3 characters).' });
      return;
    }

    const startDate = parseGhanaDateTime(date, time);
    if (!startDate) {
      res.status(400).json({ error: 'Please provide a valid Ghana date (YYYY-MM-DD) and time (HH:MM).' });
      return;
    }

    if (session.role === 'instructor') {
      const teacherRaw = db.users.find((u) => u.id === session.userId);
      const teacherUser = teacherRaw ? enrichPublicUser(teacherRaw, db.courses) : null;
      const effectiveSubject = subjectNameInput || course.subjectName || course.subject;
      const canTeach =
        Boolean(teacherUser) &&
        isSubjectAssignedToTeacher(
          teacherUser,
          { courseId: course.id, subjectName: effectiveSubject, level: course.level },
          db.courses
        );
      if (!canTeach) {
        res.status(403).json({
          error: 'You can only create virtual classrooms for subjects assigned to your teacher profile.',
        });
        return;
      }
    }

    const { classroom, reminder } = createVirtualClassroomRecord(db, {
      course,
      subjectName: subjectNameInput || course.subjectName || course.subject,
      className: classNameInput || course.class || course.level,
      category: categoryInput || course.category,
      programme: programmeInput || course.programme,
      businessOption: businessOptionInput,
      topic,
      description: description || undefined,
      date,
      time,
      startTimeIso: startDate.toISOString(),
      durationMinutes,
      reminderLeadMinutes,
      createdByUserId: session.userId,
      createdByName: session.name,
      assignedTeacherIds: assignedTeacherIdsInput,
      allowAudioOnly: req.body?.allowAudioOnly !== false,
    });

    await ensureLiveKitRoom(classroom.roomName, classroom.maxParticipants);
    saveDb(db);
    const storage = getStorageDiagnostics();
    res.status(201).json({ classroom, reminder, storageDurable: storage.durable });
  });

  app.patch('/api/classrooms/:classroomId', requireVerifiedStaff, (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    if (!isUserClassroomHost(db, classroom, session)) {
      res.status(403).json({ error: 'You can only edit virtual classrooms for your assigned teaching subjects.' });
      return;
    }

    const courseId = sanitizeText(req.body?.courseId, 80) || classroom.courseId;
    const course = db.courses.find((c) => c.id === courseId);
    if (!course) {
      res.status(404).json({ error: 'Selected course was not found.' });
      return;
    }
    const topic = sanitizeText(req.body?.topic, 200) || classroom.topic;
    const date = sanitizeText(req.body?.date, 20) || classroom.date;
    const time = sanitizeText(req.body?.time, 20) || classroom.time;
    const startDate = parseGhanaDateTime(date, time);
    if (!startDate) {
      res.status(400).json({ error: 'Please provide a valid Ghana date (YYYY-MM-DD) and time (HH:MM).' });
      return;
    }

    const durationMinutes = Math.max(
      15,
      Math.min(240, Number(req.body?.durationMinutes) || classroom.durationMinutes)
    );
    const leadRaw = Number(req.body?.reminderLeadMinutes);
    const reminderLeadMinutes: ReminderLeadMinutes =
      leadRaw === 0 || leadRaw === 15 || leadRaw === 30 || leadRaw === 60
        ? leadRaw
        : classroom.reminderLeadMinutes;

    const effectiveSubject = sanitizeText(req.body?.subjectName, 120) || course.subjectName || course.subject;
    const effectiveClass = sanitizeText(req.body?.className, 80) || course.class || course.level;
    const startIso = startDate.toISOString();
    const remindAtMs = startDate.getTime() - reminderLeadMinutes * 60_000;
    const nowIso = new Date().toISOString();
    const isDueNow = reminderLeadMinutes === 0 || remindAtMs <= Date.now();

    classroom.courseId = course.id;
    classroom.courseTitle = course.title;
    classroom.subjectName = effectiveSubject;
    classroom.level = course.level;
    classroom.className = effectiveClass;
    classroom.category = sanitizeText(req.body?.category, 80) || course.category;
    classroom.programme = sanitizeText(req.body?.programme, 80) || course.programme;
    classroom.businessOption = sanitizeText(req.body?.businessOption, 80) || classroom.businessOption;
    classroom.topic = topic;
    if (typeof req.body?.description === 'string') {
      classroom.description = sanitizeText(req.body.description, 600);
    }
    classroom.date = date;
    classroom.time = time;
    classroom.startTimeIso = startIso;
    classroom.durationMinutes = durationMinutes;
    if (typeof req.body?.allowAudioOnly === 'boolean') {
      classroom.allowAudioOnly = req.body.allowAudioOnly;
    }
    classroom.reminderLeadMinutes = reminderLeadMinutes;
    classroom.remindAtIso = new Date(remindAtMs).toISOString();
    classroom.reminderStatus = isDueNow ? 'delivered' : 'scheduled';
    classroom.deliveredAt = isDueNow ? nowIso : undefined;
    if (session.role === 'admin' && Array.isArray(req.body?.assignedTeacherIds)) {
      const nextIds = req.body.assignedTeacherIds.map((x: unknown) => sanitizeText(x, 80)).filter(Boolean);
      classroom.assignedTeacherIds = nextIds;
      classroom.teacherNames = nextIds
        .map((id: string) => db.users.find((u) => u.id === id)?.name)
        .filter((n: string | undefined): n is string => Boolean(n));
    }
    classroom.updatedAt = nowIso;

    const scheduledTime = formatGhanaDateTimeLabel(startIso, durationMinutes);
    const reminder = db.reminders.find((r) => r.id === classroom.reminderId || r.classroomId === classroom.id);
    if (reminder) {
      const classLabel = effectiveClass ? ` (${effectiveClass})` : '';
      reminder.courseId = course.id;
      reminder.courseTitle = course.title;
      reminder.subject = effectiveSubject;
      reminder.level = course.level;
      reminder.className = effectiveClass;
      reminder.lessonTitle = topic;
      reminder.scheduledTime = scheduledTime;
      reminder.date = date;
      reminder.time = time;
      reminder.startTimeIso = startIso;
      reminder.durationMinutes = durationMinutes;
      reminder.reminderLeadMinutes = reminderLeadMinutes;
      reminder.remindAtIso = classroom.remindAtIso;
      reminder.reminderStatus = classroom.reminderStatus;
      reminder.deliveredAt = classroom.deliveredAt;
      reminder.studentReminderMessage = `Updated Schedule (${scheduledTime}): Join your B.H.G Virtual Classroom for ${effectiveSubject}${classLabel} — "${topic}".`;
      reminder.teacherReminderMessage = `Updated Schedule (${scheduledTime}): Host ${effectiveSubject}${classLabel} — "${topic}" in B.H.G Virtual Classroom.`;
    }

    db.virtualClassrooms.sort((a, b) => new Date(a.startTimeIso).getTime() - new Date(b.startTimeIso).getTime());
    saveDb(db);
    res.json({ classroom, reminder });
  });

  app.delete('/api/classrooms/:classroomId', requireVerifiedStaff, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const index = db.virtualClassrooms.findIndex((c) => c.id === req.params.classroomId);
    if (index === -1) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const classroom = db.virtualClassrooms[index];
    if (!isUserClassroomHost(db, classroom, req.authUser!)) {
      res.status(403).json({ error: 'You can only delete virtual classrooms for your assigned teaching subjects.' });
      return;
    }

    await closeLiveKitRoom(classroom.roomName);

    db.virtualClassrooms.splice(index, 1);
    db.reminders = db.reminders.filter((r) => r.classroomId !== classroom.id && r.id !== classroom.reminderId);
    db.classroomMessages = db.classroomMessages.filter((m) => m.classroomId !== classroom.id);
    db.classroomAttendance = db.classroomAttendance.filter((a) => a.classroomId !== classroom.id);

    const materialsDir = resolveClassroomMaterialsDir();
    const removedMaterials = db.classroomMaterials.filter((m) => m.classroomId === classroom.id);
    for (const mat of removedMaterials) {
      if (mat.storageFileName) {
        const filePath = path.resolve(materialsDir, mat.storageFileName);
        if (filePath.startsWith(materialsDir + path.sep) && fs.existsSync(filePath)) {
          try {
            fs.unlinkSync(filePath);
          } catch {
            // ignore cleanup error
          }
        }
        await deletePersistedBlob('classroom-materials', mat.storageFileName).catch(() => {});
      }
    }
    db.classroomMaterials = db.classroomMaterials.filter((m) => m.classroomId !== classroom.id);

    for (const course of db.courses) {
      for (const mod of course.modules) {
        for (const les of mod.lessons) {
          if (les.classroomId === classroom.id) {
            les.classroomId = undefined;
            les.classroomJoinPath = undefined;
            les.classroomScheduledAt = undefined;
          }
        }
      }
    }
    for (const slot of db.routineSlots) {
      if (slot.classroomId === classroom.id) {
        slot.classroomId = undefined;
        slot.classroomJoinPath = undefined;
        slot.classroomScheduledAt = undefined;
      }
    }

    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/classrooms/:classroomId/start', requireVerifiedStaff, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser!)) {
      res.status(403).json({ error: 'Only the assigned teacher or an administrator can start this classroom.' });
      return;
    }

    const nowIso = new Date().toISOString();
    classroom.status = 'live';
    classroom.startedAt = nowIso;
    classroom.endedAt = undefined;
    classroom.updatedAt = nowIso;
    if (classroom.sessionKind === 'meeting' || classroom.sessionKind === 'group_call') {
      classroom.ringStartedAt = nowIso;
      const responses: Record<string, MeetingInviteResponse> = { ...(classroom.inviteResponses || {}) };
      for (const uid of classroom.invitedUserIds || []) {
        if (uid === req.authUser!.userId) continue;
        if (responses[uid]?.status !== 'accepted') {
          responses[uid] = { status: 'ringing', updatedAt: nowIso };
        }
      }
      classroom.inviteResponses = responses;
    }
    await ensureLiveKitRoom(classroom.roomName, classroom.maxParticipants);
    saveDb(db);
    res.json({ classroom });
  });

  app.post('/api/classrooms/:classroomId/end', requireVerifiedStaff, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser!)) {
      res.status(403).json({ error: 'Only the assigned teacher or an administrator can end this classroom.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    classroom.status = 'ended';
    classroom.endedAt = nowIso;
    classroom.raisedHandParticipantIds = [];
    classroom.updatedAt = nowIso;

    for (const rec of db.classroomAttendance) {
      if (rec.classroomId === classroom.id && rec.status === 'present') {
        rec.status = 'left';
        rec.leftAt = nowIso;
        const joinedMs = Date.parse(rec.joinedAt);
        rec.durationSeconds = Number.isFinite(joinedMs) ? Math.max(1, Math.round((nowMs - joinedMs) / 1000)) : 0;
      }
    }

    await closeLiveKitRoom(classroom.roomName);
    closeSignalingRoom(classroom.id);
    await closeHttpSignalRoom(classroom.id);
    saveDb(db);
    res.json({ classroom });
  });

  app.post('/api/classrooms/:classroomId/send-reminder', requireVerifiedStaff, (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser!)) {
      res.status(403).json({ error: 'You can only send reminders for your assigned virtual classrooms.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const matchedStudents = db.users.filter((u) => {
      if (u.role !== 'student') return false;
      const hasGrant = Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(classroom.courseId);
      const hasEnroll = db.enrollments.some((e) => e.userId === u.id && e.courseId === classroom.courseId);
      return hasGrant || hasEnroll || classroom.admittedStudentIds.includes(u.id);
    });

    const recipientSet = new Set<string>(classroom.recipientUserIds);
    const emailSet = new Set<string>();
    for (const st of matchedStudents) {
      recipientSet.add(st.id);
      emailSet.add(st.email);
    }
    for (const tid of classroom.assignedTeacherIds) {
      recipientSet.add(tid);
      const t = db.users.find((u) => u.id === tid);
      if (t?.email) emailSet.add(t.email);
    }

    classroom.recipientUserIds = Array.from(recipientSet);
    classroom.studentCount = matchedStudents.length;
    classroom.reminderStatus = 'delivered';
    classroom.deliveredAt = nowIso;
    classroom.updatedAt = nowIso;

    const scheduledTime = formatGhanaDateTimeLabel(classroom.startTimeIso, classroom.durationMinutes);
    const classLabel = classroom.className ? ` (${classroom.className})` : '';
    let reminder = db.reminders.find((r) => r.id === classroom.reminderId || r.classroomId === classroom.id);
    if (reminder) {
      reminder.classroomJoinPath = classroom.joinPath;
      reminder.reminderStatus = 'delivered';
      reminder.deliveredAt = nowIso;
      reminder.recipientUserIds = Array.from(recipientSet);
      reminder.recipientEmails = Array.from(emailSet);
      reminder.studentCount = matchedStudents.length;
      reminder.readByUserIds = [];
      reminder.studentReminderMessage = `Class Reminder (${scheduledTime}): Join your B.H.G Virtual Classroom for ${classroom.subjectName}${classLabel} — "${classroom.topic}".`;
      reminder.teacherReminderMessage = `Teaching Reminder (${scheduledTime}): Host ${classroom.subjectName}${classLabel} — "${classroom.topic}" in B.H.G Virtual Classroom.`;
    } else {
      reminder = {
        id: `rem-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        classroomId: classroom.id,
        classroomJoinPath: classroom.joinPath,
        courseId: classroom.courseId,
        matchedCourseIds: [classroom.courseId],
        courseTitle: classroom.courseTitle,
        subject: classroom.subjectName,
        level: classroom.level,
        className: classroom.className,
        category: classroom.category,
        programme: classroom.programme,
        businessOption: classroom.businessOption,
        lessonId: classroom.id,
        lessonTitle: classroom.topic,
        scheduledTime,
        date: classroom.date,
        time: classroom.time,
        startTimeIso: classroom.startTimeIso,
        durationMinutes: classroom.durationMinutes,
        reminderLeadMinutes: 0,
        remindAtIso: nowIso,
        reminderStatus: 'delivered',
        deliveredAt: nowIso,
        recipientUserIds: Array.from(recipientSet),
        recipientEmails: Array.from(emailSet),
        teacherNames: classroom.teacherNames,
        studentCount: matchedStudents.length,
        teacherCount: classroom.teacherCount,
        studentReminderMessage: `Class Reminder (${scheduledTime}): Join your B.H.G Virtual Classroom for ${classroom.subjectName}${classLabel} — "${classroom.topic}".`,
        teacherReminderMessage: `Teaching Reminder (${scheduledTime}): Host ${classroom.subjectName}${classLabel} — "${classroom.topic}" in B.H.G Virtual Classroom.`,
        readByUserIds: [],
        createdBy: req.authUser!.name,
        createdAt: nowIso,
      };
      classroom.reminderId = reminder.id;
      db.reminders.unshift(reminder);
    }

    saveDb(db);
    res.json({ classroom, reminder, studentsNotified: matchedStudents.length });
  });

  app.post('/api/classrooms/:classroomId/token', requireAuth, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }

    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied to this virtual classroom.' });
      return;
    }

    if (classroom.status === 'ended') {
      res.status(400).json({ error: 'This lesson has already ended.' });
      return;
    }

    const modeRaw = sanitizeText(req.body?.joinMode, 20);
    const joinMode: ClassroomJoinMode = modeRaw === 'audio_only' ? 'audio_only' : 'video';

    const nowIso = new Date().toISOString();
    if (access.isHost && classroom.status === 'scheduled') {
      classroom.status = 'live';
      classroom.startedAt = nowIso;
      classroom.updatedAt = nowIso;
    }

    const activeAttendanceCount = db.classroomAttendance.filter(
      (a) => a.classroomId === classroom.id && a.status === 'present' && a.userId !== session.userId
    ).length;
    if (!access.isHost && activeAttendanceCount >= classroom.maxParticipants) {
      res.status(403).json({ error: 'This classroom has reached its configured participant limit.' });
      return;
    }

    let attendanceRecord = db.classroomAttendance.find(
      (a) => a.classroomId === classroom.id && a.userId === session.userId && a.status === 'present'
    );
    if (!attendanceRecord) {
      attendanceRecord = {
        id: `att-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        classroomId: classroom.id,
        userId: session.userId,
        userName: session.name,
        userEmail: session.email,
        userRole: session.role,
        joinMode,
        joinedAt: nowIso,
        status: 'present',
      };
      db.classroomAttendance.unshift(attendanceRecord);
    } else {
      attendanceRecord.joinMode = joinMode;
    }
    if (
      Array.isArray(classroom.invitedUserIds) &&
      classroom.invitedUserIds.includes(session.userId)
    ) {
      classroom.inviteResponses = {
        ...(classroom.inviteResponses || {}),
        [session.userId]: { status: 'accepted', updatedAt: nowIso },
      };
      classroom.updatedAt = nowIso;
      const rsvpPayload = {
        type: 'meeting:rsvp',
        classroomId: classroom.id,
        userId: session.userId,
        userName: session.name,
        status: 'accepted',
        updatedAt: nowIso,
      };
      broadcastClassroomEvent(classroom.id, rsvpPayload);
      void publishHttpSignalEvent(classroom.id, rsvpPayload);
    }

    saveDb(db);

    const lkCfg = getLiveKitConfig();
    const iceServers = getIceServers();
    if (!lkCfg.configured) {
      res.json({
        mode: 'builtin_webrtc',
        signalingTransport: isServerlessEnvironment ? 'http_relay' : 'websocket',
        signalingPath: '/ws/classroom',
        httpSignalBasePath: `/api/classrooms/${classroom.id}/signal`,
        roomName: classroom.roomName,
        iceServers,
        classroom,
        attendance: attendanceRecord,
      });
      return;
    }

    try {
      const canPublishAudio = access.isHost || !classroom.mutedParticipantIds.includes(session.userId);
      const canPublishCamera = access.isHost || !classroom.cameraBlockedParticipantIds.includes(session.userId);
      const minted = await mintClassroomToken({
        roomName: classroom.roomName,
        participantIdentity: session.userId,
        participantName: session.name,
        role: session.role,
        isHost: access.isHost,
        canPublishAudio,
        canPublishCamera,
        audioOnly: joinMode === 'audio_only',
      });

      res.json({
        mode: 'livekit',
        token: minted.token,
        wsUrl: minted.wsUrl,
        roomName: classroom.roomName,
        iceServers,
        classroom,
        attendance: attendanceRecord,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to mint LiveKit access token.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/classrooms/:classroomId/leave', requireAuth, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const activeRec = db.classroomAttendance.find(
      (a) => a.classroomId === classroom.id && a.userId === session.userId && a.status === 'present'
    );
    if (activeRec) {
      activeRec.status = 'left';
      activeRec.leftAt = nowIso;
      const joinedMs = Date.parse(activeRec.joinedAt);
      activeRec.durationSeconds = Number.isFinite(joinedMs) ? Math.max(1, Math.round((nowMs - joinedMs) / 1000)) : 0;
    }

    classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== session.userId);
    saveDb(db);
    await leaveHttpSignalRoom(classroom.id, session.userId);
    res.json({ ok: true, attendance: activeRec });
  });

  // --- Serverless-Compatible HTTP Real-Time WebRTC Signaling (Vercel Production & Proxy Fallback) ---
  app.post('/api/classrooms/:classroomId/signal/join', requireAuth, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied to this virtual classroom.' });
      return;
    }
    if (classroom.status === 'ended') {
      res.status(400).json({ error: 'This lesson has already ended.' });
      return;
    }

    const existingPeers = await getHttpSignalPeers(classroom.id);
    const otherCount = existingPeers.filter((p) => p.userId !== session.userId).length;
    if (!access.isHost && otherCount >= classroom.maxParticipants) {
      res.status(403).json({ error: 'This classroom has reached its configured participant limit.' });
      return;
    }

    const modeRaw = sanitizeText(req.body?.joinMode, 20);
    const joinMode: ClassroomJoinMode = modeRaw === 'audio_only' ? 'audio_only' : 'video';
    const joined = await joinHttpSignalRoom(
      classroom.id,
      {
        userId: session.userId,
        name: session.name,
        role: session.role,
        isHost: access.isHost,
        joinMode,
        isMicOn: false,
        isCamOn: false,
        isScreenSharing: false,
      },
      classroom,
      getIceServers()
    );
    res.json(joined);
  });

  app.post('/api/classrooms/:classroomId/signal/send', requireAuth, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied to this virtual classroom.' });
      return;
    }
    if (classroom.status === 'ended') {
      res.status(400).json({ error: 'This lesson has already ended.' });
      return;
    }

    const payload =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const result = await sendHttpSignal(classroom.id, session.userId, access.isHost, payload);
    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/classrooms/:classroomId/signal/poll', requireAuth, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied to this virtual classroom.' });
      return;
    }

    const sinceSeq = Number(req.query.cursor ?? req.query.since ?? 0);
    const result = await pollHttpSignals(classroom.id, session.userId, Number.isFinite(sinceSeq) ? sinceSeq : 0);
    res.json(result);
  });

  app.post('/api/classrooms/:classroomId/signal/leave', requireAuth, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    await leaveHttpSignalRoom(classroom.id, session.userId);
    res.json({ ok: true });
  });

  app.post('/api/classrooms/:classroomId/hand', requireAuth, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied.' });
      return;
    }

    const raised = Boolean(req.body?.raised);
    if (raised) {
      if (!classroom.raisedHandParticipantIds.includes(session.userId)) {
        classroom.raisedHandParticipantIds.push(session.userId);
      }
    } else {
      classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== session.userId);
    }
    classroom.updatedAt = new Date().toISOString();
    saveDb(db);
    const handEvent = {
      type: 'classroom:updated',
      classroom,
      senderId: session.userId,
    };
    broadcastClassroomEvent(classroom.id, handEvent);
    await publishHttpSignalEvent(classroom.id, handEvent);
    res.json({ classroom });
  });

  app.post('/api/classrooms/:classroomId/moderate', requireVerifiedStaff, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    if (!isUserClassroomHost(db, classroom, session)) {
      res.status(403).json({ error: 'Only the assigned teacher or administrator can moderate this classroom.' });
      return;
    }

    const action = sanitizeText(req.body?.action, 30);
    const targetUserId = sanitizeText(req.body?.targetUserId, 80);
    const validActions = new Set([
      'mute',
      'unmute',
      'allow_speak',
      'mute_all',
      'disable_camera',
      'allow_camera',
      'admit',
      'lower_hand',
      'clear_hands',
      'remove',
    ]);
    if (!validActions.has(action)) {
      res.status(400).json({ error: 'Invalid moderation action.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const exemptIds = new Set<string>([session.userId, classroom.createdByUserId, ...classroom.assignedTeacherIds]);
    for (const u of db.users) {
      if (u.role === 'admin') exemptIds.add(u.id);
    }

    if (action === 'mute_all') {
      const activeStudentIds = new Set<string>(
        db.classroomAttendance
          .filter((a) => a.classroomId === classroom.id && a.status === 'present' && !exemptIds.has(a.userId))
          .map((a) => a.userId)
      );
      for (const uid of classroom.recipientUserIds) {
        if (!exemptIds.has(uid)) activeStudentIds.add(uid);
      }
      for (const uid of activeStudentIds) {
        if (!classroom.mutedParticipantIds.includes(uid)) {
          classroom.mutedParticipantIds.push(uid);
        }
      }
      await muteAllStudentsInLiveKit(
        classroom.roomName,
        exemptIds,
        new Set(classroom.cameraBlockedParticipantIds)
      );
    } else if (action === 'clear_hands') {
      classroom.raisedHandParticipantIds = [];
    } else {
      if (!targetUserId) {
        res.status(400).json({ error: 'A target participant ID is required for this moderation action.' });
        return;
      }

      if (action === 'mute') {
        if (!classroom.mutedParticipantIds.includes(targetUserId)) {
          classroom.mutedParticipantIds.push(targetUserId);
        }
        await setLiveKitParticipantPermissions(classroom.roomName, targetUserId, {
          allowAudio: false,
          allowCamera: !classroom.cameraBlockedParticipantIds.includes(targetUserId),
        });
      } else if (action === 'unmute' || action === 'allow_speak') {
        classroom.mutedParticipantIds = classroom.mutedParticipantIds.filter((id) => id !== targetUserId);
        classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== targetUserId);
        await setLiveKitParticipantPermissions(classroom.roomName, targetUserId, {
          allowAudio: true,
          allowCamera: !classroom.cameraBlockedParticipantIds.includes(targetUserId),
        });
      } else if (action === 'disable_camera') {
        if (!classroom.cameraBlockedParticipantIds.includes(targetUserId)) {
          classroom.cameraBlockedParticipantIds.push(targetUserId);
        }
        await setLiveKitParticipantPermissions(classroom.roomName, targetUserId, {
          allowAudio: !classroom.mutedParticipantIds.includes(targetUserId),
          allowCamera: false,
        });
      } else if (action === 'allow_camera') {
        classroom.cameraBlockedParticipantIds = classroom.cameraBlockedParticipantIds.filter(
          (id) => id !== targetUserId
        );
        await setLiveKitParticipantPermissions(classroom.roomName, targetUserId, {
          allowAudio: !classroom.mutedParticipantIds.includes(targetUserId),
          allowCamera: true,
        });
      } else if (action === 'admit') {
        classroom.removedParticipantIds = classroom.removedParticipantIds.filter((id) => id !== targetUserId);
        if (!classroom.admittedStudentIds.includes(targetUserId)) {
          classroom.admittedStudentIds.push(targetUserId);
        }
        if (!classroom.recipientUserIds.includes(targetUserId)) {
          classroom.recipientUserIds.push(targetUserId);
        }
      } else if (action === 'lower_hand') {
        classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== targetUserId);
      } else if (action === 'remove') {
        if (exemptIds.has(targetUserId)) {
          res.status(400).json({ error: 'Cannot remove a classroom host or administrator.' });
          return;
        }
        if (!classroom.removedParticipantIds.includes(targetUserId)) {
          classroom.removedParticipantIds.push(targetUserId);
        }
        classroom.admittedStudentIds = classroom.admittedStudentIds.filter((id) => id !== targetUserId);
        classroom.raisedHandParticipantIds = classroom.raisedHandParticipantIds.filter((id) => id !== targetUserId);
        const rec = db.classroomAttendance.find(
          (a) => a.classroomId === classroom.id && a.userId === targetUserId && a.status === 'present'
        );
        if (rec) {
          rec.status = 'left';
          rec.leftAt = nowIso;
          const joinedMs = Date.parse(rec.joinedAt);
          rec.durationSeconds = Number.isFinite(joinedMs) ? Math.max(1, Math.round((Date.now() - joinedMs) / 1000)) : 0;
        }
        await removeLiveKitParticipant(classroom.roomName, targetUserId);
        disconnectClassroomPeer(
          classroom.id,
          targetUserId,
          'You were removed from this classroom by the teacher or administrator.'
        );
        await removeHttpSignalPeer(
          classroom.id,
          targetUserId,
          'You were removed from this classroom by the teacher or administrator.'
        );
      }
    }

    classroom.updatedAt = nowIso;
    saveDb(db);
    const modEvent = {
      type: 'moderation:applied',
      action,
      targetUserId: targetUserId || undefined,
      classroom,
    };
    broadcastClassroomEvent(classroom.id, modEvent);
    await publishHttpSignalEvent(classroom.id, modEvent);
    res.json({ classroom });
  });

  app.get('/api/classrooms/:classroomId/attendance', requireVerifiedStaff, (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser!)) {
      res.status(403).json({ error: 'Only assigned teachers or administrators can view classroom attendance.' });
      return;
    }

    const attendance = db.classroomAttendance.filter((a) => a.classroomId === classroom.id);
    const eligibleStudents = db.users
      .filter((u) => u.role === 'student')
      .map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        gradeLevel: u.gradeLevel,
        isAdmitted:
          classroom.admittedStudentIds.includes(u.id) ||
          classroom.recipientUserIds.includes(u.id) ||
          (Array.isArray(u.grantedCourseIds) && u.grantedCourseIds.includes(classroom.courseId)),
        isRemoved: classroom.removedParticipantIds.includes(u.id),
      }));

    res.json({ attendance, eligibleStudents });
  });

  app.get('/api/classrooms/:classroomId/materials', requireAuth, (req: ClassroomAuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, req.authUser!);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied.' });
      return;
    }
    const materials = db.classroomMaterials.filter((m) => m.classroomId === classroom.id);
    res.json({ materials });
  });

  app.post('/api/classrooms/:classroomId/materials', requireVerifiedStaff, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    if (!isUserClassroomHost(db, classroom, session)) {
      res.status(403).json({ error: 'Only assigned teachers or administrators can share materials.' });
      return;
    }

    const title = sanitizeText(req.body?.title, 180);
    const description = sanitizeText(req.body?.description, 600);
    const kindRaw = sanitizeText(req.body?.kind, 30);
    const kind: ClassroomMaterial['kind'] =
      kindRaw === 'presentation' || kindRaw === 'note' ? kindRaw : 'document';
    const noteContent = sanitizeText(req.body?.noteContent, 15_000);
    const fileName = sanitizeText(req.body?.fileName, 160);
    const mimeType = sanitizeText(req.body?.mimeType, 120);
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data.trim() : '';

    if (title.length < 2) {
      res.status(400).json({ error: 'Please provide a material title (at least 2 characters).' });
      return;
    }

    const allowedMimeToExt: Record<string, string> = {
      'application/pdf': '.pdf',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
      'application/vnd.ms-powerpoint': '.ppt',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
      'image/png': '.png',
      'image/jpeg': '.jpg',
      'text/plain': '.txt',
    };

    const hasValidMaterialSignature = (mime: string, buf: Buffer): boolean => {
      if (mime === 'application/pdf') {
        return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
      }
      if (mime === 'image/png') {
        return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      }
      if (mime === 'image/jpeg') {
        return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      }
      if (
        mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation' ||
        mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ) {
        return buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05);
      }
      if (mime === 'application/vnd.ms-powerpoint') {
        return buf.length >= 4 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0;
      }
      if (mime === 'text/plain') {
        if (buf.includes(0x00)) return false;
        const sample = buf.subarray(0, Math.min(buf.length, 4096)).toString('utf8');
        return !/<\s*(script|html|iframe|svg)\b/i.test(sample);
      }
      return false;
    };

    let storageFileName: string | undefined;
    let sizeBytes: number | undefined;
    let safeOriginalName: string | undefined;

    if (base64Data) {
      const safeExt = allowedMimeToExt[mimeType];
      if (!safeExt) {
        res.status(400).json({
          error: 'Unsupported file format. Upload PDF, PPTX, PPT, DOCX, PNG, JPG, or TXT teaching files.',
        });
        return;
      }
      const cleanB64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'File must be between 1 byte and 5 MB.' });
        return;
      }
      if (!hasValidMaterialSignature(mimeType, buf)) {
        res.status(400).json({
          error: 'Uploaded file content does not match the declared teaching file format. Please upload a valid file.',
        });
        return;
      }

      const generatedName = `${classroom.id}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`;
      const materialsDir = resolveClassroomMaterialsDir();
      const targetPath = path.resolve(materialsDir, generatedName);
      if (!targetPath.startsWith(materialsDir + path.sep)) {
        res.status(400).json({ error: 'Invalid material filename.' });
        return;
      }

      fs.writeFileSync(targetPath, buf);
      const persistedOk = await savePersistedBlob('classroom-materials', generatedName, buf);
      if (isRemoteStorageConfigured() && !persistedOk) {
        try {
          if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
        } catch {
          // ignore cleanup failure
        }
        res.status(503).json({
          error: 'Unable to persist teaching material to cloud storage right now. Please try again.',
        });
        return;
      }
      storageFileName = generatedName;
      sizeBytes = buf.length;
      const cleanBase = path.basename(fileName || `material${safeExt}`).replace(/["\\\r\n]/g, '_');
      safeOriginalName = cleanBase || `material${safeExt}`;
    } else if (!noteContent) {
      res.status(400).json({ error: 'Please attach a teaching file or provide lesson note content.' });
      return;
    }

    const material: ClassroomMaterial = {
      id: `mat-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      classroomId: classroom.id,
      title,
      description: description || undefined,
      kind,
      fileName: safeOriginalName,
      mimeType: storageFileName ? mimeType : undefined,
      sizeBytes,
      storageFileName,
      noteContent: noteContent || undefined,
      uploadedByUserId: session.userId,
      uploadedByName: session.name,
      uploadedAt: new Date().toISOString(),
    };

    db.classroomMaterials.unshift(material);
    saveDb(db);
    res.status(201).json({ material });
  });

  app.get('/api/classrooms/:classroomId/materials/:materialId/download', requireAuth, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, req.authUser!);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied.' });
      return;
    }

    const material = db.classroomMaterials.find(
      (m) => m.id === req.params.materialId && m.classroomId === classroom.id
    );
    if (!material || !material.storageFileName) {
      res.status(404).json({ error: 'Material file not found.' });
      return;
    }

    const materialsDir = resolveClassroomMaterialsDir();
    const targetPath = path.resolve(materialsDir, material.storageFileName);
    if (!targetPath.startsWith(materialsDir + path.sep)) {
      res.status(400).json({ error: 'Invalid material reference.' });
      return;
    }

    const safeFileName = (material.fileName || 'material').replace(/["\\\r\n]/g, '_');
    res.setHeader('Content-Type', material.mimeType || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);

    if (fs.existsSync(targetPath)) {
      res.sendFile(targetPath);
      return;
    }

    const remoteBuf = await loadPersistedBlob('classroom-materials', material.storageFileName);
    if (remoteBuf) {
      res.send(remoteBuf);
      return;
    }

    res.status(404).json({ error: 'Stored file could not be located on server storage.' });
  });

  app.delete('/api/classrooms/:classroomId/materials/:materialId', requireVerifiedStaff, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    if (!isUserClassroomHost(db, classroom, req.authUser!)) {
      res.status(403).json({ error: 'Only assigned teachers or administrators can delete materials.' });
      return;
    }

    const idx = db.classroomMaterials.findIndex(
      (m) => m.id === req.params.materialId && m.classroomId === classroom.id
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Material not found.' });
      return;
    }

    const [removed] = db.classroomMaterials.splice(idx, 1);
    if (removed.storageFileName) {
      const materialsDir = resolveClassroomMaterialsDir();
      const targetPath = path.resolve(materialsDir, removed.storageFileName);
      if (targetPath.startsWith(materialsDir + path.sep) && fs.existsSync(targetPath)) {
        try {
          fs.unlinkSync(targetPath);
        } catch {
          // ignore cleanup failure
        }
      }
      await deletePersistedBlob('classroom-materials', removed.storageFileName);
    }
    saveDb(db);
    res.json({ ok: true });
  });

  app.get('/api/classrooms/:classroomId/messages', requireAuth, (req: ClassroomAuthRequest, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const db = getDb();
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, req.authUser!);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied.' });
      return;
    }
    const messages = db.classroomMessages.filter((m) => m.classroomId === classroom.id);
    res.json({ messages });
  });

  app.post('/api/classrooms/:classroomId/messages', requireAuth, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const classroom = db.virtualClassrooms.find((c) => c.id === req.params.classroomId);
    if (!classroom) {
      res.status(404).json({ error: 'Virtual classroom not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, classroom, session);
    if (!access.allowed) {
      res.status(403).json({ error: access.reason || 'Access denied.' });
      return;
    }

    const text = sanitizeText(req.body?.text, 1000);
    const kindRaw = sanitizeText(req.body?.kind, 20);
    if (kindRaw === 'announcement' && !access.isHost) {
      res.status(403).json({ error: 'Only classroom teachers or administrators can post announcements.' });
      return;
    }
    const kind: ClassroomChatMessage['kind'] =
      kindRaw === 'question' || kindRaw === 'hand_raise' || (kindRaw === 'announcement' && access.isHost)
        ? kindRaw
        : 'message';

    if (text.length < 1) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    const message: ClassroomChatMessage = {
      id: `cmsg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      classroomId: classroom.id,
      userId: session.userId,
      userName: session.name,
      userRole: session.role,
      kind,
      text,
      createdAt: new Date().toISOString(),
    };

    db.classroomMessages.push(message);
    if (db.classroomMessages.length > 2000) {
      db.classroomMessages = db.classroomMessages.slice(-2000);
    }
    saveDb(db);
    const chatEvent = {
      type: 'chat:new',
      message,
    };
    broadcastClassroomEvent(classroom.id, chatEvent);
    await publishHttpSignalEvent(classroom.id, chatEvent);
    res.status(201).json({ message });
  });

  app.get('/api/admin/classrooms/monitor', requireAdmin, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    processDueReminders();
    const db = getDb();
    const liveKitStatus = {
      ...getLiveKitPublicStatus(),
      signalingTransport: isServerlessEnvironment ? ('http_relay' as const) : ('websocket' as const),
    };

    const classroomsWithStats = await Promise.all(
      db.virtualClassrooms.map(async (cls) => {
        const attendance = db.classroomAttendance.filter((a) => a.classroomId === cls.id);
        const presentCount = attendance.filter((a) => a.status === 'present').length;
        const liveKitParticipants =
          cls.status === 'live' && liveKitStatus.livekitConfigured
            ? await listLiveKitParticipantsSafe(cls.roomName)
            : [];
        const signalingParticipants = cls.status === 'live' ? getLiveSignalingParticipants(cls.id) : [];
        const httpParticipants = cls.status === 'live' ? await getHttpSignalPeers(cls.id) : [];
        const activeCount = Math.max(
          presentCount,
          liveKitParticipants.length,
          signalingParticipants.length,
          httpParticipants.length
        );
        return {
          ...cls,
          presentCount: activeCount,
          activeParticipants: activeCount,
          totalAttendanceCount: attendance.length,
          totalAttendanceRecords: attendance.length,
          materialsCount: db.classroomMaterials.filter((m) => m.classroomId === cls.id).length,
          messagesCount: db.classroomMessages.filter((m) => m.classroomId === cls.id).length,
        };
      })
    );

    const liveCount = classroomsWithStats.filter((c) => c.status === 'live').length;
    const scheduledCount = classroomsWithStats.filter((c) => c.status === 'scheduled').length;
    const endedCount = classroomsWithStats.filter((c) => c.status === 'ended').length;

    res.json({
      mediaStatus: liveKitStatus,
      classrooms: classroomsWithStats,
      liveCount,
      scheduledCount,
      endedCount,
      recentAttendance: db.classroomAttendance.slice(0, 100),
    });
  });

  // --- Group Video Calls & Direct/Scheduled Meetings (Students & Teachers) ---
  function buildCallableDirectory(
    db: ReturnType<typeof getDb>,
    excludeUserId: string
  ): MeetingDirectoryEntry[] {
    return db.users
      .filter((u) => {
        if (u.id === excludeUserId) return false;
        if (u.isSuspended) return false;
        if (u.role === 'instructor' && (u.teacherStatus || 'Pending Verification') !== 'Verified') {
          return false;
        }
        return u.role === 'student' || u.role === 'instructor' || u.role === 'admin';
      })
      .map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        gradeLevel: u.gradeLevel || (u.role === 'admin' ? 'Administration' : u.role === 'instructor' ? 'Faculty' : 'Student'),
        subjectSpecialization: u.subjectSpecialization,
        teacherStatus: u.teacherStatus,
      }))
      .sort((a, b) => {
        const order = { admin: 0, instructor: 1, student: 2 };
        if (order[a.role] !== order[b.role]) return order[a.role] - order[b.role];
        return a.name.localeCompare(b.name);
      });
  }

  app.get('/api/meetings/directory', requireVerifiedStaff, (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const people = buildCallableDirectory(db, req.authUser!.userId);
    res.json({
      people,
      counts: {
        teachers: people.filter((p) => p.role === 'instructor').length,
        students: people.filter((p) => p.role === 'student').length,
        admins: people.filter((p) => p.role === 'admin').length,
      },
    });
  });

  app.get('/api/meetings/incoming', requireAuth, (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const incomingCalls: IncomingCallSummary[] = [];
    let liveInvitedCount = 0;

    for (const cls of db.virtualClassrooms) {
      if (cls.status !== 'live') continue;
      if (cls.sessionKind !== 'meeting' && cls.sessionKind !== 'group_call') continue;
      if (cls.removedParticipantIds.includes(session.userId)) continue;
      const invited = Array.isArray(cls.invitedUserIds) ? cls.invitedUserIds : [];
      if (!invited.includes(session.userId)) continue;
      liveInvitedCount += 1;
      if (cls.createdByUserId === session.userId) continue;

      const rsvp = cls.inviteResponses?.[session.userId]?.status;
      if (rsvp === 'ringing') {
        incomingCalls.push({
          meetingId: cls.id,
          topic: cls.topic,
          meetingPurpose: cls.meetingPurpose || (cls.sessionKind === 'group_call' ? 'Group Video Call' : 'Meeting'),
          sessionKind: cls.sessionKind,
          callerUserId: cls.createdByUserId,
          callerName: cls.createdByName,
          invitedCount: invited.length,
          allowAudioOnly: cls.allowAudioOnly !== false,
          ringStartedAt: cls.ringStartedAt || cls.startedAt || cls.updatedAt,
          joinPath: `/meetings?room=${encodeURIComponent(cls.id)}`,
        });
      }
    }

    incomingCalls.sort((a, b) => new Date(b.ringStartedAt).getTime() - new Date(a.ringStartedAt).getTime());
    res.json({ incomingCalls, liveInvitedCount });
  });

  app.post('/api/meetings', requireVerifiedStaff, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const mode = sanitizeText(req.body?.mode, 20) === 'scheduled' ? 'scheduled' : 'instant';
    const topicInput = sanitizeText(req.body?.topic, 180);
    const meetingPurpose = sanitizeText(req.body?.meetingPurpose, 80) || (mode === 'instant' ? 'Group Video Call' : 'Scheduled Meeting');
    const description = sanitizeText(req.body?.description, 600);
    const audiencePreset = sanitizeText(req.body?.audiencePreset, 40) || 'selected';
    const durationMinutes = Math.max(15, Math.min(240, Number(req.body?.durationMinutes) || 45));
    const allowAudioOnly = req.body?.allowAudioOnly !== false;
    const rawIds: string[] = Array.isArray(req.body?.invitedUserIds)
      ? req.body.invitedUserIds.map((x: unknown) => sanitizeText(x, 80)).filter(Boolean)
      : [];

    const directory = buildCallableDirectory(db, session.userId);
    const directoryMap = new Map(directory.map((p) => [p.id, p]));
    const selectedSet = new Set<string>();

    if (audiencePreset === 'all_teachers') {
      for (const p of directory) {
        if (p.role === 'instructor') selectedSet.add(p.id);
      }
    } else if (audiencePreset === 'all_students') {
      for (const p of directory) {
        if (p.role === 'student') selectedSet.add(p.id);
      }
    } else if (audiencePreset === 'all_staff_and_students') {
      for (const p of directory) {
        selectedSet.add(p.id);
      }
    }

    for (const uid of rawIds) {
      if (directoryMap.has(uid)) {
        selectedSet.add(uid);
      }
    }

    const invitedParticipants: MeetingParticipantSummary[] = Array.from(selectedSet)
      .map((uid) => directoryMap.get(uid))
      .filter((p): p is MeetingDirectoryEntry => Boolean(p))
      .map((p) => ({
        id: p.id,
        name: p.name,
        role: p.role,
        gradeLevel: p.gradeLevel,
      }));

    if (invitedParticipants.length === 0 && mode === 'instant') {
      res.status(400).json({ error: 'Please select at least one student or teacher to call.' });
      return;
    }

    const now = new Date();
    const nowIso = now.toISOString();
    let startDate = now;
    let dateStr = nowIso.slice(0, 10);
    let timeStr = nowIso.slice(11, 16);

    if (mode === 'scheduled') {
      const reqDate = sanitizeText(req.body?.date, 20);
      const reqTime = sanitizeText(req.body?.time, 20);
      const parsed = parseGhanaDateTime(reqDate, reqTime);
      if (!parsed) {
        res.status(400).json({ error: 'Please provide a valid meeting date (YYYY-MM-DD) and time (HH:MM, Ghana GMT).' });
        return;
      }
      startDate = parsed;
      dateStr = reqDate;
      timeStr = reqTime;
    }

    const defaultTopic =
      invitedParticipants.length === 1
        ? `${meetingPurpose} with ${invitedParticipants[0].name}`
        : `${meetingPurpose} (${invitedParticipants.length} participants)`;
    const topic = topicInput.length >= 3 ? topicInput : defaultTopic;

    const meetingId = `mtg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const roomName = `bhg-mtg-${meetingId.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase()}`;
    const sessionKind: MeetingSessionKind = mode === 'instant' ? 'group_call' : 'meeting';

    const invitedUserIds = invitedParticipants.map((p) => p.id);
    const invitedStudentIds = invitedParticipants.filter((p) => p.role === 'student').map((p) => p.id);
    const invitedTeacherIds = invitedParticipants.filter((p) => p.role === 'instructor').map((p) => p.id);
    const recipientUserIds = Array.from(new Set([session.userId, ...invitedUserIds]));

    const inviteResponses: Record<string, MeetingInviteResponse> = {};
    for (const uid of invitedUserIds) {
      inviteResponses[uid] = {
        status: mode === 'instant' ? 'ringing' : 'invited',
        updatedAt: nowIso,
      };
    }

    const classroom: VirtualClassroom = {
      id: meetingId,
      roomName,
      joinPath: `/meetings?room=${meetingId}`,
      sessionKind,
      meetingPurpose,
      invitedUserIds,
      invitedParticipantSummaries: invitedParticipants,
      inviteResponses,
      ringStartedAt: mode === 'instant' ? nowIso : undefined,
      courseId: '',
      courseTitle: meetingPurpose,
      subjectName: meetingPurpose,
      level: 'SHS / WASSCE',
      className: 'Group Call & Meeting',
      topic,
      description: description || undefined,
      date: dateStr,
      time: timeStr,
      startTimeIso: startDate.toISOString(),
      durationMinutes,
      maxParticipants: MAX_CLASSROOM_PARTICIPANTS,
      status: mode === 'instant' ? 'live' : 'scheduled',
      startedAt: mode === 'instant' ? nowIso : undefined,
      allowAudioOnly,
      reminderLeadMinutes: 0,
      remindAtIso: nowIso,
      reminderStatus: 'delivered',
      deliveredAt: nowIso,
      assignedTeacherIds: [session.userId],
      teacherNames: [session.name],
      studentCount: invitedStudentIds.length,
      teacherCount: invitedTeacherIds.length + (session.role === 'instructor' ? 1 : 0),
      recipientUserIds,
      admittedStudentIds: invitedStudentIds,
      mutedParticipantIds: [],
      cameraBlockedParticipantIds: [],
      raisedHandParticipantIds: [],
      removedParticipantIds: [],
      createdByUserId: session.userId,
      createdByName: session.name,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const scheduledLabel =
      mode === 'instant' ? 'Live Now' : formatGhanaDateTimeLabel(startDate.toISOString(), durationMinutes);
    const recipientEmails = invitedUserIds
      .map((uid) => db.users.find((u) => u.id === uid)?.email)
      .filter((e): e is string => Boolean(e));

    const reminder: LessonReminder = {
      id: `rem-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      classroomId: meetingId,
      classroomJoinPath: classroom.joinPath,
      courseId: '',
      courseTitle: meetingPurpose,
      subject: meetingPurpose,
      level: 'SHS / WASSCE',
      lessonId: meetingId,
      lessonTitle: topic,
      scheduledTime: scheduledLabel,
      date: dateStr,
      time: timeStr,
      startTimeIso: startDate.toISOString(),
      durationMinutes,
      reminderLeadMinutes: 0,
      remindAtIso: nowIso,
      reminderStatus: 'delivered',
      deliveredAt: nowIso,
      recipientUserIds,
      recipientEmails,
      teacherNames: [session.name],
      studentCount: invitedStudentIds.length,
      teacherCount: invitedTeacherIds.length,
      studentReminderMessage:
        mode === 'instant'
          ? `${session.name} is calling you into a live group video call: "${topic}". Join now in B.H.G Meetings.`
          : `Meeting Invitation (${scheduledLabel}): ${session.name} invited you to "${topic}".`,
      teacherReminderMessage:
        mode === 'instant'
          ? `${session.name} started a live staff/group video call: "${topic}". Join now in B.H.G Meetings.`
          : `Meeting Invitation (${scheduledLabel}): ${session.name} invited you to "${topic}".`,
      readByUserIds: [session.userId],
      createdBy: session.name,
      createdAt: nowIso,
    };

    classroom.reminderId = reminder.id;
    db.virtualClassrooms.unshift(classroom);
    db.reminders.unshift(reminder);

    await ensureLiveKitRoom(classroom.roomName, classroom.maxParticipants);
    saveDb(db);
    res.status(201).json({ meeting: classroom, reminder });
  });

  app.post('/api/meetings/:meetingId/invite', requireVerifiedStaff, (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const meeting = db.virtualClassrooms.find((c) => c.id === req.params.meetingId);
    if (!meeting) {
      res.status(404).json({ error: 'Meeting not found.' });
      return;
    }
    if (!isUserClassroomHost(db, meeting, session)) {
      res.status(403).json({ error: 'Only the meeting host or an administrator can invite participants.' });
      return;
    }

    const rawIds: string[] = Array.isArray(req.body?.userIds)
      ? req.body.userIds.map((x: unknown) => sanitizeText(x, 80)).filter(Boolean)
      : [];
    const ringNow = req.body?.ringNow !== false;
    const directory = buildCallableDirectory(db, session.userId);
    const directoryMap = new Map(directory.map((p) => [p.id, p]));
    const nowIso = new Date().toISOString();

    const invitedSet = new Set<string>(meeting.invitedUserIds || []);
    const recipientSet = new Set<string>(meeting.recipientUserIds || []);
    const admittedSet = new Set<string>(meeting.admittedStudentIds || []);
    const removedSet = new Set<string>(meeting.removedParticipantIds || []);
    const summariesMap = new Map<string, MeetingParticipantSummary>(
      (meeting.invitedParticipantSummaries || []).map((s) => [s.id, s])
    );
    const responses: Record<string, MeetingInviteResponse> = { ...(meeting.inviteResponses || {}) };

    let addedCount = 0;
    for (const uid of rawIds) {
      const person = directoryMap.get(uid);
      if (!person) continue;
      if (!invitedSet.has(uid)) addedCount += 1;
      invitedSet.add(uid);
      recipientSet.add(uid);
      removedSet.delete(uid);
      if (person.role === 'student') {
        admittedSet.add(uid);
      }
      summariesMap.set(uid, {
        id: person.id,
        name: person.name,
        role: person.role,
        gradeLevel: person.gradeLevel,
      });
      if (responses[uid]?.status !== 'accepted') {
        responses[uid] = {
          status: meeting.status === 'live' && ringNow ? 'ringing' : 'invited',
          updatedAt: nowIso,
        };
      }
    }

    meeting.invitedUserIds = Array.from(invitedSet);
    meeting.recipientUserIds = Array.from(recipientSet);
    meeting.admittedStudentIds = Array.from(admittedSet);
    meeting.removedParticipantIds = Array.from(removedSet);
    meeting.invitedParticipantSummaries = Array.from(summariesMap.values());
    meeting.inviteResponses = responses;
    meeting.studentCount = meeting.invitedParticipantSummaries.filter((p) => p.role === 'student').length;
    meeting.teacherCount = meeting.invitedParticipantSummaries.filter((p) => p.role === 'instructor').length;
    if (meeting.status === 'live' && ringNow) {
      meeting.ringStartedAt = nowIso;
    }
    meeting.updatedAt = nowIso;

    saveDb(db);
    res.json({ meeting, addedCount });
  });

  app.post('/api/meetings/:meetingId/ring', requireVerifiedStaff, async (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const meeting = db.virtualClassrooms.find((c) => c.id === req.params.meetingId);
    if (!meeting) {
      res.status(404).json({ error: 'Meeting not found.' });
      return;
    }
    if (!isUserClassroomHost(db, meeting, session)) {
      res.status(403).json({ error: 'Only the meeting host or an administrator can ring participants.' });
      return;
    }
    if (meeting.status === 'ended') {
      res.status(400).json({ error: 'This meeting has already ended.' });
      return;
    }

    const nowIso = new Date().toISOString();
    if (meeting.status === 'scheduled') {
      meeting.status = 'live';
      meeting.startedAt = nowIso;
      await ensureLiveKitRoom(meeting.roomName, meeting.maxParticipants);
    }

    const targetIds: string[] = Array.isArray(req.body?.userIds) && req.body.userIds.length > 0
      ? req.body.userIds.map((x: unknown) => sanitizeText(x, 80)).filter(Boolean)
      : meeting.invitedUserIds || [];

    const responses: Record<string, MeetingInviteResponse> = { ...(meeting.inviteResponses || {}) };
    let rungCount = 0;
    for (const uid of targetIds) {
      if (uid === session.userId) continue;
      if (!meeting.invitedUserIds?.includes(uid)) continue;
      const isAlreadyPresent = db.classroomAttendance.some(
        (a) => a.classroomId === meeting.id && a.userId === uid && a.status === 'present'
      );
      if (isAlreadyPresent) continue;
      responses[uid] = { status: 'ringing', updatedAt: nowIso };
      rungCount += 1;
    }

    meeting.inviteResponses = responses;
    meeting.ringStartedAt = nowIso;
    meeting.updatedAt = nowIso;
    saveDb(db);
    res.json({ meeting, rungCount });
  });

  app.post('/api/meetings/:meetingId/respond', requireAuth, (req: ClassroomAuthRequest, res) => {
    const db = getDb();
    const session = req.authUser!;
    const meeting = db.virtualClassrooms.find((c) => c.id === req.params.meetingId);
    if (!meeting) {
      res.status(404).json({ error: 'Meeting not found.' });
      return;
    }
    const access = canUserAccessClassroom(db, meeting, session);
    if (!access.allowed) {
      res.status(403).json({ error: 'You are not invited to this meeting.' });
      return;
    }

    const responseRaw = sanitizeText(req.body?.response, 20);
    if (responseRaw !== 'accepted' && responseRaw !== 'declined') {
      res.status(400).json({ error: 'Response must be accepted or declined.' });
      return;
    }

    const nowIso = new Date().toISOString();
    meeting.inviteResponses = {
      ...(meeting.inviteResponses || {}),
      [session.userId]: { status: responseRaw, updatedAt: nowIso },
    };
    meeting.updatedAt = nowIso;
    saveDb(db);

    const rsvpPayload = {
      type: 'meeting:rsvp',
      classroomId: meeting.id,
      userId: session.userId,
      userName: session.name,
      status: responseRaw,
      updatedAt: nowIso,
    };
    broadcastClassroomEvent(meeting.id, rsvpPayload);
    void publishHttpSignalEvent(meeting.id, rsvpPayload);

    res.json({ meeting, response: responseRaw });
  });

  return { processDueReminders, canUserAccessClassroom };
}

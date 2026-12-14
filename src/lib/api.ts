import type {
  AdminBirthdaysOverviewData,
  AdminExamsOverviewData,
  AdminNotification,
  AdminRegistrationCentreData,
  AdminSchedulingOverviewResponse,
  AdminTeacherPromptsOverviewResponse,
  AdminUserManagementOverviewResponse,
  AdmissionRequest,
  AdmissionStatus,
  AdmissionType,
  AiQuestionFormat,
  AiQuestionSetResponse,
  AssignmentSubmission,
  BirthdayBannerStyle,
  BirthdayFeedPayload,
  BirthdaySettings,
  BirthdayWish,
  BirthdayWishStatus,
  ClassroomAttendanceRecord,
  ClassroomChatMessage,
  ClassroomJoinMode,
  ClassroomMaterial,
  ClassroomMediaStatus,
  ClassScheduleRecord,
  ClassScheduleStatus,
  Course,
  CourseCategory,
  Enrollment,
  ExamAttempt,
  ExamDate,
  ExamKind,
  ExamQuestion,
  ExamQuestionImageRef,
  ExamResultRow,
  ExamSecurityViolation,
  ExamSummaryMetrics,
  ExamViolationType,
  IncomingCallSummary,
  Lesson,
  LessonDiscussion,
  LessonReminder,
  LevelTrack,
  LiveChatMessage,
  LiveSession,
  ManagedExamListItem,
  ManagedStudentRecord,
  ManagedTeacherRecord,
  MeetingDirectoryEntry,
  OnlineExam,
  OnlineExamStatus,
  PaymentMethod,
  PaymentTransaction,
  PublicPasswordResetRequest,
  PublicUser,
  QuizQuestion,
  ReminderLeadMinutes,
  RoutineActivityType,
  RoutineDay,
  RoutineSlot,
  ScheduleChangeRequest,
  ScheduleConflictItem,
  ScheduleMeetingPlatform,
  ScheduleNotification,
  ShsProgramme,
  StudentAdmissionStatus,
  StudentAssignedExamItem,
  StudentExamSessionPayload,
  StudentMyAcademicsResponse,
  StudentPackageStatus,
  StudentSubjectEnrollment,
  SubmittedDocumentEntry,
  TeacherApplication,
  TeacherAssignedClassesResponse,
  TeacherAssignedClassItem,
  TeacherAssignedSubject,
  TeacherClassPromptPreferences,
  TeacherClassPromptRecord,
  TeacherDashboardData,
  TeacherExamNotification,
  TeacherSubjectAssignment,
  TeacherExamPermissions,
  TeacherMediaAssetRef,
  TeacherMorningPromptsResponse,
  TeacherVerificationStatus,
  VirtualClassroom,
} from '../types/lms';

import { reportClientError } from './errorReporting';

let memoryToken: string | null = null;
let unauthorizedHandler: ((url: string, message: string) => void) | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function registerUnauthorizedHandler(handler: ((url: string, message: string) => void) | null): void {
  unauthorizedHandler = handler;
}

const AUTH_CREDENTIAL_ENDPOINTS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/admin-login',
  '/api/auth/claim-admin',
  '/api/auth/me',
  '/api/auth/logout',
];

export class ApiRequestError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'BHG-LMS');
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      credentials: 'include',
      headers,
    });
  } catch (networkErr) {
    const msg = networkErr instanceof Error ? networkErr.message : 'Network connection failed';
    reportClientError({
      origin: 'network',
      component: 'apiFetch',
      operation: method,
      endpoint: url,
      message: msg,
    });
    throw new Error('Unable to reach the B.H.G server. Please check your internet connection and try again.');
  }

  const rawText = await res.text();
  let data: Record<string, unknown> = {};
  let parsedOk = true;
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === 'object') {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      parsedOk = false;
    }
  }

  if (!res.ok) {
    const message = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    const code = typeof data?.code === 'string' ? data.code : undefined;
    if (res.status >= 500 || (res.status === 404 && url.startsWith('/api/'))) {
      reportClientError({
        origin: 'backend',
        component: 'apiFetch',
        operation: method,
        endpoint: url,
        statusCode: res.status,
        message,
      });
    }
    if (res.status === 401 && unauthorizedHandler && !AUTH_CREDENTIAL_ENDPOINTS.some((ep) => url.startsWith(ep))) {
      unauthorizedHandler(url, message);
    }
    throw new ApiRequestError(message, res.status, code);
  }
  if (rawText && !parsedOk) {
    reportClientError({
      origin: 'backend',
      component: 'apiFetch',
      operation: method,
      endpoint: url,
      statusCode: res.status,
      message: 'Server returned non-JSON response payload for API endpoint.',
    });
    throw new Error('Server returned an unexpected response format. Please refresh and try again.');
  }
  return data as T;
}

export interface AdminStatusResponse {
  authMode?: 'env' | 'claimed' | 'unclaimed';
  configuredViaEnv: boolean;
  claimed: boolean;
  claimedAt?: string | null;
  passcodeUpdatedAt?: string | null;
  storageDurable?: boolean;
}

export interface AdminSecurityStatusResponse {
  authMode: 'env' | 'claimed' | 'unclaimed';
  activeCredentialSource: string;
  claimedName: string;
  claimedEmail: string;
  claimedAt: string | null;
  passcodeUpdatedAt: string | null;
  credentialVersion: number;
  canChangePasscodeInConsole: boolean;
  duplicateAdminUsersCount: number;
  legacyHashPurgedAt: string | null;
  sessionSecretConfiguredViaEnv: boolean;
  sessionSecretSharedAcrossInstances: boolean;
}

export const api = {
  getAdminStatus: () =>
    apiFetch<AdminStatusResponse>('/api/auth/admin-status', {
      cache: 'no-store',
    }),
  getAdminSecurityStatus: () =>
    apiFetch<AdminSecurityStatusResponse>('/api/admin/security-status', {
      cache: 'no-store',
    }),
  changeAdminPasscode: (body: { currentPasscode: string; newPasscode: string }) =>
    apiFetch<{
      ok: boolean;
      token: string;
      user: PublicUser;
      passcodeUpdatedAt: string;
      credentialVersion: number;
      message: string;
    }>('/api/admin/change-passcode', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getMe: () =>
    apiFetch<{ user: PublicUser; token?: string }>('/api/auth/me', {
      cache: 'no-store',
    }),
  logout: () =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),
  register: (body: {
    name: string;
    email: string;
    password: string;
    gradeLevel: string;
    shsProgramme?: ShsProgramme;
    phone?: string;
    parentContact?: string;
    dateOfBirth?: string;
    birthdayVisibility?: boolean;
    tuitionPackageId?: string;
    selectedSubjects?: string[];
    role: 'student' | 'instructor';
    subjectSpecialization?: string;
    assignedSubjects?: TeacherAssignedSubject[];
  }) =>
    apiFetch<{ token: string; user: PublicUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string; expectedRole?: 'student' | 'instructor' }) =>
    apiFetch<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  claimAdmin: (body: { name: string; email: string; passcode: string }) =>
    apiFetch<{ token: string; user: PublicUser }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  adminLogin: (body: { passcode: string }) =>
    apiFetch<{ token: string; user: PublicUser }>('/api/auth/admin-login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  forgotPassword: (body: { email: string; role?: 'student' | 'instructor' }) =>
    apiFetch<{ ok: boolean; deliveryMode: 'email' | 'admin_assist'; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  resetPassword: (body: { email: string; code?: string; token?: string; newPassword: string }) =>
    apiFetch<{ ok: boolean; role: 'student' | 'instructor'; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getInviteInfo: (email: string, token: string) =>
    apiFetch<{
      valid: boolean;
      studentName: string;
      studentCode?: string;
      gradeLevel: string;
      expiresAt: string;
    }>(`/api/auth/invite-info?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`, {
      cache: 'no-store',
    }),
  getAdminPasswordResets: () =>
    apiFetch<{ requests: PublicPasswordResetRequest[] }>('/api/admin/password-resets', {
      cache: 'no-store',
    }),
  issuePasswordResetCode: (requestId: string) =>
    apiFetch<{ request: PublicPasswordResetRequest; recoveryCode: string; expiresAt: string }>(
      `/api/admin/password-resets/${encodeURIComponent(requestId)}/issue`,
      { method: 'POST' }
    ),
  issueUserPasswordResetCode: (userId: string) =>
    apiFetch<{ request: PublicPasswordResetRequest; recoveryCode: string; expiresAt: string }>(
      `/api/admin/users/${encodeURIComponent(userId)}/issue-reset`,
      { method: 'POST' }
    ),

  getCourses: (params?: { level?: string; category?: string; programme?: string; q?: string }) => {
    const sp = new URLSearchParams();
    if (params?.level && params.level !== 'All') sp.set('level', params.level);
    if (params?.category && params.category !== 'All') sp.set('category', params.category);
    if (params?.programme && params.programme !== 'All') sp.set('programme', params.programme);
    if (params?.q) sp.set('q', params.q);
    const qs = sp.toString();
    return apiFetch<{ courses: Course[] }>(`/api/courses${qs ? `?${qs}` : ''}`);
  },
  getCourse: (courseId: string) => apiFetch<{ course: Course }>(`/api/courses/${encodeURIComponent(courseId)}`),
  createCourse: (body: {
    title: string;
    subtitle: string;
    subject: string;
    level: LevelTrack;
    category?: CourseCategory;
    shsProgramme?: ShsProgramme;
    durationWeeks: number;
    coverKey: Course['coverKey'];
    initialLessonTitle: string;
    initialLessonSummary: string;
    initialLessonContent: string;
  }) =>
    apiFetch<{ course: Course }>('/api/courses', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  addLesson: (
    courseId: string,
    moduleId: string,
    body: {
      title: string;
      type: Lesson['type'];
      durationMinutes: number;
      summary: string;
      content: string;
      assignmentPrompt?: string;
      quizQuestions?: QuizQuestion[];
    }
  ) =>
    apiFetch<{ lesson: Lesson; course: Course }>(
      `/api/courses/${encodeURIComponent(courseId)}/modules/${encodeURIComponent(moduleId)}/lessons`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  getEnrollments: () => apiFetch<{ enrollments: Enrollment[] }>('/api/enrollments', { cache: 'no-store' }),
  enrollInCourse: (courseId: string) =>
    apiFetch<{ enrollment: Enrollment }>('/api/enrollments', {
      method: 'POST',
      body: JSON.stringify({ courseId }),
    }),
  completeLesson: (courseId: string, lessonId: string) =>
    apiFetch<{ enrollment: Enrollment }>(`/api/enrollments/${encodeURIComponent(courseId)}/complete-lesson`, {
      method: 'POST',
      body: JSON.stringify({ lessonId }),
    }),
  saveNote: (courseId: string, lessonId: string, note: string) =>
    apiFetch<{ enrollment: Enrollment }>(`/api/enrollments/${encodeURIComponent(courseId)}/notes`, {
      method: 'PUT',
      body: JSON.stringify({ lessonId, note }),
    }),
  submitQuiz: (courseId: string, lessonId: string, answers: Record<string, number>) =>
    apiFetch<{
      score: number;
      total: number;
      percentage: number;
      passed: boolean;
      breakdown: {
        questionId: string;
        selectedIndex: number;
        correctIndex: number;
        isCorrect: boolean;
        explanation: string;
      }[];
      enrollment: Enrollment;
    }>(`/api/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/quiz`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    }),

  getAssignments: () => apiFetch<{ assignments: AssignmentSubmission[] }>('/api/assignments'),
  submitAssignment: (courseId: string, lessonId: string, submissionText: string) =>
    apiFetch<{ assignment: AssignmentSubmission; enrollment: Enrollment }>(
      `/api/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/assignment`,
      {
        method: 'POST',
        body: JSON.stringify({ submissionText }),
      }
    ),
  gradeAssignment: (assignmentId: string, grade: number, feedback: string) =>
    apiFetch<{ assignment: AssignmentSubmission }>(`/api/assignments/${encodeURIComponent(assignmentId)}/grade`, {
      method: 'PATCH',
      body: JSON.stringify({ grade, feedback }),
    }),

  getDiscussions: (courseId: string, lessonId: string) =>
    apiFetch<{ discussions: LessonDiscussion[] }>(
      `/api/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/discussions`
    ),
  postDiscussion: (courseId: string, lessonId: string, message: string) =>
    apiFetch<{ discussion: LessonDiscussion }>(
      `/api/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/discussions`,
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      }
    ),

  getLiveSessions: () => apiFetch<{ sessions: LiveSession[] }>('/api/live-sessions'),
  createLiveSession: (body: {
    title: string;
    subject: string;
    level: LevelTrack;
    scheduledDate: string;
    scheduledTime: string;
    durationMinutes: number;
    status: 'live' | 'scheduled';
    description: string;
  }) =>
    apiFetch<{ session: LiveSession }>('/api/live-sessions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateLiveSessionStatus: (sessionId: string, status: 'live' | 'scheduled' | 'recorded') =>
    apiFetch<{ session: LiveSession }>(`/api/live-sessions/${encodeURIComponent(sessionId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getLiveMessages: (sessionId: string) =>
    apiFetch<{ messages: LiveChatMessage[] }>(`/api/live-sessions/${encodeURIComponent(sessionId)}/messages`),
  postLiveMessage: (sessionId: string, text: string, kind: LiveChatMessage['kind']) =>
    apiFetch<{ message: LiveChatMessage }>(`/api/live-sessions/${encodeURIComponent(sessionId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text, kind }),
    }),

  submitAdmission: (body: {
    type: AdmissionType;
    applicantName: string;
    contactEmail?: string;
    contactPhone?: string;
    dateOfBirth?: string;
    gender?: string;
    gradeLevel?: string;
    schoolName?: string;
    location?: string;
    teacherGenderPreference?: string;
    subjectCount?: number;
    subjects?: string[];
    notes?: string;
  }) =>
    apiFetch<{ admission: AdmissionRequest }>('/api/admissions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getMyAdmissions: () => apiFetch<{ admissions: AdmissionRequest[] }>('/api/admissions/mine', { cache: 'no-store' }),
  getAllAdmissions: () => apiFetch<{ admissions: AdmissionRequest[] }>('/api/admissions', { cache: 'no-store' }),
  updateAdmission: (admissionId: string, status: AdmissionStatus, adminNote?: string) =>
    apiFetch<{ admission: AdmissionRequest }>(`/api/admissions/${encodeURIComponent(admissionId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNote }),
    }),

  getExamDates: (track?: string) => {
    const qs = track && track !== 'All' ? `?track=${encodeURIComponent(track)}` : '';
    return apiFetch<{ examDates: ExamDate[] }>(`/api/exam-dates${qs}`);
  },
  createExamDate: (body: {
    title: string;
    track: ExamDate['track'];
    examDate: string;
    notes?: string;
  }) =>
    apiFetch<{ examDate: ExamDate }>('/api/exam-dates', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateExamDate: (
    examId: string,
    body: { title?: string; track?: ExamDate['track']; examDate?: string; notes?: string }
  ) =>
    apiFetch<{ examDate: ExamDate }>(`/api/exam-dates/${encodeURIComponent(examId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  deleteExamDate: (examId: string) =>
    apiFetch<{ ok: boolean }>(`/api/exam-dates/${encodeURIComponent(examId)}`, {
      method: 'DELETE',
    }),

  getAdminStudents: () => apiFetch<{ students: PublicUser[] }>('/api/admin/students', { cache: 'no-store' }),
  getAdminRegistrationCentre: () =>
    apiFetch<AdminRegistrationCentreData>('/api/admin/registration-centre', {
      cache: 'no-store',
    }),
  createAdminStudent: (body: {
    name: string;
    email: string;
    phone?: string;
    parentContact?: string;
    dateOfBirth?: string;
    birthdayVisibility?: boolean;
    academicCategory?: string;
    gradeLevel: string;
    shsProgramme?: ShsProgramme;
    academicYear?: string;
    academicTerm?: string;
    selectedCourseIds?: string[];
    selectedSubjects?: string[];
    tuitionPackageId?: string;
    admissionStatus?: StudentAdmissionStatus;
  }) =>
    apiFetch<{
      student: PublicUser;
      studentCode: string;
      invitation: {
        inviteUrl: string;
        activationCode: string;
        expiresAt: string;
        emailSent: boolean;
      };
    }>('/api/admin/students', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAdminStudent: (
    studentId: string,
    body: {
      name?: string;
      phone?: string;
      parentContact?: string;
      dateOfBirth?: string;
      birthdayVisibility?: boolean;
      academicCategory?: string;
      gradeLevel?: string;
      shsProgramme?: ShsProgramme;
      academicYear?: string;
      academicTerm?: string;
      selectedCourseIds?: string[];
      selectedSubjects?: string[];
      tuitionPackageId?: string;
      admissionStatus?: StudentAdmissionStatus;
    }
  ) =>
    apiFetch<{ student: PublicUser }>(`/api/admin/students/${encodeURIComponent(studentId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  toggleStudentStatus: (studentId: string, body: { suspended: boolean; reason?: string }) =>
    apiFetch<{ student: PublicUser }>(`/api/admin/students/${encodeURIComponent(studentId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  issueStudentInvitation: (studentId: string) =>
    apiFetch<{
      student: PublicUser;
      invitation: {
        inviteUrl: string;
        activationCode: string;
        expiresAt: string;
        emailSent: boolean;
      };
    }>(`/api/admin/students/${encodeURIComponent(studentId)}/invite`, {
      method: 'POST',
    }),
  uploadStudentDocument: (body: {
    studentId: string;
    category?: string;
    originalName: string;
    mimeType: string;
    base64Data: string;
  }) =>
    apiFetch<{ document: SubmittedDocumentEntry }>('/api/admin/documents/student', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  markAdminNotificationRead: (notificationId: string) =>
    apiFetch<{ notification: AdminNotification }>(
      `/api/admin/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'POST' }
    ),
  markAllAdminNotificationsRead: () =>
    apiFetch<{ ok: boolean; updatedCount: number }>('/api/admin/notifications/read-all', {
      method: 'POST',
    }),
  updateStudentSubjectAccess: (
    studentId: string,
    body: {
      courseId: string;
      action: 'grant' | 'revoke';
      paymentReference?: string;
      amountGhs?: string;
      note?: string;
    }
  ) =>
    apiFetch<{ student: PublicUser }>(`/api/admin/students/${encodeURIComponent(studentId)}/access`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  updateTeacherSubjects: (teacherId: string, assignedSubjects: TeacherAssignedSubject[]) =>
    apiFetch<{ teacher: PublicUser }>(`/api/admin/teachers/${encodeURIComponent(teacherId)}/subjects`, {
      method: 'PUT',
      body: JSON.stringify({ assignedSubjects }),
    }),

  getMyPayments: () => apiFetch<{ payments: PaymentTransaction[] }>('/api/payments/mine', { cache: 'no-store' }),
  checkoutPackagePayment: (body: {
    packageId: string;
    paymentMethod: PaymentMethod;
    payerPhone: string;
    selectedElectives: string[];
    courseIds: string[];
    transactionRef?: string;
  }) =>
    apiFetch<{ payment: PaymentTransaction; user: PublicUser }>('/api/payments/checkout', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getAdminPayments: () => apiFetch<{ payments: PaymentTransaction[] }>('/api/admin/payments', { cache: 'no-store' }),
  approveAdminPayment: (paymentId: string, body?: { courseIds?: string[]; adminNote?: string }) =>
    apiFetch<{ payment: PaymentTransaction; student: PublicUser }>(
      `/api/admin/payments/${encodeURIComponent(paymentId)}/approve`,
      {
        method: 'POST',
        body: JSON.stringify(body || {}),
      }
    ),
  rejectAdminPayment: (paymentId: string, adminNote?: string) =>
    apiFetch<{ payment: PaymentTransaction }>(
      `/api/admin/payments/${encodeURIComponent(paymentId)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ adminNote }),
      }
    ),

  getAdminOverview: () =>
    apiFetch<{
      stats: {
        totalCourses: number;
        totalUsers: number;
        totalEnrollments: number;
        pendingAdmissions: number;
        pendingAssignments: number;
        liveSessionsCount: number;
      };
      students: PublicUser[];
      enrollments: Enrollment[];
    }>('/api/admin/overview', { cache: 'no-store' }),

  getRoutine: (track?: string) =>
    apiFetch<{ routineSlots: RoutineSlot[] }>(
      track ? `/api/routine?track=${encodeURIComponent(track)}` : '/api/routine'
    ),
  createRoutineSlot: (body: {
    day: RoutineDay;
    timeSlot: string;
    track: LevelTrack;
    subject: string;
    activityType: RoutineActivityType;
    title: string;
    lmsPath?: string;
    instructorName?: string;
  }) =>
    apiFetch<{ routineSlot: RoutineSlot }>('/api/routine', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteRoutineSlot: (slotId: string) =>
    apiFetch<{ ok: boolean }>(`/api/routine/${encodeURIComponent(slotId)}`, {
      method: 'DELETE',
    }),

  runAdminAiClassroomCommand: (body: { command: string; courseId?: string }) =>
    apiFetch<{
      summary: string;
      updatedLessons: {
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
      }[];
      updatedRoutineSlots?: RoutineSlot[];
      classrooms: VirtualClassroom[];
      reminders: LessonReminder[];
      recipientsNotified: number;
    }>('/api/admin/ai-classroom-command', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  runAdminAiClassroomVoice: (body: {
    audioBase64: string;
    mimeType: string;
    courseId?: string;
    autoExecute?: boolean;
  }) =>
    apiFetch<{
      transcript: string;
      executed: boolean;
      summary?: string;
      updatedLessons?: {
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
      }[];
      updatedRoutineSlots?: RoutineSlot[];
      classrooms?: VirtualClassroom[];
      reminders?: LessonReminder[];
      recipientsNotified?: number;
    }>('/api/admin/ai-classroom-voice', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  speakAdminAiSummary: (text: string) =>
    apiFetch<{ audioBase64: string; mimeType: string }>('/api/admin/ai-classroom-speak', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  getClassroomMediaStatus: () =>
    apiFetch<{ status: ClassroomMediaStatus }>('/api/classrooms/config-status', {
      cache: 'no-store',
    }),
  getVirtualClassrooms: () =>
    apiFetch<{ classrooms: VirtualClassroom[] }>('/api/classrooms', {
      cache: 'no-store',
    }),
  getVirtualClassroom: (classroomId: string) =>
    apiFetch<{ classroom: VirtualClassroom; isHost: boolean }>(`/api/classrooms/${encodeURIComponent(classroomId)}`, {
      cache: 'no-store',
    }),
  createVirtualClassroom: (body: {
    courseId: string;
    subjectName?: string;
    className?: string;
    category?: string;
    programme?: string;
    businessOption?: string;
    topic: string;
    description?: string;
    date: string;
    time: string;
    durationMinutes: number;
    reminderLeadMinutes: ReminderLeadMinutes;
    assignedTeacherIds?: string[];
    allowAudioOnly?: boolean;
  }) =>
    apiFetch<{ classroom: VirtualClassroom; reminder: LessonReminder; storageDurable?: boolean }>('/api/classrooms', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateVirtualClassroom: (
    classroomId: string,
    body: {
      courseId?: string;
      subjectName?: string;
      className?: string;
      category?: string;
      programme?: string;
      businessOption?: string;
      topic?: string;
      description?: string;
      date?: string;
      time?: string;
      durationMinutes?: number;
      reminderLeadMinutes?: ReminderLeadMinutes;
      assignedTeacherIds?: string[];
      allowAudioOnly?: boolean;
    }
  ) =>
    apiFetch<{ classroom: VirtualClassroom; reminder?: LessonReminder }>(
      `/api/classrooms/${encodeURIComponent(classroomId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),
  deleteVirtualClassroom: (classroomId: string) =>
    apiFetch<{ ok: boolean }>(`/api/classrooms/${encodeURIComponent(classroomId)}`, {
      method: 'DELETE',
    }),
  startVirtualClassroom: (classroomId: string) =>
    apiFetch<{ classroom: VirtualClassroom }>(`/api/classrooms/${encodeURIComponent(classroomId)}/start`, {
      method: 'POST',
    }),
  endVirtualClassroom: (classroomId: string) =>
    apiFetch<{ classroom: VirtualClassroom }>(`/api/classrooms/${encodeURIComponent(classroomId)}/end`, {
      method: 'POST',
    }),
  sendClassroomReminderNow: (classroomId: string) =>
    apiFetch<{ classroom: VirtualClassroom; reminder: LessonReminder; studentsNotified: number }>(
      `/api/classrooms/${encodeURIComponent(classroomId)}/send-reminder`,
      {
        method: 'POST',
      }
    ),
  joinVirtualClassroomToken: (classroomId: string, joinMode: ClassroomJoinMode) =>
    apiFetch<{
      mode: 'livekit' | 'builtin_webrtc';
      signalingTransport?: 'websocket' | 'http_relay';
      token?: string;
      wsUrl?: string;
      signalingPath?: string;
      httpSignalBasePath?: string;
      iceServers?: Array<{ urls: string | string[]; username?: string; credential?: string }>;
      roomName: string;
      classroom: VirtualClassroom;
      attendance: ClassroomAttendanceRecord;
    }>(`/api/classrooms/${encodeURIComponent(classroomId)}/token`, {
      method: 'POST',
      body: JSON.stringify({ joinMode }),
    }),
  joinClassroomHttpSignal: (classroomId: string, joinMode: ClassroomJoinMode) =>
    apiFetch<{ cursor: number; roomInit: Record<string, unknown> }>(
      `/api/classrooms/${encodeURIComponent(classroomId)}/signal/join`,
      {
        method: 'POST',
        body: JSON.stringify({ joinMode }),
      }
    ),
  sendClassroomHttpSignal: (classroomId: string, payload: Record<string, unknown>) =>
    apiFetch<{ ok: boolean }>(`/api/classrooms/${encodeURIComponent(classroomId)}/signal/send`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  pollClassroomHttpSignals: (classroomId: string, cursor: number) =>
    apiFetch<{ cursor: number; events: Record<string, unknown>[]; peerCount: number }>(
      `/api/classrooms/${encodeURIComponent(classroomId)}/signal/poll?cursor=${encodeURIComponent(String(cursor))}`
    ),
  leaveClassroomHttpSignal: (classroomId: string) =>
    apiFetch<{ ok: boolean }>(`/api/classrooms/${encodeURIComponent(classroomId)}/signal/leave`, {
      method: 'POST',
    }),
  leaveVirtualClassroom: (classroomId: string) =>
    apiFetch<{ ok: boolean; attendance?: ClassroomAttendanceRecord }>(
      `/api/classrooms/${encodeURIComponent(classroomId)}/leave`,
      {
        method: 'POST',
      }
    ),
  toggleClassroomHand: (classroomId: string, raised: boolean) =>
    apiFetch<{ classroom: VirtualClassroom }>(`/api/classrooms/${encodeURIComponent(classroomId)}/hand`, {
      method: 'POST',
      body: JSON.stringify({ raised }),
    }),
  moderateClassroom: (
    classroomId: string,
    body: {
      action:
        | 'mute'
        | 'unmute'
        | 'allow_speak'
        | 'mute_all'
        | 'disable_camera'
        | 'allow_camera'
        | 'admit'
        | 'lower_hand'
        | 'clear_hands'
        | 'remove';
      targetUserId?: string;
    }
  ) =>
    apiFetch<{ classroom: VirtualClassroom }>(`/api/classrooms/${encodeURIComponent(classroomId)}/moderate`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getClassroomAttendance: (classroomId: string) =>
    apiFetch<{
      attendance: ClassroomAttendanceRecord[];
      eligibleStudents?: Array<{
        id: string;
        name: string;
        email: string;
        gradeLevel: string;
        isAdmitted: boolean;
        isRemoved: boolean;
      }>;
    }>(`/api/classrooms/${encodeURIComponent(classroomId)}/attendance`),
  getClassroomMaterials: (classroomId: string) =>
    apiFetch<{ materials: ClassroomMaterial[] }>(`/api/classrooms/${encodeURIComponent(classroomId)}/materials`),
  uploadClassroomMaterial: (
    classroomId: string,
    body: {
      title: string;
      description?: string;
      kind: ClassroomMaterial['kind'];
      noteContent?: string;
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
    }
  ) =>
    apiFetch<{ material: ClassroomMaterial }>(`/api/classrooms/${encodeURIComponent(classroomId)}/materials`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteClassroomMaterial: (classroomId: string, materialId: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/classrooms/${encodeURIComponent(classroomId)}/materials/${encodeURIComponent(materialId)}`,
      { method: 'DELETE' }
    ),
  downloadClassroomMaterialBlob: async (
    classroomId: string,
    materialId: string,
    filename: string
  ): Promise<void> => {
    const headers = new Headers();
    headers.set('X-Requested-With', 'BHG-LMS');
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    }
    const res = await fetch(
      `/api/classrooms/${encodeURIComponent(classroomId)}/materials/${encodeURIComponent(materialId)}/download`,
      { headers, credentials: 'include', cache: 'no-store' }
    );
    if (!res.ok) {
      let msg = `Download failed (${res.status})`;
      try {
        const parsed = (await res.json()) as { error?: string };
        if (parsed?.error) msg = parsed.error;
      } catch {
        // ignore JSON parse error
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
  },
  getClassroomMessages: (classroomId: string) =>
    apiFetch<{ messages: ClassroomChatMessage[] }>(`/api/classrooms/${encodeURIComponent(classroomId)}/messages`),
  postClassroomMessage: (classroomId: string, text: string, kind: ClassroomChatMessage['kind'] = 'message') =>
    apiFetch<{ message: ClassroomChatMessage }>(`/api/classrooms/${encodeURIComponent(classroomId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text, kind }),
    }),
  getAdminClassroomsMonitor: () =>
    apiFetch<{
      mediaStatus: ClassroomMediaStatus;
      classrooms: Array<
        VirtualClassroom & {
          presentCount: number;
          activeParticipants: number;
          totalAttendanceCount: number;
          totalAttendanceRecords: number;
          materialsCount: number;
          messagesCount: number;
        }
      >;
      liveCount: number;
      scheduledCount: number;
      endedCount: number;
      recentAttendance: ClassroomAttendanceRecord[];
    }>('/api/admin/classrooms/monitor', {
      cache: 'no-store',
    }),

  getReminders: () =>
    apiFetch<{ reminders: LessonReminder[] }>('/api/reminders', {
      cache: 'no-store',
    }),
  markReminderRead: (reminderId: string) =>
    apiFetch<{ reminder: LessonReminder }>(`/api/reminders/${encodeURIComponent(reminderId)}/read`, {
      method: 'POST',
    }),
  deleteReminder: (reminderId: string) =>
    apiFetch<{ ok: boolean }>(`/api/reminders/${encodeURIComponent(reminderId)}`, {
      method: 'DELETE',
    }),

  initTeacherUploadSession: (email: string) =>
    apiFetch<{
      uploadSessionId: string;
      uploadToken: string;
      limits: {
        photoBytes: number;
        cvBytes: number;
        videoBytes: number;
        certificateBytes: number;
      };
    }>('/api/teacher-applications/upload-session', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  uploadTeacherFileChunked: async (params: {
    uploadToken: string;
    slot: 'photo' | 'cv' | 'video' | 'certificate';
    file: File;
    fileKey?: string;
    onProgress?: (percent: number) => void;
  }): Promise<{ receiptToken: string; asset: TeacherMediaAssetRef }> => {
    const CHUNK_BYTES = 1_200_000; // 1.2 MB binary (~1.6 MB base64 JSON, safe for Vercel 4.5 MB limit)
    const { uploadToken, slot, file, onProgress } = params;
    const fileKey =
      params.fileKey ||
      `${slot}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_BYTES));

    const readBlobAsBase64 = (blob: Blob): Promise<string> =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const commaIdx = result.indexOf(',');
          if (commaIdx === -1) {
            reject(new Error(`Unable to encode "${file.name}".`));
            return;
          }
          resolve(result.slice(commaIdx + 1));
        };
        reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
        reader.readAsDataURL(blob);
      });

    let lastRes:
      | { ok: true; completed: false; receivedChunk: number }
      | { ok: true; completed: true; receiptToken: string; asset: TeacherMediaAssetRef }
      | null = null;

    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
      const start = chunkIndex * CHUNK_BYTES;
      const end = Math.min(file.size, start + CHUNK_BYTES);
      const slice = file.slice(start, end);
      const base64Chunk = await readBlobAsBase64(slice);

      lastRes = await apiFetch<
        | { ok: true; completed: false; receivedChunk: number }
        | { ok: true; completed: true; receiptToken: string; asset: TeacherMediaAssetRef }
      >('/api/teacher-applications/upload-chunk', {
        method: 'POST',
        body: JSON.stringify({
          uploadToken,
          slot,
          fileKey,
          originalName: file.name,
          mimeType: file.type || '',
          chunkIndex,
          totalChunks,
          base64Chunk,
        }),
      });

      if (onProgress) {
        onProgress(Math.round(((chunkIndex + 1) / totalChunks) * 100));
      }
    }

    if (!lastRes || !lastRes.completed || !lastRes.receiptToken) {
      throw new Error(`Upload did not complete for "${file.name}". Please try again.`);
    }
    return { receiptToken: lastRes.receiptToken, asset: lastRes.asset };
  },

  submitTeacherApplication: (body: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    location: string;
    gender?: string;
    dateOfBirth?: string;
    birthdayVisibility?: boolean;
    highestQualification?: string;
    schoolOrInstitution: string;
    courseOfStudy?: string;
    professionalCertificates?: string;
    educationalLevels: LevelTrack[];
    classesTaught?: string[];
    subjectsTaught: TeacherAssignedSubject[];
    yearsExperience: number;
    experienceSummary?: string;
    qualifications?: string;
    uploadToken?: string;
    photoReceipt?: string;
    cvReceipt?: string;
    videoReceipt?: string;
    certificateReceipts?: string[];
    profilePhoto?: { originalName: string; mimeType: string; base64Data: string };
    cvDocument?: { originalName: string; mimeType: string; base64Data: string };
    introVideo?: { originalName: string; mimeType: string; base64Data: string };
    documents?: Array<{
      originalName: string;
      mimeType: string;
      base64Data: string;
    }>;
  }) =>
    apiFetch<{ token: string; user: PublicUser; application: TeacherApplication }>('/api/teacher-applications', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getMyTeacherApplication: () =>
    apiFetch<{ user: PublicUser | null; application: TeacherApplication | null }>('/api/teacher-applications/mine', {
      cache: 'no-store',
    }),

  respondTeacherApplicationInfo: (body: {
    applicantResponse: string;
    documents?: Array<{
      originalName: string;
      mimeType: string;
      base64Data: string;
    }>;
  }) =>
    apiFetch<{ application: TeacherApplication; user: PublicUser }>('/api/teacher-applications/mine/respond', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getTeacherMediaAccess: (appId: string, mediaId: string) =>
    apiFetch<{
      streamUrl: string;
      downloadUrl: string;
      mimeType: string;
      originalName: string;
      sizeBytes: number;
    }>(`/api/teacher-applications/${encodeURIComponent(appId)}/media/${encodeURIComponent(mediaId)}/access`, {
      cache: 'no-store',
    }),

  getAdminTeacherApplications: () =>
    apiFetch<{ applications: TeacherApplication[]; teachers: PublicUser[] }>('/api/admin/teacher-applications', {
      cache: 'no-store',
    }),

  reviewTeacherApplication: (
    appId: string,
    body: {
      action: 'verify_documents' | 'mark_under_review' | 'request_info' | 'approve' | 'reject' | 'mark_pending';
      documentsVerified?: boolean;
      infoRequestedNote?: string;
      adminNote?: string;
      assignedSubjects?: TeacherAssignedSubject[];
    }
  ) =>
    apiFetch<{ application: TeacherApplication; teacher: PublicUser }>(
      `/api/admin/teacher-applications/${encodeURIComponent(appId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  toggleTeacherSuspension: (teacherId: string, body: { suspended: boolean; reason?: string }) =>
    apiFetch<{ teacher: PublicUser }>(`/api/admin/teachers/${encodeURIComponent(teacherId)}/suspension`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  fetchProtectedDocumentBlob: async (downloadPath: string, inline = false): Promise<{ blob: Blob; contentType: string }> => {
    const headers = new Headers();
    headers.set('X-Requested-With', 'BHG-LMS');
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    }
    const separator = downloadPath.includes('?') ? '&' : '?';
    const url = inline ? `${downloadPath}${separator}inline=1` : downloadPath;
    const res = await fetch(url, { headers, credentials: 'include', cache: 'no-store' });
    if (!res.ok) {
      let msg = `Unable to open document (${res.status})`;
      try {
        const parsed = (await res.json()) as { error?: string };
        if (parsed?.error) msg = parsed.error;
      } catch {
        // ignore JSON parse failure
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    return {
      blob,
      contentType: res.headers.get('content-type') || blob.type || 'application/octet-stream',
    };
  },

  downloadProtectedDocument: async (downloadPath: string, filename: string): Promise<void> => {
    const { blob } = await api.fetchProtectedDocumentBlob(downloadPath, false);
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
  },

  downloadTeacherDocumentBlob: async (appId: string, docId: string, filename: string): Promise<void> => {
    await api.downloadProtectedDocument(
      `/api/teacher-applications/${encodeURIComponent(appId)}/documents/${encodeURIComponent(docId)}`,
      filename
    );
  },

  downloadTeacherMediaBlob: async (appId: string, mediaId: string, filename: string): Promise<void> => {
    await api.downloadProtectedDocument(
      `/api/teacher-applications/${encodeURIComponent(appId)}/media/${encodeURIComponent(mediaId)}`,
      filename
    );
  },

  getTeacherDashboard: () => apiFetch<TeacherDashboardData>('/api/teacher/dashboard'),

  generateTeacherQuestions: (body: {
    subjectName: string;
    level: LevelTrack;
    courseId: string;
    questionType: AiQuestionFormat;
    questionCount: number;
    difficulty: string;
    notesText: string;
    extraInstructions?: string;
    files: Array<{
      originalName: string;
      mimeType: string;
      base64Data: string;
    }>;
  }) =>
    apiFetch<{ result: AiQuestionSetResponse }>('/api/teacher/ai-generate-questions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getMeetingDirectory: () =>
    apiFetch<{
      people: MeetingDirectoryEntry[];
      counts: { teachers: number; students: number; admins: number };
    }>('/api/meetings/directory'),

  getIncomingCalls: () =>
    apiFetch<{ incomingCalls: IncomingCallSummary[]; liveInvitedCount: number }>('/api/meetings/incoming'),

  createMeeting: (body: {
    mode: 'instant' | 'scheduled';
    topic?: string;
    meetingPurpose?: string;
    description?: string;
    audiencePreset?: 'selected' | 'all_teachers' | 'all_students' | 'all_staff_and_students';
    invitedUserIds: string[];
    date?: string;
    time?: string;
    durationMinutes?: number;
    allowAudioOnly?: boolean;
  }) =>
    apiFetch<{ meeting: VirtualClassroom; reminder: LessonReminder }>('/api/meetings', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  inviteToMeeting: (meetingId: string, userIds: string[], ringNow = true) =>
    apiFetch<{ meeting: VirtualClassroom; addedCount: number }>(
      `/api/meetings/${encodeURIComponent(meetingId)}/invite`,
      {
        method: 'POST',
        body: JSON.stringify({ userIds, ringNow }),
      }
    ),

  ringMeetingParticipants: (meetingId: string, userIds?: string[]) =>
    apiFetch<{ meeting: VirtualClassroom; rungCount: number }>(
      `/api/meetings/${encodeURIComponent(meetingId)}/ring`,
      {
        method: 'POST',
        body: JSON.stringify({ userIds }),
      }
    ),

  respondToMeeting: (meetingId: string, response: 'accepted' | 'declined') =>
    apiFetch<{ meeting: VirtualClassroom; response: 'accepted' | 'declined' }>(
      `/api/meetings/${encodeURIComponent(meetingId)}/respond`,
      {
        method: 'POST',
        body: JSON.stringify({ response }),
      }
    ),

  // ============================================================================
  // Online Examination & Quiz Management System APIs
  // ============================================================================

  getManagedExams: () =>
    apiFetch<{
      exams: ManagedExamListItem[];
      permissions: TeacherExamPermissions;
      studentRoster: Array<{
        id: string;
        name: string;
        studentCode: string;
        email: string;
        gradeLevel: string;
        grantedCourseIds: string[];
      }>;
      availableClasses: string[];
      notifications: TeacherExamNotification[];
      unreadNotificationCount: number;
      serverNow: string;
    }>('/api/exams/manage', { cache: 'no-store' }),

  uploadExamQuestionImage: (body: { originalName: string; mimeType: string; base64Data: string }) =>
    apiFetch<{ image: ExamQuestionImageRef }>('/api/exams/upload-image', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  createOnlineExam: (body: {
    title: string;
    kind: ExamKind;
    subject: string;
    courseId?: string;
    level: LevelTrack;
    description: string;
    instructions: string;
    status: OnlineExamStatus;
    durationMinutes: number;
    startsAt: string;
    closesAt: string;
    passPercentage: number;
    allowStudentReview: boolean;
    shuffleQuestions: boolean;
    assignedClasses: string[];
    assignedStudentIds: string[];
    questions: ExamQuestion[];
  }) =>
    apiFetch<{ exam: ManagedExamListItem }>('/api/exams', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateOnlineExam: (
    examId: string,
    body: Partial<{
      title: string;
      kind: ExamKind;
      subject: string;
      courseId: string;
      level: LevelTrack;
      description: string;
      instructions: string;
      status: OnlineExamStatus;
      durationMinutes: number;
      startsAt: string;
      closesAt: string;
      passPercentage: number;
      allowStudentReview: boolean;
      shuffleQuestions: boolean;
      assignedClasses: string[];
      assignedStudentIds: string[];
      questions: ExamQuestion[];
    }>
  ) =>
    apiFetch<{ exam: ManagedExamListItem }>(`/api/exams/${encodeURIComponent(examId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteOnlineExam: (examId: string) =>
    apiFetch<{ ok: boolean }>(`/api/exams/${encodeURIComponent(examId)}`, {
      method: 'DELETE',
    }),

  getExamResults: (examId: string) =>
    apiFetch<{
      exam: OnlineExam;
      metrics: ExamSummaryMetrics;
      results: ExamResultRow[];
      assignedStudents: Array<{
        id: string;
        name: string;
        studentCode: string;
        email: string;
        gradeLevel: string;
        hasAttempted: boolean;
      }>;
    }>(`/api/exams/${encodeURIComponent(examId)}/results`, { cache: 'no-store' }),

  gradeExamAttempt: (
    examId: string,
    attemptId: string,
    grades: Record<string, { awardedMarks?: number; teacherFeedback?: string }>
  ) =>
    apiFetch<{ result: ExamResultRow; metrics: ExamSummaryMetrics }>(
      `/api/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/grade`,
      {
        method: 'PATCH',
        body: JSON.stringify({ grades }),
      }
    ),

  markExamNotificationsRead: (notificationId?: string) =>
    apiFetch<{ ok: boolean }>('/api/exams/notifications/read', {
      method: 'POST',
      body: JSON.stringify(notificationId ? { notificationId } : {}),
    }),

  getStudentAssignedExams: () =>
    apiFetch<{ exams: StudentAssignedExamItem[]; serverNow: string }>('/api/exams/student', {
      cache: 'no-store',
    }),

  getStudentExamInfo: (examId: string) =>
    apiFetch<{
      exam: Omit<OnlineExam, 'questions'> & { questionCount: number };
      attempt: ExamAttempt | null;
      remainingSeconds: number;
      serverNow: string;
    }>(`/api/exams/${encodeURIComponent(examId)}/student-info`, { cache: 'no-store' }),

  startStudentExam: (examId: string) =>
    apiFetch<StudentExamSessionPayload>(`/api/exams/${encodeURIComponent(examId)}/start`, {
      method: 'POST',
    }),

  autosaveExamAnswers: (
    examId: string,
    attemptId: string,
    answers: Record<
      string,
      { selectedOptionIndex?: number; booleanAnswer?: boolean; textAnswer?: string }
    >
  ) =>
    apiFetch<{
      autoSubmitted: boolean;
      attempt?: ExamAttempt;
      lastSavedAt?: string;
      remainingSeconds: number;
      serverNow: string;
    }>(`/api/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/save`, {
      method: 'PUT',
      body: JSON.stringify({ answers }),
    }),

  recordExamViolation: (
    examId: string,
    attemptId: string,
    body: { type: ExamViolationType; detail: string }
  ) =>
    apiFetch<{ violation: ExamSecurityViolation; violationCount: number }>(
      `/api/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/violation`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  submitStudentExam: (
    examId: string,
    attemptId: string,
    body: {
      answers: Record<
        string,
        { selectedOptionIndex?: number; booleanAnswer?: boolean; textAnswer?: string }
      >;
      autoSubmitted?: boolean;
      reason?: string;
    }
  ) =>
    apiFetch<{ attempt: ExamAttempt; allowStudentReview: boolean }>(
      `/api/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/submit`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  getExamAttemptReview: (examId: string, attemptId: string) =>
    apiFetch<{ exam: OnlineExam; attempt: ExamAttempt }>(
      `/api/exams/${encodeURIComponent(examId)}/attempts/${encodeURIComponent(attemptId)}/review`,
      { cache: 'no-store' }
    ),

  getAdminExamsOverview: () =>
    apiFetch<AdminExamsOverviewData>('/api/admin/exams/overview', { cache: 'no-store' }),

  updateTeacherExamPermissions: (
    teacherId: string,
    body: { canCreateExams: boolean; canPublishExams: boolean }
  ) =>
    apiFetch<{ teacherId: string; examPermissions: TeacherExamPermissions }>(
      `/api/admin/exams/teachers/${encodeURIComponent(teacherId)}/permissions`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  // ============================================================================
  // BHG Birthday Celebration & Community Birthday Wishes System APIs
  // ============================================================================

  getBirthdayFeed: () =>
    apiFetch<BirthdayFeedPayload>('/api/birthdays/feed', { cache: 'no-store' }),

  updateProfileBirthday: (body: { dateOfBirth?: string; birthdayVisibility?: boolean }) =>
    apiFetch<{ user: PublicUser; message: string }>('/api/profile/birthday', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  sendBirthdayWish: (celebrantUserId: string, message: string) =>
    apiFetch<{ wish: BirthdayWish; pendingApproval: boolean; message: string }>(
      `/api/birthdays/${encodeURIComponent(celebrantUserId)}/wishes`,
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      }
    ),

  deleteBirthdayWish: (wishId: string) =>
    apiFetch<{ ok: boolean }>(`/api/birthdays/wishes/${encodeURIComponent(wishId)}`, {
      method: 'DELETE',
    }),

  getAdminBirthdaysOverview: () =>
    apiFetch<AdminBirthdaysOverviewData>('/api/admin/birthdays/overview', {
      cache: 'no-store',
    }),

  updateAdminBirthdaySettings: (
    body: Partial<{
      enabled: boolean;
      animationsEnabled: boolean;
      wishesEnabled: boolean;
      requireWishApproval: boolean;
      bannerStyle: BirthdayBannerStyle;
      notificationsEnabled: boolean;
      upcomingWindowDays: number;
    }>
  ) =>
    apiFetch<{ settings: BirthdaySettings }>('/api/admin/birthdays/settings', {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  moderateAdminBirthdayWish: (wishId: string, status: BirthdayWishStatus) =>
    apiFetch<{ wish: BirthdayWish }>(
      `/api/admin/birthdays/wishes/${encodeURIComponent(wishId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    ),

  deleteAdminBirthdayWish: (wishId: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/birthdays/wishes/${encodeURIComponent(wishId)}`, {
      method: 'DELETE',
    }),

  // --- Teacher Morning Class Prompts & 12-Hour WhatsApp Alerts ---
  getTeacherClassPrompts: () =>
    apiFetch<TeacherMorningPromptsResponse>('/api/teacher/class-prompts', {
      cache: 'no-store',
    }),

  updateTeacherClassPromptPreferences: (body: {
    whatsappPhone?: string;
    whatsappEnabled?: boolean;
    portalPromptEnabled?: boolean;
  }) =>
    apiFetch<{ preferences: TeacherClassPromptPreferences; message: string }>(
      '/api/teacher/class-prompts/preferences',
      {
        method: 'PUT',
        body: JSON.stringify(body),
      }
    ),

  acknowledgeTeacherClassPrompt: (promptId: string) =>
    apiFetch<{ prompt: TeacherClassPromptRecord; message: string }>(
      `/api/teacher/class-prompts/${encodeURIComponent(promptId)}/acknowledge`,
      {
        method: 'POST',
      }
    ),

  sendTeacherClassPromptWhatsapp: (promptId: string) =>
    apiFetch<{
      prompt: TeacherClassPromptRecord;
      deliveredAutomatically: boolean;
      whatsappClickUrl?: string;
      message: string;
    }>(`/api/teacher/class-prompts/${encodeURIComponent(promptId)}/send-whatsapp`, {
      method: 'POST',
    }),

  getAdminTeacherClassPrompts: () =>
    apiFetch<AdminTeacherPromptsOverviewResponse>('/api/admin/teacher-class-prompts', {
      cache: 'no-store',
    }),

  dispatchDueTeacherClassPrompts: () =>
    apiFetch<{ processedCount: number; dispatchedWhatsappCount: number; message: string }>(
      '/api/admin/teacher-class-prompts/dispatch-due',
      {
        method: 'POST',
      }
    ),

  // ============================================================================
  // Student Enrollment, Teacher Assignment & Class Scheduling Management APIs
  // ============================================================================

  getAdminSchedulingOverview: () =>
    apiFetch<AdminSchedulingOverviewResponse>('/api/admin/scheduling/overview', {
      cache: 'no-store',
    }),

  approveStudentForEnrollment: (studentId: string) =>
    apiFetch<{ ok: boolean; studentId: string; admissionStatus: string }>(
      `/api/admin/scheduling/students/${encodeURIComponent(studentId)}/approve`,
      { method: 'POST' }
    ),

  updateStudentSubjectEnrollments: (studentId: string, subjectKeys: string[]) =>
    apiFetch<{
      enrollments: StudentSubjectEnrollment[];
      addedSubjects: string[];
      removedSubjects: string[];
    }>(`/api/admin/scheduling/students/${encodeURIComponent(studentId)}/enrollments`, {
      method: 'PUT',
      body: JSON.stringify({ subjectKeys }),
    }),

  addStudentSubjectEnrollment: (studentId: string, subjectKey: string) =>
    apiFetch<{ enrollment: StudentSubjectEnrollment }>(
      `/api/admin/scheduling/students/${encodeURIComponent(studentId)}/enrollments`,
      {
        method: 'POST',
        body: JSON.stringify({ subjectKey }),
      }
    ),

  removeStudentSubjectEnrollment: (studentId: string, enrollmentId: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/scheduling/students/${encodeURIComponent(studentId)}/enrollments/${encodeURIComponent(enrollmentId)}`,
      { method: 'DELETE' }
    ),

  createTeacherSubjectAssignment: (teacherId: string, subjectKey: string) =>
    apiFetch<{ assignment: TeacherSubjectAssignment }>('/api/admin/scheduling/teacher-assignments', {
      method: 'POST',
      body: JSON.stringify({ teacherId, subjectKey }),
    }),

  removeTeacherSubjectAssignment: (assignmentId: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/scheduling/teacher-assignments/${encodeURIComponent(assignmentId)}`,
      { method: 'DELETE' }
    ),

  checkClassScheduleConflicts: (body: {
    teacherId: string;
    level: LevelTrack;
    className: string;
    subjectKey: string;
    scheduledDate: string;
    startTime: string;
    endTime: string;
    meetingLink: string;
    excludeScheduleId?: string;
  }) =>
    apiFetch<{ hasConflict: boolean; conflicts: ScheduleConflictItem[] }>(
      '/api/admin/scheduling/schedules/check-conflicts',
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  createClassSchedule: (body: {
    subjectKey: string;
    className: string;
    title: string;
    description?: string;
    instructions?: string;
    teacherId: string;
    scheduledDate: string;
    startTime: string;
    endTime: string;
    meetingPlatform: ScheduleMeetingPlatform;
    meetingLink: string;
    allowTeacherNotes?: boolean;
  }) =>
    apiFetch<{
      schedule: ClassScheduleRecord & {
        enrolledStudentCount: number;
        enrolledStudents: Array<{ id: string; name: string; email: string; gradeLevel: string }>;
      };
      notifiedStudentsCount: number;
    }>('/api/admin/scheduling/schedules', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateClassSchedule: (
    scheduleId: string,
    body: Partial<{
      className: string;
      title: string;
      description: string;
      instructions: string;
      teacherId: string;
      scheduledDate: string;
      startTime: string;
      endTime: string;
      meetingPlatform: ScheduleMeetingPlatform;
      meetingLink: string;
      allowTeacherNotes: boolean;
      status: ClassScheduleStatus;
    }>
  ) =>
    apiFetch<{
      schedule: ClassScheduleRecord & {
        enrolledStudentCount: number;
        enrolledStudents: Array<{ id: string; name: string; email: string; gradeLevel: string }>;
      };
      teacherChanged: boolean;
      timingChanged: boolean;
    }>(`/api/admin/scheduling/schedules/${encodeURIComponent(scheduleId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  cancelClassSchedule: (scheduleId: string, reason: string) =>
    apiFetch<{ schedule: ClassScheduleRecord; notifiedStudentsCount: number }>(
      `/api/admin/scheduling/schedules/${encodeURIComponent(scheduleId)}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }
    ),

  resolveScheduleChangeRequest: (
    requestId: string,
    body: {
      decision: 'approved' | 'declined';
      adminResponseNote?: string;
      applyRequestedTime?: boolean;
    }
  ) =>
    apiFetch<{ changeRequest: ScheduleChangeRequest; schedule: ClassScheduleRecord | null }>(
      `/api/admin/scheduling/change-requests/${encodeURIComponent(requestId)}/resolve`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  getTeacherAssignedClasses: () =>
    apiFetch<TeacherAssignedClassesResponse>('/api/teacher/assigned-classes', {
      cache: 'no-store',
    }),

  updateTeacherAssignedClassNotes: (
    scheduleId: string,
    body: {
      teacherNotes?: string;
      instructions?: string;
      newAttachment?: { title: string; url?: string; note?: string };
      removeAttachmentId?: string;
    }
  ) =>
    apiFetch<{ schedule: TeacherAssignedClassItem }>(
      `/api/teacher/assigned-classes/${encodeURIComponent(scheduleId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  submitTeacherScheduleChangeRequest: (
    scheduleId: string,
    body: {
      requestedDate?: string;
      requestedStartTime?: string;
      requestedEndTime?: string;
      reason: string;
    }
  ) =>
    apiFetch<{ changeRequest: ScheduleChangeRequest }>(
      `/api/teacher/assigned-classes/${encodeURIComponent(scheduleId)}/change-request`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  getStudentMyAcademics: () =>
    apiFetch<StudentMyAcademicsResponse>('/api/student/my-academics', {
      cache: 'no-store',
    }),

  markScheduleNotificationRead: (notificationId: string) =>
    apiFetch<{ notification: ScheduleNotification }>(
      `/api/scheduling/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'POST' }
    ),

  markAllScheduleNotificationsRead: () =>
    apiFetch<{ ok: boolean; updated: number }>('/api/scheduling/notifications/read-all', {
      method: 'POST',
    }),

  // ============================================================================
  // Student & Teacher Approval, Subject Allocation & User Management System
  // ============================================================================

  getAdminUserManagementOverview: () =>
    apiFetch<AdminUserManagementOverviewResponse>('/api/admin/user-management/overview', {
      cache: 'no-store',
    }),

  updateStudentApprovalStatus: (
    studentId: string,
    body: { action: 'approve' | 'reject' | 'suspend' | 'reinstate'; reason?: string }
  ) =>
    apiFetch<{ student: ManagedStudentRecord }>(
      `/api/admin/user-management/students/${encodeURIComponent(studentId)}/status`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  editManagedStudent: (
    studentId: string,
    body: {
      name?: string;
      email?: string;
      phone?: string;
      parentContact?: string;
      gradeLevel?: string;
      shsProgramme?: ShsProgramme;
      dateOfBirth?: string;
      admissionStatus?: StudentAdmissionStatus;
      isSuspended?: boolean;
      tuitionPackageId?: string;
      packageStatus?: StudentPackageStatus;
      packageExpiresAt?: string;
      subjectKeys?: string[];
      editNote?: string;
    }
  ) =>
    apiFetch<{ student: ManagedStudentRecord; changedFields: string[] }>(
      `/api/admin/user-management/students/${encodeURIComponent(studentId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  updateStudentPackageAccess: (
    studentId: string,
    body: {
      packageId?: string;
      packageStatus: StudentPackageStatus;
      packageExpiresAt?: string;
      note?: string;
    }
  ) =>
    apiFetch<{ student: ManagedStudentRecord }>(
      `/api/admin/user-management/students/${encodeURIComponent(studentId)}/package`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  recordManualStudentPayment: (
    studentId: string,
    body: {
      amountGhs: number;
      paymentMethod: PaymentMethod;
      transactionRef?: string;
      paymentDate?: string;
      packageId?: string;
      payerPhone?: string;
      paymentNotes?: string;
      decision?: 'approve' | 'reject';
    }
  ) =>
    apiFetch<{ payment: PaymentTransaction; student: ManagedStudentRecord }>(
      `/api/admin/user-management/students/${encodeURIComponent(studentId)}/manual-payment`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  approveStudentSelectedSubjects: (studentId: string) =>
    apiFetch<{
      student: ManagedStudentRecord;
      addedSubjects: string[];
      unmatchedSubjects: string[];
    }>(
      `/api/admin/user-management/students/${encodeURIComponent(studentId)}/approve-selected-subjects`,
      {
        method: 'POST',
      }
    ),

  approveStandaloneAdmission: (admissionId: string) =>
    apiFetch<{ student: ManagedStudentRecord; temporaryPassword?: string }>(
      `/api/admin/user-management/admissions/${encodeURIComponent(admissionId)}/approve`,
      {
        method: 'POST',
      }
    ),

  updateTeacherVerificationStatus: (
    teacherId: string,
    body: { action: 'approve' | 'reject' | 'suspend' | 'reinstate'; reason?: string }
  ) =>
    apiFetch<{ teacher: ManagedTeacherRecord }>(
      `/api/admin/user-management/teachers/${encodeURIComponent(teacherId)}/status`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    ),

  editManagedTeacher: (
    teacherId: string,
    body: {
      name?: string;
      email?: string;
      phone?: string;
      schoolOrInstitution?: string;
      qualifications?: string;
      subjectSpecialization?: string;
      dateOfBirth?: string;
      teacherStatus?: TeacherVerificationStatus;
      isSuspended?: boolean;
      editNote?: string;
    }
  ) =>
    apiFetch<{ teacher: ManagedTeacherRecord; changedFields: string[] }>(
      `/api/admin/user-management/teachers/${encodeURIComponent(teacherId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),

  allocateTeacherSubjects: (
    teacherId: string,
    body: {
      subjectKeys: string[];
      notes?: string;
    }
  ) =>
    apiFetch<{ teacher: ManagedTeacherRecord }>(
      `/api/admin/user-management/teachers/${encodeURIComponent(teacherId)}/subjects`,
      {
        method: 'PUT',
        body: JSON.stringify(body),
      }
    ),
};






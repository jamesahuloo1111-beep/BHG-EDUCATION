import type {
  AdmissionRequest,
  AdmissionStatus,
  AdmissionType,
  AiQuestionFormat,
  AiQuestionSetResponse,
  AssignmentSubmission,
  Course,
  CourseCategory,
  Enrollment,
  ExamDate,
  Lesson,
  LessonDiscussion,
  LessonReminder,
  LevelTrack,
  LiveChatMessage,
  LiveSession,
  PaymentMethod,
  PaymentTransaction,
  PublicPasswordResetRequest,
  PublicUser,
  QuizQuestion,
  ReminderLeadMinutes,
  RoutineActivityType,
  RoutineDay,
  RoutineSlot,
  ScheduledZoomMeeting,
  ShsProgramme,
  TeacherApplication,
  TeacherAssignedSubject,
  TeacherDashboardData,
  ZoomConnectionStatus,
} from '../types/lms';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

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
    throw new Error(typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  if (rawText && !parsedOk) {
    throw new Error('Server returned an unexpected response format. Please refresh and try again.');
  }
  return data as T;
}

export const api = {
  getAdminStatus: () => apiFetch<{ configuredViaEnv: boolean; claimed: boolean }>('/api/auth/admin-status'),
  getMe: () => apiFetch<{ user: PublicUser }>('/api/auth/me'),
  register: (body: {
    name: string;
    email: string;
    password: string;
    gradeLevel: string;
    shsProgramme?: ShsProgramme;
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
  getAdminPasswordResets: () =>
    apiFetch<{ requests: PublicPasswordResetRequest[] }>('/api/admin/password-resets'),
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

  getEnrollments: () => apiFetch<{ enrollments: Enrollment[] }>('/api/enrollments'),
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
  getMyAdmissions: () => apiFetch<{ admissions: AdmissionRequest[] }>('/api/admissions/mine'),
  getAllAdmissions: () => apiFetch<{ admissions: AdmissionRequest[] }>('/api/admissions'),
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

  getAdminStudents: () => apiFetch<{ students: PublicUser[] }>('/api/admin/students'),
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

  getMyPayments: () => apiFetch<{ payments: PaymentTransaction[] }>('/api/payments/mine'),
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
  getAdminPayments: () => apiFetch<{ payments: PaymentTransaction[] }>('/api/admin/payments'),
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
    }>('/api/admin/overview'),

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

  runAdminAiZoomCommand: (body: { command: string; courseId?: string }) =>
    apiFetch<{
      summary: string;
      updatedLessons: {
        routineSlotId?: string;
        routineDay?: RoutineDay;
        courseId: string;
        courseTitle: string;
        subject: string;
        level: LevelTrack;
        lessonId: string;
        lessonTitle: string;
        zoomLink: string;
        zoomMeetingId: string;
        zoomPasscode: string;
        zoomScheduledAt: string;
      }[];
      updatedRoutineSlots?: RoutineSlot[];
      reminders: LessonReminder[];
      recipientsNotified: number;
    }>('/api/admin/ai-zoom-command', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  runAdminAiZoomVoice: (body: {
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
        courseId: string;
        courseTitle: string;
        subject: string;
        level: LevelTrack;
        lessonId: string;
        lessonTitle: string;
        zoomLink: string;
        zoomMeetingId: string;
        zoomPasscode: string;
        zoomScheduledAt: string;
      }[];
      updatedRoutineSlots?: RoutineSlot[];
      reminders?: LessonReminder[];
      recipientsNotified?: number;
    }>('/api/admin/ai-zoom-voice', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  speakAdminAiSummary: (text: string) =>
    apiFetch<{ audioBase64: string; mimeType: string }>('/api/admin/ai-zoom-speak', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  getZoomStatus: () => apiFetch<{ status: ZoomConnectionStatus }>('/api/zoom/status'),
  getZoomOAuthUrl: () => apiFetch<{ url: string }>('/api/zoom/oauth/url'),
  disconnectZoom: () =>
    apiFetch<{ status: ZoomConnectionStatus }>('/api/zoom/disconnect', {
      method: 'POST',
    }),
  getScheduledMeetings: () => apiFetch<{ meetings: ScheduledZoomMeeting[] }>('/api/zoom/meetings'),
  createScheduledMeeting: (body: {
    courseId: string;
    subjectName?: string;
    className?: string;
    category?: string;
    programme?: string;
    businessOption?: string;
    topic: string;
    date: string;
    time: string;
    durationMinutes: number;
    reminderLeadMinutes: ReminderLeadMinutes;
  }) =>
    apiFetch<{ meeting: ScheduledZoomMeeting; reminder: LessonReminder }>('/api/zoom/meetings', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateScheduledMeeting: (
    meetingId: string,
    body: {
      courseId: string;
      subjectName?: string;
      className?: string;
      category?: string;
      programme?: string;
      businessOption?: string;
      topic: string;
      date: string;
      time: string;
      durationMinutes: number;
      reminderLeadMinutes: ReminderLeadMinutes;
    }
  ) =>
    apiFetch<{ meeting: ScheduledZoomMeeting; reminder?: LessonReminder }>(
      `/api/zoom/meetings/${encodeURIComponent(meetingId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      }
    ),
  deleteScheduledMeeting: (meetingId: string) =>
    apiFetch<{ ok: boolean }>(`/api/zoom/meetings/${encodeURIComponent(meetingId)}`, {
      method: 'DELETE',
    }),
  sendMeetingReminderNow: (meetingId: string) =>
    apiFetch<{ meeting: ScheduledZoomMeeting; reminder: LessonReminder; studentsNotified: number }>(
      `/api/zoom/meetings/${encodeURIComponent(meetingId)}/send-reminder`,
      {
        method: 'POST',
      }
    ),

  getReminders: () => apiFetch<{ reminders: LessonReminder[] }>('/api/reminders'),
  markReminderRead: (reminderId: string) =>
    apiFetch<{ reminder: LessonReminder }>(`/api/reminders/${encodeURIComponent(reminderId)}/read`, {
      method: 'POST',
    }),
  deleteReminder: (reminderId: string) =>
    apiFetch<{ ok: boolean }>(`/api/reminders/${encodeURIComponent(reminderId)}`, {
      method: 'DELETE',
    }),

  submitTeacherApplication: (body: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    location: string;
    gender?: string;
    schoolOrInstitution: string;
    educationalLevels: LevelTrack[];
    subjectsTaught: TeacherAssignedSubject[];
    yearsExperience: number;
    experienceSummary: string;
    qualifications: string;
    documents: Array<{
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
    apiFetch<{ user: PublicUser | null; application: TeacherApplication | null }>('/api/teacher-applications/mine'),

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

  getAdminTeacherApplications: () =>
    apiFetch<{ applications: TeacherApplication[]; teachers: PublicUser[] }>('/api/admin/teacher-applications'),

  reviewTeacherApplication: (
    appId: string,
    body: {
      action: 'verify_documents' | 'request_info' | 'approve' | 'reject';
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

  downloadTeacherDocumentBlob: async (appId: string, docId: string, filename: string): Promise<void> => {
    const headers = new Headers();
    if (memoryToken) {
      headers.set('Authorization', `Bearer ${memoryToken}`);
    }
    const res = await fetch(
      `/api/teacher-applications/${encodeURIComponent(appId)}/documents/${encodeURIComponent(docId)}`,
      { headers }
    );
    if (!res.ok) {
      let msg = `Download failed (${res.status})`;
      try {
        const parsed = (await res.json()) as { error?: string };
        if (parsed?.error) msg = parsed.error;
      } catch {
        // ignore JSON parse failure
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
};


export type UserRole = 'student' | 'instructor' | 'admin';

export type LevelTrack = 'Upper Primary' | 'JHS / BECE' | 'SHS / WASSCE';

export type CourseCategory = 'core' | 'elective';

export type ShsProgramme = 'Science' | 'Business' | 'General Arts';

export type LessonType = 'video_lesson' | 'reading' | 'quiz' | 'assignment';

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex?: number;
  explanation?: string;
}

export interface StudySlide {
  title: string;
  keyPoint: string;
  workedExample?: string;
}

export interface Lesson {
  id: string;
  title: string;
  type: LessonType;
  durationMinutes: number;
  summary: string;
  contentMarkdown: string[];
  keyFormulas?: string[];
  slides?: StudySlide[];
  quizQuestions?: QuizQuestion[];
  assignmentPrompt?: string;
  isFreePreview?: boolean;
  isLocked?: boolean;
  classroomId?: string;
  classroomJoinPath?: string;
  classroomScheduledAt?: string;
}

export interface CourseModule {
  id: string;
  title: string;
  description: string;
  lessons: Lesson[];
}

export interface Course {
  id: string;
  title: string;
  subtitle: string;
  subject: string;
  subjectName?: string;
  level: LevelTrack;
  class?: string;
  category?: CourseCategory;
  programme?: string;
  shsProgramme?: ShsProgramme;
  subjectSubcategory?: string;
  instructorName: string;
  instructorCredential: string;
  durationWeeks: number;
  coverKey: 'math' | 'science' | 'campus' | 'virtual' | 'english' | 'computing';
  outcomes: string[];
  modules: CourseModule[];
  createdAt: string;
}

export interface PaymentAccessRecord {
  courseId: string;
  status: 'pending' | 'granted' | 'revoked';
  paymentReference?: string;
  amountGhs?: string;
  requestedAt?: string;
  grantedAt?: string;
  grantedBy?: string;
  note?: string;
}

export interface TeacherAssignedSubject {
  subjectName: string;
  level: LevelTrack;
  category: string;
  programme?: string;
  businessOption?: string;
  linkedCourseId: string;
}

export type TeacherVerificationStatus = 'Pending Verification' | 'Verified' | 'Rejected';

export type TeacherApplicationStatus =
  | 'Pending Review'
  | 'Under Review'
  | 'Approved'
  | 'Rejected'
  | 'Additional Information Required';

export type TeacherDocumentMimeType =
  | 'application/pdf'
  | 'application/msword'
  | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'video/mp4'
  | 'video/quicktime'
  | 'video/webm';

export interface TeacherDocumentRef {
  id: string;
  originalName: string;
  mimeType: TeacherDocumentMimeType;
  sizeBytes: number;
  uploadedAt: string;
  verified?: boolean;
  kind?: 'cv' | 'photo' | 'video' | 'certificate';
}

export interface TeacherMediaAssetRef {
  id: string;
  kind: 'cv' | 'photo' | 'video';
  originalName: string;
  mimeType: TeacherDocumentMimeType;
  sizeBytes: number;
  uploadedAt: string;
  verified?: boolean;
}

export interface TeacherApplication {
  id: string;
  referenceCode: string;
  userId: string;
  fullName: string;
  email: string;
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
  experienceSummary: string;
  qualifications: string;
  profilePhoto?: TeacherMediaAssetRef;
  cvDocument?: TeacherMediaAssetRef;
  introVideo?: TeacherMediaAssetRef;
  documents: TeacherDocumentRef[];
  status: TeacherVerificationStatus;
  applicationStatus?: TeacherApplicationStatus;
  documentsVerified: boolean;
  infoRequestedNote?: string;
  applicantResponse?: string;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type StudentAdmissionStatus =
  | 'pending_review'
  | 'approved'
  | 'enrolled'
  | 'waitlisted'
  | 'rejected'
  | 'suspended';

export type StudentPackageStatus =
  | 'not_registered'
  | 'pending'
  | 'active'
  | 'expired'
  | 'suspended';

export type StudentActivationStage =
  | 'pending_approval'
  | 'approved_awaiting_payment'
  | 'payment_verified_awaiting_subjects'
  | 'active'
  | 'rejected'
  | 'suspended';

export interface PublicUser {
  id: string;
  studentCode?: string;
  name: string;
  email: string;
  role: UserRole;
  gradeLevel: string;
  academicCategory?: string;
  academicYear?: string;
  academicTerm?: string;
  shsProgramme?: ShsProgramme;
  subjectSpecialization?: string;
  assignedSubjects?: TeacherAssignedSubject[];
  selectedSubjects?: string[];
  selectedCourseIds?: string[];
  tuitionPackageId?: string;
  tuitionPackageName?: string;
  packageStatus?: StudentPackageStatus;
  packageExpiresAt?: string;
  packageUpdatedAt?: string;
  admissionStatus?: StudentAdmissionStatus;
  activationStage?: StudentActivationStage;
  activationStageLabel?: string;
  activationStepNumber?: number;
  isAccountActive?: boolean;
  isPaymentVerified?: boolean;
  approvalRejectionReason?: string;
  approvedAt?: string;
  approvedBy?: string;
  registrationSource?: 'public_signup' | 'admin_manual' | 'teacher_application';
  requiresPasswordSetup?: boolean;
  invitationStatus?: 'none' | 'invited' | 'activated';
  invitedAt?: string;
  activatedAt?: string;
  teacherStatus?: TeacherVerificationStatus;
  isSuspended?: boolean;
  suspensionReason?: string;
  teacherApplicationId?: string;
  phone?: string;
  whatsappPhone?: string;
  parentContact?: string;
  dateOfBirth?: string;
  birthdayVisibility?: boolean;
  classPromptPreferences?: TeacherClassPromptPreferences;
  schoolOrInstitution?: string;
  qualifications?: string;
  grantedCourseIds: string[];
  subjectAccess: Record<string, PaymentAccessRecord>;
  examPermissions?: TeacherExamPermissions;
  createdAt: string;
}

export interface QuizAttemptSummary {
  score: number;
  total: number;
  percentage: number;
  attempts: number;
  lastAttemptAt: string;
}

export interface Enrollment {
  id: string;
  userId: string;
  courseId: string;
  enrolledAt: string;
  completedLessonIds: string[];
  quizScores: Record<string, QuizAttemptSummary>;
  notesByLesson: Record<string, string>;
  certificateId?: string;
  completedAt?: string;
}

export interface AssignmentSubmission {
  id: string;
  userId: string;
  userName: string;
  courseId: string;
  lessonId: string;
  courseTitle: string;
  lessonTitle: string;
  submissionText: string;
  submittedAt: string;
  status: 'submitted' | 'graded';
  grade?: number;
  feedback?: string;
  gradedAt?: string;
}

export interface LessonDiscussion {
  id: string;
  courseId: string;
  lessonId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  message: string;
  createdAt: string;
}

export interface LiveSession {
  id: string;
  title: string;
  subject: string;
  level: LevelTrack;
  instructorName: string;
  scheduledDate: string;
  scheduledTime: string;
  durationMinutes: number;
  status: 'live' | 'scheduled' | 'recorded';
  description: string;
  agenda: string[];
  replaySummary?: string;
}

export interface LiveChatMessage {
  id: string;
  sessionId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  kind: 'message' | 'question' | 'hand_raise';
  text: string;
  createdAt: string;
}

export type AdmissionType = 'bece' | 'home-tuition' | 'online-tuition';
export type AdmissionStatus = 'pending_review' | 'approved' | 'tutor_assigned' | 'enrolled';

export interface AdmissionRequest {
  id: string;
  referenceCode: string;
  type: AdmissionType;
  userId?: string;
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
  status: AdmissionStatus;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExamDate {
  id: string;
  title: string;
  track: LevelTrack | 'All Tracks';
  examDate: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type PaymentMethod =
  | 'MTN Mobile Money'
  | 'Telecel Cash'
  | 'AT Money'
  | 'Card / Bank Transfer'
  | 'Cash / Office Payment'
  | 'Other';
export type PaymentStatus = 'pending_verification' | 'verified' | 'rejected';

export interface PaymentTransaction {
  id: string;
  transactionRef: string;
  userId: string;
  userName: string;
  userEmail: string;
  packageId: string;
  packageName: string;
  priceGhs: number;
  billingCycle: string;
  paymentMethod: PaymentMethod;
  payerPhone: string;
  selectedElectives: string[];
  courseIds: string[];
  status: PaymentStatus;
  paymentSource?: 'online' | 'manual_admin';
  paymentDate?: string;
  recordedByAdminId?: string;
  recordedByAdminName?: string;
  paymentNotes?: string;
  adminNote?: string;
  createdAt: string;
  verifiedAt?: string;
  verifiedBy?: string;
}

export type RoutineDay = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';

export type RoutineActivityType =
  | 'LMS Lesson & Slides'
  | 'LMS Graded Quiz'
  | 'LMS Assignment'
  | 'Live Whiteboard Class'
  | 'LMS Past Paper Clinic';

export interface RoutineSlot {
  id: string;
  day: RoutineDay;
  timeSlot: string;
  track: LevelTrack;
  subject: string;
  activityType: RoutineActivityType;
  title: string;
  lmsPath: string;
  instructorName: string;
  classroomId?: string;
  classroomJoinPath?: string;
  classroomScheduledAt?: string;
}

export type ReminderLeadMinutes = 0 | 15 | 30 | 60;

export type ReminderDeliveryStatus = 'scheduled' | 'delivered';

export type VirtualClassroomStatus = 'scheduled' | 'live' | 'ended';

export type ClassroomJoinMode = 'video' | 'audio_only';

export type MeetingSessionKind = 'classroom' | 'meeting' | 'group_call';

export type MeetingInviteStatus = 'invited' | 'ringing' | 'accepted' | 'declined';

export interface MeetingParticipantSummary {
  id: string;
  name: string;
  role: UserRole;
  gradeLevel?: string;
}

export interface MeetingInviteResponse {
  status: MeetingInviteStatus;
  updatedAt: string;
}

export interface MeetingDirectoryEntry {
  id: string;
  name: string;
  role: UserRole;
  gradeLevel: string;
  subjectSpecialization?: string;
  teacherStatus?: TeacherVerificationStatus;
}

export interface IncomingCallSummary {
  meetingId: string;
  topic: string;
  meetingPurpose: string;
  sessionKind: MeetingSessionKind;
  callerUserId: string;
  callerName: string;
  invitedCount: number;
  allowAudioOnly: boolean;
  ringStartedAt: string;
  joinPath: string;
}

export interface VirtualClassroom {
  id: string;
  roomName: string;
  joinPath: string;
  sessionKind?: MeetingSessionKind;
  meetingPurpose?: string;
  invitedUserIds?: string[];
  invitedParticipantSummaries?: MeetingParticipantSummary[];
  inviteResponses?: Record<string, MeetingInviteResponse>;
  ringStartedAt?: string;
  courseId: string;
  courseTitle: string;
  subjectName: string;
  level: LevelTrack;
  className?: string;
  category?: string;
  programme?: string;
  businessOption?: string;
  topic: string;
  description?: string;
  date: string; // YYYY-MM-DD in Ghana GMT
  time: string; // HH:mm in Ghana GMT
  startTimeIso: string; // ISO UTC (= Ghana GMT)
  durationMinutes: number;
  maxParticipants: number;
  status: VirtualClassroomStatus;
  startedAt?: string;
  endedAt?: string;
  allowAudioOnly?: boolean;
  reminderLeadMinutes: ReminderLeadMinutes;
  remindAtIso: string;
  reminderStatus: ReminderDeliveryStatus;
  deliveredAt?: string;
  reminderId?: string;
  assignedTeacherIds: string[];
  teacherNames: string[];
  studentCount: number;
  teacherCount: number;
  recipientUserIds: string[];
  admittedStudentIds: string[];
  mutedParticipantIds: string[];
  cameraBlockedParticipantIds: string[];
  raisedHandParticipantIds: string[];
  removedParticipantIds: string[];
  createdByUserId: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClassroomAttendanceRecord {
  id: string;
  classroomId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  joinMode: ClassroomJoinMode;
  joinedAt: string;
  leftAt?: string;
  durationSeconds?: number;
  status: 'present' | 'left';
}

export interface ClassroomMaterial {
  id: string;
  classroomId: string;
  title: string;
  description?: string;
  kind: 'document' | 'presentation' | 'note';
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  storageFileName?: string;
  noteContent?: string;
  uploadedByUserId: string;
  uploadedByName: string;
  uploadedAt: string;
}

export interface ClassroomChatMessage {
  id: string;
  classroomId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  kind: 'message' | 'question' | 'hand_raise' | 'announcement';
  text: string;
  createdAt: string;
}

export interface ClassroomMediaStatus {
  configured: boolean;
  livekitConfigured: boolean;
  mode: 'livekit' | 'builtin_webrtc';
  wsUrlConfigured: boolean;
  maxParticipantsPerRoom: number;
  provider: 'livekit' | 'builtin_webrtc';
  signalingTransport?: 'websocket' | 'http_relay';
  message?: string;
}

export interface LessonReminder {
  id: string;
  classroomId?: string;
  classroomJoinPath?: string;
  routineSlotId?: string;
  routineDay?: RoutineDay;
  courseId: string;
  matchedCourseIds?: string[];
  courseTitle: string;
  subject: string;
  level: LevelTrack;
  className?: string;
  category?: string;
  programme?: string;
  businessOption?: string;
  lessonId: string;
  lessonTitle: string;
  scheduledTime: string;
  date?: string;
  time?: string;
  startTimeIso?: string;
  durationMinutes?: number;
  reminderLeadMinutes?: ReminderLeadMinutes;
  remindAtIso?: string;
  reminderStatus?: ReminderDeliveryStatus;
  deliveredAt?: string;
  recipientUserIds: string[];
  recipientEmails: string[];
  teacherNames: string[];
  studentCount: number;
  teacherCount: number;
  studentReminderMessage: string;
  teacherReminderMessage: string;
  readByUserIds: string[];
  createdBy: string;
  createdAt: string;
}

export type AiQuestionKind = 'multiple_choice' | 'theory';
export type AiQuestionFormat = 'multiple_choice' | 'theory' | 'mixed';

export interface AiGeneratedQuestion {
  id: string;
  kind: AiQuestionKind;
  prompt: string;
  options?: string[];
  correctIndex?: number;
  modelAnswer: string;
  explanation: string;
  marks: number;
}

export interface AiQuestionSetResponse {
  title: string;
  subjectName: string;
  level: LevelTrack;
  questionType: AiQuestionFormat;
  difficulty: string;
  sourceSummary: string;
  questions: AiGeneratedQuestion[];
}

export interface TeacherSubjectStudentsGroup {
  subjectName: string;
  level: LevelTrack;
  courseId: string;
  courseTitle: string;
  studentCount: number;
  students: Array<{
    id: string;
    name: string;
    gradeLevel: string;
  }>;
}

export interface TeacherDashboardData {
  assignedSubjects: TeacherAssignedSubject[];
  activeStudentsCount: number;
  studentsBySubject: TeacherSubjectStudentsGroup[];
  courses: Course[];
  liveSessions: LiveSession[];
  virtualClassrooms: VirtualClassroom[];
  routineSlots: RoutineSlot[];
  reminders: LessonReminder[];
  pendingAssignmentsCount: number;
}

export interface PublicPasswordResetRequest {
  id: string;
  userId: string;
  userName: string;
  email: string;
  role: 'student' | 'instructor';
  deliveryMode: 'email' | 'admin_assist';
  status: 'email_sent' | 'awaiting_admin_code' | 'code_issued' | 'used' | 'expired';
  expiresAt: string;
  createdAt: string;
  issuedByName?: string;
}

export type AdminNotificationType =
  | 'student_registered'
  | 'teacher_applied'
  | 'document_submitted'
  | 'package_requested'
  | 'admission_submitted'
  | 'student_manual_enrolled'
  | 'birthday_celebration'
  | 'teacher_assigned'
  | 'schedule_published'
  | 'schedule_updated'
  | 'schedule_cancelled'
  | 'schedule_change_requested';

export interface AdminNotification {
  id: string;
  type: AdminNotificationType;
  title: string;
  message: string;
  targetType: 'student' | 'teacher' | 'admission' | 'payment' | 'document' | 'birthday' | 'schedule';
  targetId: string;
  applicantName?: string;
  applicantEmail?: string;
  reviewed: boolean;
  reviewedAt?: string;
  reviewedBy?: string;
  createdAt: string;
}

export interface AdminAuditLog {
  id: string;
  adminUserId: string;
  adminName: string;
  action: string;
  targetType: 'student' | 'teacher' | 'admission' | 'payment' | 'document' | 'system' | 'schedule';
  targetId: string;
  targetLabel: string;
  details?: string;
  createdAt: string;
}

export interface SubmittedDocumentEntry {
  id: string;
  ownerType: 'teacher' | 'student';
  ownerUserId?: string;
  applicationId?: string;
  applicantName: string;
  applicantEmail: string;
  originalName: string;
  mimeType: TeacherDocumentMimeType;
  sizeBytes: number;
  uploadedAt: string;
  verified?: boolean;
  category?: string;
  downloadPath: string;
}

export interface RegisteredEmailEntry {
  id: string;
  email: string;
  name: string;
  accountType: 'Student' | 'Teacher' | 'Administrator' | 'Applicant';
  status: string;
  registeredAt: string;
  userId?: string;
  phone?: string;
  gradeOrRole?: string;
}

export interface AdminDashboardSummary {
  totalRegisteredStudents: number;
  totalRegisteredTeachers: number;
  pendingStudentApplications: number;
  pendingTeacherApplications: number;
  verifiedTeachers: number;
  totalRegisteredEmails: number;
  pendingPackageRequests: number;
  recentSubmissionsCount: number;
  unreadNotificationsCount: number;
}

export interface RecentRegistrationItem {
  id: string;
  kind: 'student_account' | 'teacher_application' | 'student_admission' | 'package_request';
  name: string;
  email: string;
  detail: string;
  status: string;
  createdAt: string;
  targetId: string;
}

export interface AdminRegistrationCentreData {
  summary: AdminDashboardSummary;
  students: PublicUser[];
  admissions: AdmissionRequest[];
  teacherApplications: TeacherApplication[];
  teachers: PublicUser[];
  payments: PaymentTransaction[];
  enrollments: Enrollment[];
  documents: SubmittedDocumentEntry[];
  emails: RegisteredEmailEntry[];
  recentRegistrations: RecentRegistrationItem[];
  notifications: AdminNotification[];
  auditLogs: AdminAuditLog[];
}

// ============================================================================
// Online Examination & Quiz Management System Types
// ============================================================================

export type ExamKind = 'examination' | 'quiz';
export type OnlineExamStatus = 'draft' | 'published' | 'closed';
export type ExamQuestionType = 'multiple_choice' | 'true_false' | 'fill_in_the_gap' | 'theory';

export type ExamViolationType =
  | 'tab_switch'
  | 'window_blur'
  | 'copy_attempt'
  | 'paste_attempt'
  | 'context_menu'
  | 'screenshot_shortcut'
  | 'print_attempt'
  | 'fullscreen_exit'
  | 'display_capture_attempt';

export interface TeacherExamPermissions {
  canCreateExams: boolean;
  canPublishExams: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ExamQuestionImageRef {
  id: string;
  originalName: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  sizeBytes: number;
  uploadedAt: string;
  caption?: string;
  /** Signed media URL returned by backend for authorized viewers */
  imageUrl?: string;
}

export interface StoredExamMediaAsset extends ExamQuestionImageRef {
  storageFileName: string;
  uploadedByUserId: string;
}

export interface ExamQuestion {
  id: string;
  type: ExamQuestionType;
  prompt: string;
  marks: number;
  image?: ExamQuestionImageRef;
  // Multiple-choice fields
  options?: string[];
  correctOptionIndex?: number;
  // True / False field
  correctBoolean?: boolean;
  // Fill-in-the-gap fields (one or more acceptable answers)
  acceptedAnswers?: string[];
  caseSensitive?: boolean;
  // Theory / grading reference fields (stripped for students during active exam)
  modelAnswer?: string;
  explanation?: string;
}

export interface OnlineExam {
  id: string;
  title: string;
  kind: ExamKind;
  subject: string;
  courseId?: string;
  level: LevelTrack;
  description: string;
  instructions: string;
  teacherId: string;
  teacherName: string;
  status: OnlineExamStatus;
  durationMinutes: number;
  startsAt: string; // ISO UTC
  closesAt: string; // ISO UTC
  passPercentage: number; // e.g., 50
  allowStudentReview: boolean;
  shuffleQuestions: boolean;
  assignedClasses: string[]; // e.g., ['JHS 1', 'JHS 2', 'JHS 3']
  assignedStudentIds: string[]; // explicit student IDs
  questions: ExamQuestion[];
  totalMarks: number;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
  closedAt?: string;
}

export interface ExamSecurityViolation {
  id: string;
  type: ExamViolationType;
  detail: string;
  occurredAt: string;
}

export interface ExamAnswerEntry {
  questionId: string;
  selectedOptionIndex?: number;
  booleanAnswer?: boolean;
  textAnswer?: string;
  autoMarked?: boolean;
  awardedMarks?: number;
  maxMarks: number;
  isCorrect?: boolean;
  teacherFeedback?: string;
}

export type ExamAttemptStatus = 'in_progress' | 'submitted' | 'auto_submitted' | 'graded';

export interface ExamAttempt {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  studentEmail: string;
  studentGradeLevel: string;
  status: ExamAttemptStatus;
  startedAt: string;
  expiresAt: string;
  submittedAt?: string;
  autoSubmittedReason?: string;
  questionOrder?: string[];
  answers: Record<string, ExamAnswerEntry>;
  objectiveMarksObtained: number;
  theoryMarksObtained: number;
  totalMarksObtained: number;
  totalMarksPossible: number;
  percentage: number;
  passed: boolean;
  awaitingTheoryGrading: boolean;
  violations: ExamSecurityViolation[];
  violationCount: number;
  teacherNotifiedAt?: string;
  lastSavedAt: string;
  gradedBy?: string;
  gradedAt?: string;
}

export interface TeacherExamNotification {
  id: string;
  teacherId: string;
  examId: string;
  examTitle: string;
  attemptId: string;
  studentName: string;
  studentCode: string;
  kind: 'submission' | 'security_violation';
  message: string;
  violationCount: number;
  createdAt: string;
  read: boolean;
}

export interface ExamSummaryMetrics {
  assignedStudentsCount: number;
  startedCount: number;
  submittedCount: number;
  awaitingTheoryCount: number;
  passedCount: number;
  failedCount: number;
  averagePercentage: number;
  totalViolations: number;
}

export interface ManagedExamListItem extends OnlineExam {
  metrics: ExamSummaryMetrics;
}

export interface StudentAssignedExamItem {
  exam: Omit<OnlineExam, 'questions'> & { questionCount: number };
  availability: 'upcoming' | 'available' | 'in_progress' | 'submitted' | 'closed' | 'missed';
  attempt: {
    id: string;
    status: ExamAttemptStatus;
    startedAt: string;
    expiresAt: string;
    submittedAt?: string;
    totalMarksObtained: number;
    totalMarksPossible: number;
    percentage: number;
    passed: boolean;
    awaitingTheoryGrading: boolean;
    violationCount: number;
  } | null;
}

export interface StudentExamSessionPayload {
  exam: OnlineExam; // Sanitized: NO answer keys!
  attempt: ExamAttempt;
  remainingSeconds: number;
  serverNow: string;
  autoSubmitted?: boolean;
}

export interface ExamResultRow {
  attemptId: string;
  examId: string;
  examTitle: string;
  subject: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  studentEmail: string;
  studentGradeLevel: string;
  status: ExamAttemptStatus;
  objectiveMarksObtained: number;
  theoryMarksObtained: number;
  totalMarksObtained: number;
  totalMarksPossible: number;
  percentage: number;
  passed: boolean;
  awaitingTheoryGrading: boolean;
  startedAt: string;
  submittedAt?: string;
  autoSubmittedReason?: string;
  violationCount: number;
  violations: ExamSecurityViolation[];
  answers: Record<string, ExamAnswerEntry>;
  gradedAt?: string;
  gradedBy?: string;
}

export interface AdminExamsOverviewData {
  summary: {
    totalExams: number;
    publishedExams: number;
    draftExams: number;
    closedExams: number;
    activeAttempts: number;
    submittedAttempts: number;
    pendingTheoryGrading: number;
    totalSecurityViolations: number;
  };
  exams: ManagedExamListItem[];
  recentResults: ExamResultRow[];
  teachers: Array<{
    id: string;
    name: string;
    email: string;
    teacherStatus?: TeacherVerificationStatus;
    isSuspended?: boolean;
    assignedSubjectsCount: number;
    examsCreatedCount: number;
    examPermissions: TeacherExamPermissions;
  }>;
}

// ============================================================================
// BHG Birthday Celebration & Community Birthday Wishes System
// ============================================================================

export type BirthdayBannerStyle =
  | 'royal_gold'
  | 'festive_confetti'
  | 'classic_navy'
  | 'warm_sunrise';

export type BirthdayWishStatus = 'approved' | 'pending' | 'hidden';

export interface BirthdaySettings {
  enabled: boolean;
  animationsEnabled: boolean;
  wishesEnabled: boolean;
  requireWishApproval: boolean;
  bannerStyle: BirthdayBannerStyle;
  notificationsEnabled: boolean;
  upcomingWindowDays: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface BirthdayWish {
  id: string;
  celebrantUserId: string;
  celebrantName: string;
  celebrantRole: 'Student' | 'Teacher';
  celebrationYear: number;
  senderUserId: string;
  senderName: string;
  senderRole: UserRole;
  senderRoleLabel: 'Student' | 'Teacher' | 'Administrator';
  message: string;
  status: BirthdayWishStatus;
  flaggedReason?: string;
  moderatedBy?: string;
  moderatedAt?: string;
  createdAt: string;
}

/**
 * Privacy-safe public representation of a birthday celebrant.
 * NEVER exposes complete date of birth or birth year.
 */
export interface BirthdayCelebrantPublic {
  userId: string;
  fullName: string;
  firstName: string;
  role: 'Student' | 'Teacher';
  roleDetail?: string;
  avatarUrl?: string;
  birthdayDisplayDate: string; // e.g. "December 12" (Month & Day ONLY)
  celebrationYear: number;
  wishesCount: number;
  approvedWishes: BirthdayWish[];
}

/**
 * Privacy-safe public representation of an upcoming birthday.
 * NEVER exposes complete date of birth or birth year.
 */
export interface UpcomingBirthdayItem {
  userId: string;
  fullName: string;
  firstName: string;
  role: 'Student' | 'Teacher';
  roleDetail?: string;
  avatarUrl?: string;
  birthdayDisplayDate: string; // e.g. "December 18" (Month & Day ONLY)
  daysRemaining: number;
}

export interface BirthdayFeedPayload {
  ghanaDate: string; // YYYY-MM-DD in Africa/Accra
  timeZone: 'Africa/Accra';
  settings: {
    enabled: boolean;
    animationsEnabled: boolean;
    wishesEnabled: boolean;
    requireWishApproval: boolean;
    bannerStyle: BirthdayBannerStyle;
    upcomingWindowDays: number;
  };
  celebrantsToday: BirthdayCelebrantPublic[];
  upcomingBirthdays: UpcomingBirthdayItem[];
}

export interface AdminBirthdaysOverviewData {
  ghanaDate: string;
  timeZone: 'Africa/Accra';
  settings: BirthdaySettings;
  summary: {
    celebrantsTodayCount: number;
    upcomingBirthdaysCount: number;
    totalWishes: number;
    pendingWishes: number;
    approvedWishes: number;
    hiddenWishes: number;
    profilesWithBirthdayCount: number;
    optedInProfilesCount: number;
    optedOutProfilesCount: number;
  };
  celebrantsToday: BirthdayCelebrantPublic[];
  upcomingBirthdays: UpcomingBirthdayItem[];
  wishes: BirthdayWish[];
}

// --- Teacher Morning Class Prompts & 12-Hour WhatsApp Alerts ---

export type TeacherClassPromptSource = 'virtual_classroom' | 'routine_slot' | 'live_session';

export type TeacherWhatsappDeliveryStatus =
  | 'scheduled'
  | 'sent'
  | 'ready_manual'
  | 'failed'
  | 'missing_phone'
  | 'disabled';

export interface TeacherClassPromptPreferences {
  whatsappEnabled: boolean;
  portalPromptEnabled: boolean;
  leadHours: number; // default 12 hours
  whatsappPhone?: string;
  updatedAt?: string;
}

export interface TeacherClassPromptRecord {
  id: string;
  dedupKey: string;
  teacherId: string;
  teacherName: string;
  teacherPhone?: string;
  sourceType: TeacherClassPromptSource;
  sourceId: string;
  subjectName: string;
  level: LevelTrack;
  className?: string;
  topic: string;
  occurrenceDate: string; // YYYY-MM-DD in Africa/Accra
  classTimeLabel: string; // e.g. "16:00 GMT"
  classStartIso: string;
  durationMinutes: number;
  joinPath: string;
  triggerAtIso: string; // classStartIso - leadHours (12h)
  leadHours: number;
  whatsappMessage: string;
  whatsappStatus: TeacherWhatsappDeliveryStatus;
  whatsappProvider?: 'meta_cloud' | 'twilio' | 'manual_link';
  whatsappSentAt?: string;
  whatsappMessageId?: string;
  whatsappError?: string;
  whatsappClickUrl?: string;
  acknowledgedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherUpcomingClassPreview {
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
  triggerAtIso: string;
}

export interface TeacherMorningPromptsResponse {
  ghanaDate: string; // YYYY-MM-DD
  ghanaTimeLabel: string; // e.g. "07:15 GMT"
  ghanaGreeting: 'Good morning' | 'Good afternoon' | 'Good evening';
  isMorningWindow: boolean;
  timeZone: 'Africa/Accra';
  leadHours: number;
  whatsappProviderConfigured: boolean;
  whatsappProviderName: 'Meta WhatsApp Cloud API' | 'Twilio WhatsApp' | 'WhatsApp Direct Link';
  preferences: TeacherClassPromptPreferences;
  todayPrompts: TeacherClassPromptRecord[];
  upcoming12hPrompts: TeacherClassPromptRecord[];
  nextUpcomingClasses: TeacherUpcomingClassPreview[];
  summary: {
    classesTodayCount: number;
    within12HoursCount: number;
    unacknowledgedCount: number;
    whatsappSentCount: number;
  };
}

export interface AdminTeacherPromptsOverviewResponse {
  ghanaDate: string;
  ghanaTimeLabel: string;
  timeZone: 'Africa/Accra';
  whatsappProviderConfigured: boolean;
  whatsappProviderName: 'Meta WhatsApp Cloud API' | 'Twilio WhatsApp' | 'WhatsApp Direct Link';
  summary: {
    totalActivePrompts: number;
    classesTodayCount: number;
    whatsappSentCount: number;
    awaitingManualCount: number;
    missingPhoneCount: number;
    acknowledgedCount: number;
  };
  prompts: TeacherClassPromptRecord[];
}

// ============================================================================
// Student Enrollment, Teacher Assignment & Class Scheduling Management System
// ============================================================================

export type ScheduleMeetingPlatform =
  | 'Google Meet'
  | 'Zoom'
  | 'Microsoft Teams'
  | 'B.H.G Virtual Classroom'
  | 'Other';

export type ClassScheduleStatus = 'draft' | 'published' | 'cancelled' | 'completed';

export interface StudentSubjectEnrollment {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentGradeLevel: string;
  subjectKey: string;
  subjectName: string;
  level: LevelTrack;
  category: string;
  programme?: string;
  businessOption?: string;
  linkedCourseId: string;
  status: 'active' | 'removed';
  assignedByAdminId: string;
  assignedByAdminName: string;
  assignedAt: string;
  updatedAt: string;
}

export interface TeacherSubjectAssignment {
  id: string;
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  subjectKey: string;
  subjectName: string;
  level: LevelTrack;
  category: string;
  programme?: string;
  businessOption?: string;
  linkedCourseId: string;
  isActive: boolean;
  assignedByAdminId: string;
  assignedByAdminName: string;
  assignedAt: string;
  updatedAt: string;
}

export interface ClassScheduleAttachment {
  id: string;
  title: string;
  url?: string;
  note?: string;
  addedByUserId: string;
  addedByName: string;
  addedAt: string;
}

export interface ClassScheduleRecord {
  id: string;
  level: LevelTrack;
  className: string;
  subjectKey: string;
  subjectName: string;
  category: string;
  programme?: string;
  businessOption?: string;
  linkedCourseId: string;
  title: string;
  description: string;
  instructions: string;
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  scheduledDate: string; // YYYY-MM-DD (Africa/Accra)
  startTime: string; // HH:mm (24h)
  endTime: string; // HH:mm (24h)
  startTimeIso: string;
  endTimeIso: string;
  meetingPlatform: ScheduleMeetingPlatform;
  meetingLink: string;
  status: ClassScheduleStatus;
  allowTeacherNotes: boolean;
  teacherNotes?: string;
  attachments: ClassScheduleAttachment[];
  cancellationReason?: string;
  cancelledAt?: string;
  previousTeacherIds?: string[];
  createdByAdminId: string;
  createdByAdminName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleConflictItem {
  kind: 'teacher' | 'class' | 'meeting';
  conflictingScheduleId: string;
  title: string;
  subjectName: string;
  className: string;
  teacherName: string;
  scheduledDate: string;
  startTime: string;
  endTime: string;
  reason: string;
}

export interface ScheduleChangeRequest {
  id: string;
  scheduleId: string;
  scheduleTitle: string;
  subjectName: string;
  className: string;
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  currentDate: string;
  currentStartTime: string;
  currentEndTime: string;
  requestedDate?: string;
  requestedStartTime?: string;
  requestedEndTime?: string;
  reason: string;
  status: 'pending' | 'approved' | 'declined';
  adminResponseNote?: string;
  resolvedByAdminName?: string;
  createdAt: string;
  resolvedAt?: string;
}

export type ScheduleNotificationType =
  | 'teacher_assigned'
  | 'teacher_changed'
  | 'teacher_removed'
  | 'lesson_scheduled'
  | 'lesson_rescheduled'
  | 'lesson_cancelled'
  | 'change_requested'
  | 'change_resolved'
  | 'enrollment_updated'
  | 'student_approved'
  | 'student_status_updated'
  | 'package_updated'
  | 'teacher_approved'
  | 'teacher_status_updated'
  | 'teacher_subjects_updated';

export interface ScheduleNotification {
  id: string;
  recipientUserId: string;
  recipientRole: 'admin' | 'instructor' | 'student';
  type: ScheduleNotificationType;
  title: string;
  message: string;
  scheduleId?: string;
  subjectKey?: string;
  subjectName?: string;
  read: boolean;
  createdAt: string;
}

export interface SchedulingCatalogSubject {
  subjectKey: string;
  subjectName: string;
  level: LevelTrack;
  category: string;
  programme?: string;
  businessOption?: string;
  linkedCourseId: string;
  sectionLabel: string;
}

export interface AdminSchedulingStudentRow {
  id: string;
  studentCode: string;
  name: string;
  email: string;
  phone?: string;
  gradeLevel: string;
  admissionStatus: string;
  isApproved: boolean;
  isSuspended: boolean;
  createdAt: string;
  enrollments: StudentSubjectEnrollment[];
}

export interface AdminSchedulingTeacherRow {
  id: string;
  name: string;
  email: string;
  phone?: string;
  teacherStatus: string;
  isVerified: boolean;
  isSuspended: boolean;
  subjectSpecialization?: string;
  authorizedSubjects: SchedulingCatalogSubject[];
  activeAssignments: TeacherSubjectAssignment[];
  assignedLessonsCount: number;
  upcomingLessonsCount: number;
}

export interface AdminSchedulingOverviewResponse {
  summary: {
    totalApprovedStudents: number;
    pendingStudentsCount: number;
    totalVerifiedTeachers: number;
    totalAvailableSubjects: number;
    totalStudentSubjectEnrollments: number;
    totalScheduledLessons: number;
    upcomingLessonsCount: number;
    teachersWithAssignedLessonsCount: number;
    lessonsRequiringTeacherCount: number;
    pendingChangeRequestsCount: number;
  };
  approvedStudents: AdminSchedulingStudentRow[];
  pendingStudents: AdminSchedulingStudentRow[];
  verifiedTeachers: AdminSchedulingTeacherRow[];
  catalogSubjects: SchedulingCatalogSubject[];
  studentEnrollments: StudentSubjectEnrollment[];
  teacherAssignments: TeacherSubjectAssignment[];
  schedules: Array<
    ClassScheduleRecord & {
      enrolledStudentCount: number;
      enrolledStudents: Array<{ id: string; name: string; email: string; gradeLevel: string }>;
    }
  >;
  changeRequests: ScheduleChangeRequest[];
  notifications: ScheduleNotification[];
}

export interface TeacherAssignedClassItem extends ClassScheduleRecord {
  enrolledStudentCount: number;
  enrolledStudents: Array<{
    id: string;
    studentCode: string;
    name: string;
    email: string;
    gradeLevel: string;
  }>;
  isUpcoming: boolean;
}

export interface TeacherAssignedClassesResponse {
  teacherId: string;
  teacherName: string;
  authorizedSubjects: SchedulingCatalogSubject[];
  activeSubjectAssignments: TeacherSubjectAssignment[];
  upcomingClasses: TeacherAssignedClassItem[];
  previousClasses: TeacherAssignedClassItem[];
  changeRequests: ScheduleChangeRequest[];
  notifications: ScheduleNotification[];
  unreadNotificationCount: number;
}

export interface StudentMySubjectItem {
  enrollmentId: string;
  subjectKey: string;
  subjectName: string;
  level: LevelTrack;
  category: string;
  programme?: string;
  businessOption?: string;
  linkedCourseId: string;
  assignedAt: string;
  assignedTeachers: Array<{ id: string; name: string; email: string }>;
  upcomingLessonsCount: number;
}

export interface StudentMyScheduleItem extends ClassScheduleRecord {
  isUpcoming: boolean;
}

export interface StudentMyAcademicsResponse {
  studentId: string;
  studentName: string;
  gradeLevel: string;
  isApproved: boolean;
  admissionStatus: StudentAdmissionStatus;
  packageStatus: StudentPackageStatus;
  activationStage: StudentActivationStage;
  activationStepNumber: number;
  activationStageLabel: string;
  isAccountActive: boolean;
  isPaymentVerified: boolean;
  blockingReason?: string;
  selectedSubjects: string[];
  tuitionPackageId?: string;
  tuitionPackageName?: string;
  packageExpiresAt?: string;
  payments: PaymentTransaction[];
  mySubjects: StudentMySubjectItem[];
  mySchedules: StudentMyScheduleItem[];
  upcomingSchedules: StudentMyScheduleItem[];
  pastSchedules: StudentMyScheduleItem[];
  notifications: ScheduleNotification[];
  unreadNotificationCount: number;
}

// ============================================================================
// Administrator Student & Teacher Approval, Subject Allocation & Live Stats
// ============================================================================

export type StudentApprovalCategory = 'pending' | 'approved' | 'rejected' | 'suspended';
export type TeacherVerificationCategory = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface AdminUserManagementLiveStats {
  students: {
    totalRegistered: number;
    totalPending: number;
    totalApproved: number;
    totalActive: number;
    awaitingPayment: number;
    awaitingSubjectAllocation: number;
    totalRejected: number;
    totalSuspended: number;
    totalActivePackage: number;
  };
  teachers: {
    totalRegistered: number;
    totalPendingApplications: number;
    totalApprovedVerified: number;
    totalRejected: number;
    totalSuspended: number;
    totalWithActiveAssignments: number;
  };
  academics: {
    totalSubjectsAllocated: number;
    totalVerifiedPayments: number;
    totalPendingPayments: number;
    totalScheduledLessons: number;
  };
}

export interface ManagedStudentRecord {
  id: string;
  studentCode: string;
  name: string;
  email: string;
  phone?: string;
  parentContact?: string;
  gradeLevel: string;
  academicCategory: LevelTrack;
  shsProgramme?: ShsProgramme;
  dateOfBirth?: string;
  applicationDate: string;
  admissionStatus: StudentAdmissionStatus;
  approvalCategory: StudentApprovalCategory;
  activationStage: StudentActivationStage;
  activationStageLabel: string;
  activationStepNumber: number;
  isAccountActive: boolean;
  isPaymentVerified: boolean;
  approvalRejectionReason?: string;
  suspensionReason?: string;
  approvedAt?: string;
  approvedBy?: string;
  isSuspended: boolean;
  packageStatus: StudentPackageStatus;
  tuitionPackageId?: string;
  tuitionPackageName?: string;
  packageExpiresAt?: string;
  packageUpdatedAt?: string;
  selectedSubjects: string[];
  assignedSubjects: StudentSubjectEnrollment[];
  paymentsCount: number;
  verifiedPaymentsCount: number;
  payments: PaymentTransaction[];
  latestPaymentRef?: string;
  latestPaymentStatus?: PaymentTransaction['status'];
  auditHistory: AdminAuditLog[];
}

export interface ManagedTeacherRecord {
  id: string;
  applicationId?: string;
  applicationReference?: string;
  name: string;
  email: string;
  phone?: string;
  location?: string;
  schoolOrInstitution?: string;
  qualifications?: string;
  highestQualification?: string;
  yearsExperience?: number;
  dateOfBirth?: string;
  subjectSpecialization?: string;
  createdAt: string;
  teacherStatus: TeacherVerificationStatus;
  applicationStatus?: TeacherApplicationStatus;
  verificationCategory: TeacherVerificationCategory;
  isSuspended: boolean;
  suspensionReason?: string;
  adminNote?: string;
  documentsVerified: boolean;
  profilePhoto?: TeacherMediaAssetRef;
  cvDocument?: TeacherMediaAssetRef;
  introVideo?: TeacherMediaAssetRef;
  documents: TeacherDocumentRef[];
  qualifiedSubjects: SchedulingCatalogSubject[];
  activeSubjectAssignments: TeacherSubjectAssignment[];
  assignedLessons: ClassScheduleRecord[];
  assignedLessonsCount: number;
  upcomingLessonsCount: number;
  availabilitySummary: string;
  auditHistory: AdminAuditLog[];
}

export interface AdminUserManagementOverviewResponse {
  stats: AdminUserManagementLiveStats;
  students: ManagedStudentRecord[];
  teachers: ManagedTeacherRecord[];
  standaloneAdmissions: AdmissionRequest[];
  catalogSubjects: SchedulingCatalogSubject[];
  packages: Array<{
    id: string;
    name: string;
    shortLabel: string;
    electivesCount: number;
    priceGhs: number;
    summary: string;
  }>;
  recentAuditLogs: AdminAuditLog[];
}






import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, Bell, BookOpen, Calendar, CheckCircle2, ChevronRight, Clock, FileText, Headphones, Lock, LogOut, Printer, Video } from 'lucide-react';
import { ExamCountdownWidget } from '../components/ExamCountdownWidget';
import { StudentExamsSection } from '../components/exams/StudentExamsSection';
import { TuitionPackagesPanel } from '../components/TuitionPackagesPanel';
import { WeeklyRoutinePanel } from '../components/WeeklyRoutinePanel';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { getCourseCategory, resolveUserTrack } from '../lib/packages';
import { formatGhanaDateTime } from '../lib/time';
import type {
  AdmissionRequest,
  AssignmentSubmission,
  BirthdayFeedPayload,
  Course,
  LessonReminder,
  PaymentTransaction,
  VirtualClassroom,
} from '../types/lms';
import { LogoIcon } from '../components/Layout';
import { BirthdayCelebrationBanner } from '../components/birthdays/BirthdayCelebrationBanner';
import { UpcomingBirthdaysSection } from '../components/birthdays/UpcomingBirthdaysSection';
import { BirthdayProfileCard } from '../components/birthdays/BirthdayProfileCard';
import { StudentSubjectsAndScheduleSection } from '../components/student/StudentSubjectsAndScheduleSection';
import { SectionErrorBoundary } from '../components/ErrorBoundary';

const ADMISSION_STATUS_LABELS: Record<AdmissionRequest['status'], string> = {
  pending_review: 'Under Review',
  approved: 'Approved',
  tutor_assigned: 'Tutor Assigned',
  enrolled: 'Enrolled',
};

export const StudentPortalPage: React.FC = () => {
  const { user, authLoading, sessionExpiredNotice, enrollments, logout, refreshMe } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  const [assignments, setAssignments] = useState<AssignmentSubmission[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionRequest[]>([]);
  const [myPayments, setMyPayments] = useState<PaymentTransaction[]>([]);
  const [virtualClassrooms, setVirtualClassrooms] = useState<VirtualClassroom[]>([]);
  const [reminders, setReminders] = useState<LessonReminder[]>([]);
  const [birthdayFeed, setBirthdayFeed] = useState<BirthdayFeedPayload | null>(null);
  const [certificateCourse, setCertificateCourse] = useState<{
    courseTitle: string;
    certificateId: string;
    completedAt: string;
  } | null>(null);

  const loadBirthdayFeed = async () => {
    try {
      const feed = await api.getBirthdayFeed();
      setBirthdayFeed(feed);
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    void loadBirthdayFeed();
  }, [user?.id]);

  useEffect(() => {
    api
      .getCourses()
      .then((res) => setCourses(Array.isArray(res?.courses) ? res.courses : []))
      .catch(() => {});
  }, [user?.id]);

  useEffect(() => {
    if (!user) return;
    refreshMe().catch(() => {});
    api
      .getAssignments()
      .then((res) => setAssignments(Array.isArray(res?.assignments) ? res.assignments : []))
      .catch(() => {});
    api
      .getMyAdmissions()
      .then((res) => setAdmissions(Array.isArray(res?.admissions) ? res.admissions : []))
      .catch(() => {});
    api
      .getVirtualClassrooms()
      .then((res) => setVirtualClassrooms(Array.isArray(res?.classrooms) ? res.classrooms : []))
      .catch(() => {});
    api
      .getReminders()
      .then((res) => setReminders(Array.isArray(res?.reminders) ? res.reminders : []))
      .catch(() => {});
    if (user.role === 'student') {
      api
        .getMyPayments()
        .then((res) => setMyPayments(Array.isArray(res?.payments) ? res.payments : []))
        .catch(() => {});
    }

    const pollId = window.setInterval(() => {
      api
        .getVirtualClassrooms()
        .then((res) => setVirtualClassrooms(Array.isArray(res?.classrooms) ? res.classrooms : []))
        .catch(() => {});
      api
        .getReminders()
        .then((res) => setReminders(Array.isArray(res?.reminders) ? res.reminders : []))
        .catch(() => {});
    }, 20_000);
    return () => window.clearInterval(pollId);
  }, [user?.id, user?.role]);

  const handleMarkReminderRead = async (reminderId: string) => {
    try {
      const res = await api.markReminderRead(reminderId);
      setReminders((prev) => prev.map((r) => (r.id === reminderId ? res.reminder : r)));
    } catch {
      // ignore non-critical mark read error
    }
  };

  if (authLoading) {
    return (
      <div className="pt-36 pb-24 px-6 min-h-[70vh] bg-brand-offwhite flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-navy/60">
            Restoring Student Portal Session...
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-5">
        <h1 className="font-serif text-4xl font-bold text-brand-navy">Student Learning Portal</h1>
        {sessionExpiredNotice && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            {sessionExpiredNotice}
          </div>
        )}
        <p className="text-brand-navy/70 text-sm leading-relaxed">
          Sign in to view your unlocked subjects, enrolled courses, quiz scores, tutor assignment feedback, certificates,
          and BECE or tuition application status.
        </p>
        <div className="flex items-center justify-center gap-4">
          <Link
            to="/login?tab=student&redirect=/portal"
            className="bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-sm font-semibold transition-colors"
          >
            Student Sign In / Register
          </Link>
          <Link
            to="/courses"
            className="border border-brand-navy/20 text-brand-navy px-5 py-3 rounded-lg text-sm font-semibold"
          >
            Browse Courses
          </Link>
        </div>
      </div>
    );
  }

  const safeEnrollments = Array.isArray(enrollments) ? enrollments : [];
  const courseMap = new Map<string, Course>(courses.map((c) => [c.id, c]));
  const totalLessonsDone = safeEnrollments.reduce(
    (acc, e) => acc + (Array.isArray(e?.completedLessonIds) ? e.completedLessonIds.length : 0),
    0
  );
  const quizEntries = safeEnrollments.flatMap((e) =>
    e?.quizScores && typeof e.quizScores === 'object' ? Object.values(e.quizScores) : []
  );
  const avgQuizPct =
    quizEntries.length > 0
      ? Math.round(quizEntries.reduce((acc, q) => acc + (Number(q?.percentage) || 0), 0) / quizEntries.length)
      : 0;
  const certificatesCount = safeEnrollments.filter((e) => Boolean(e?.certificateId)).length;
  const isStaff = user.role === 'admin' || user.role === 'instructor';
  const isStudentAccountActive = isStaff || Boolean(user.isAccountActive);

  const studentTrack = user.role === 'student' ? resolveUserTrack(user.gradeLevel) : null;
  const visibleCourses = studentTrack ? courses.filter((c) => c.level === studentTrack) : courses;

  return (
    <div className="pt-26 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-7xl mx-auto space-y-10">
        {/* Automatic Birthday Celebration Banner */}
        <div className="no-print">
          <SectionErrorBoundary sectionName="Birthday Celebration Banner" silent>
            <BirthdayCelebrationBanner
              feed={birthdayFeed}
              onRefreshFeed={loadBirthdayFeed}
              compact
            />
          </SectionErrorBoundary>
        </div>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-6 pb-6 border-b border-brand-navy/10 no-print">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold mb-1">
              {user.gradeLevel}
              {user.shsProgramme ? ` · ${user.shsProgramme}` : ''} · {user.email}
            </p>
            <h1 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
              Welcome, {user.name}
            </h1>
            {!isStaff && user.activationStageLabel && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border bg-white text-brand-navy border-brand-navy/15">
                {isStudentAccountActive ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                )}
                {user.activationStageLabel}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isStaff && (
              <Link
                to="/admin"
                className="border border-brand-gold text-brand-navy hover:bg-brand-gold hover:text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
              >
                Open Faculty Console
              </Link>
            )}
            <Link
              to="/meetings"
              className="border border-brand-gold text-brand-navy hover:bg-brand-gold hover:text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
            >
              Meetings &amp; Calls
            </Link>
            <Link
              to="/courses"
              className="bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
            >
              Explore Courses
            </Link>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy text-brand-navy px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>

        {/* Summary KPI Grid */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 no-print">
          {[
            {
              label: 'Unlocked Subjects',
              value: isStaff ? String(courses.length) : String(user.grantedCourseIds?.length || 0),
            },
            { label: 'Lessons Completed', value: String(totalLessonsDone) },
            { label: 'Average Quiz Score', value: quizEntries.length > 0 ? `${avgQuizPct}%` : '—' },
            { label: 'Certificates Earned', value: String(certificatesCount) },
          ].map((stat) => (
            <div key={stat.label} className="bg-white rounded-xl border border-brand-navy/10 p-6">
              <p className="text-xs text-brand-navy/60 font-medium mb-2">{stat.label}</p>
              <p className="font-serif text-3xl font-bold text-brand-navy tabular-nums">{stat.value}</p>
            </div>
          ))}
        </div>

        <SectionErrorBoundary sectionName="Examination Countdown">
          <ExamCountdownWidget trackFilter={studentTrack || undefined} />
        </SectionErrorBoundary>

        {/* Assigned Online Examinations & Quizzes */}
        {!isStaff && (
          <SectionErrorBoundary sectionName="Assigned Online Examinations">
            <StudentExamsSection />
          </SectionErrorBoundary>
        )}

        {/* Upcoming Scheduled B.H.G Virtual Classrooms (Ghana Time GMT) */}
        {isStudentAccountActive && virtualClassrooms.length > 0 && (
          <section className="bg-white rounded-xl border border-brand-navy/15 p-6 space-y-4 no-print">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Calendar className="w-5 h-5 text-brand-gold" />
                <div>
                  <h2 className="font-serif text-xl font-bold text-brand-navy">
                    Scheduled B.H.G Virtual Classrooms (Ghana Time GMT)
                  </h2>
                  <p className="text-xs text-brand-navy/65">
                    Live online lessons hosted directly inside B.H.G Virtual Classroom with video or low-bandwidth audio-only mode.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-brand-gold tabular-nums">
                {virtualClassrooms.length} Scheduled
              </span>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {virtualClassrooms.map((cls) => {
                const isMeeting = cls.sessionKind === 'meeting' || cls.sessionKind === 'group_call';
                const joinPath =
                  cls.joinPath ||
                  (isMeeting
                    ? `/meetings?room=${encodeURIComponent(cls.id)}`
                    : `/classroom?room=${encodeURIComponent(cls.id)}`);
                const audioJoinPath = `${joinPath}${joinPath.includes('?') ? '&' : '?'}mode=audio_only`;
                return (
                  <div
                    key={cls.id}
                    className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                          {isMeeting
                            ? cls.meetingPurpose || 'Group Video Call & Meeting'
                            : [cls.level, cls.className, cls.programme || cls.category, cls.businessOption]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                        <p className="text-xs font-semibold text-brand-navy/75 mt-0.5">{cls.subjectName}</p>
                        <p className="font-semibold text-sm text-brand-navy">{cls.topic}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                          cls.status === 'live'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : cls.status === 'ended'
                              ? 'bg-brand-navy/10 text-brand-navy/60'
                              : 'bg-brand-gold/15 text-brand-navy'
                        }`}
                      >
                        {cls.status === 'live' ? 'Live Now' : cls.status === 'ended' ? 'Ended' : 'Scheduled'}
                      </span>
                    </div>
                    <div className="text-xs text-brand-navy/80 space-y-0.5 tabular-nums">
                      <p className="font-semibold text-brand-navy">
                        {formatGhanaDateTime(cls.startTimeIso)} ({cls.durationMinutes} mins)
                      </p>
                      <p className="text-brand-navy/65">
                        {isMeeting ? 'Host' : 'Instructor'}: {cls.createdByName}
                        {cls.allowAudioOnly ? ' · Audio-only mode supported' : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      {cls.status !== 'ended' && (
                        <>
                          <Link
                            to={joinPath}
                            className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                          >
                            <Video className="w-3.5 h-3.5" /> {isMeeting ? 'Join Video Call' : 'Join Video Class'}
                          </Link>
                          {cls.allowAudioOnly && (
                            <Link
                              to={audioJoinPath}
                              className="inline-flex items-center gap-1.5 border border-brand-navy/25 hover:border-brand-navy bg-white text-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                            >
                              <Headphones className="w-3.5 h-3.5 text-brand-gold" /> Audio-Only
                            </Link>
                          )}
                        </>
                      )}
                      {cls.courseId && (
                        <Link
                          to={`/learn/${cls.courseId}`}
                          className="text-xs font-semibold text-brand-navy hover:text-brand-gold"
                        >
                          Open Subject Materials →
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Scheduled Live Virtual Classroom Reminders */}
        {isStudentAccountActive && reminders.length > 0 && (
          <section className="bg-white rounded-xl border border-brand-gold/40 p-6 space-y-4 no-print">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-brand-gold" />
                <div>
                  <h2 className="font-serif text-xl font-bold text-brand-navy">
                    Upcoming Live Classroom Reminders
                  </h2>
                  <p className="text-xs text-brand-navy/65">
                    B.H.G Virtual Classroom reminders and direct entry links for your unlocked subjects.
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-brand-gold tabular-nums">
                {reminders.filter((r) => !r.readByUserIds.includes(user.id)).length} Unread
              </span>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {reminders.map((rem) => {
                const isRead = rem.readByUserIds.includes(user.id);
                const classroomHref =
                  rem.classroomJoinPath ||
                  (rem.classroomId ? `/classroom?room=${encodeURIComponent(rem.classroomId)}` : '/classroom');
                const audioHref = `${classroomHref}${classroomHref.includes('?') ? '&' : '?'}mode=audio_only`;
                return (
                  <div
                    key={rem.id}
                    className={`p-4 rounded-xl border space-y-2.5 ${
                      isRead ? 'border-brand-navy/10 bg-brand-offwhite/60' : 'border-brand-gold bg-brand-offwhite'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                          {rem.routineDay ? `${rem.routineDay} Timetable · ` : ''}
                          {[rem.level, rem.className, rem.programme || rem.category, rem.subject]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        <p className="font-semibold text-sm text-brand-navy">{rem.lessonTitle}</p>
                        <p className="text-xs text-brand-navy/60">
                          {rem.courseTitle} · Tutor: {rem.teacherNames.join(', ')}
                        </p>
                      </div>
                      {!isRead && (
                        <button
                          type="button"
                          onClick={() => handleMarkReminderRead(rem.id)}
                          className="text-[11px] font-semibold text-brand-navy hover:text-brand-gold underline shrink-0"
                        >
                          Mark as Read
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-brand-navy/80 leading-relaxed">{rem.studentReminderMessage}</p>
                    <div className="text-xs font-mono text-brand-navy/70 tabular-nums space-y-0.5">
                      <p>Scheduled: {rem.scheduledTime}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      <Link
                        to={classroomHref}
                        className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <Video className="w-3.5 h-3.5" />{' '}
                        {classroomHref.startsWith('/meetings') ? 'Join Call / Meeting' : 'Join Classroom'}
                      </Link>
                      <Link
                        to={audioHref}
                        className="inline-flex items-center gap-1.5 border border-brand-navy/25 hover:border-brand-navy bg-white text-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <Headphones className="w-3.5 h-3.5 text-brand-gold" /> Audio-Only
                      </Link>
                      {rem.courseId && (
                        <Link
                          to={rem.courseId.startsWith('track-') ? '/courses' : `/learn/${rem.courseId}`}
                          className="text-xs font-semibold text-brand-navy hover:text-brand-gold"
                        >
                          Open Lesson Materials →
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* MY SUBJECTS & MY CLASS SCHEDULE (Admin-Enrolled Subjects & Published Lessons) */}
        {!isStaff && (
          <SectionErrorBoundary sectionName="My Subjects & Class Schedule">
            <StudentSubjectsAndScheduleSection />
          </SectionErrorBoundary>
        )}

        <SectionErrorBoundary sectionName="Weekly Learning Routine">
          <WeeklyRoutinePanel trackFilter={studentTrack || undefined} />
        </SectionErrorBoundary>

        {/* Printable Certificate Preview */}
        {certificateCourse && (
          <div className="bg-white rounded-2xl border-2 border-brand-gold p-10 text-center space-y-5 gold-shadow">
            <div className="flex justify-end gap-3 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 bg-brand-navy text-white px-4 py-2 rounded-lg text-xs font-semibold"
              >
                <Printer className="w-3.5 h-3.5" /> Print Certificate
              </button>
              <button
                type="button"
                onClick={() => setCertificateCourse(null)}
                className="border border-brand-navy/20 px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy"
              >
                Close
              </button>
            </div>
            <LogoIcon className="w-20 h-20 rounded-xl p-1 mx-auto" />
            <p className="text-xs font-semibold uppercase tracking-[0.3em] text-brand-gold">
              By His Grace Education Consult
            </p>
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
              Certificate of Academic Completion
            </h2>
            <p className="text-sm text-brand-navy/70">This certifies that</p>
            <p className="font-serif text-3xl italic font-bold text-brand-gold">{user.name}</p>
            <p className="text-sm text-brand-navy/80 max-w-xl mx-auto">
              has successfully completed all syllabus lessons and assessments for{' '}
              <strong className="text-brand-navy">{certificateCourse.courseTitle}</strong>.
            </p>
            <div className="pt-6 border-t border-brand-navy/10 flex flex-wrap items-center justify-between gap-6 text-xs text-brand-navy/70">
              <div className="text-left">
                <p className="font-serif font-bold text-sm text-brand-navy">James Nii Trebi Ahuloo</p>
                <p className="text-brand-gold font-semibold">Chief Executive Officer, B.H.G Education Consult</p>
              </div>
              <div className="flex flex-wrap gap-6 font-mono tabular-nums text-brand-navy/65">
                <span>Certificate ID: {certificateCourse.certificateId}</span>
                <span>Issued: {new Date(certificateCourse.completedAt).toLocaleDateString()}</span>
              </div>
            </div>
          </div>
        )}

        {/* Monthly Tuition Packages & Click-to-Pay (Students) */}
        {!isStaff && courses.length > 0 && (
          <section id="tuition-packages" className="space-y-6 no-print">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold mb-1">
                Monthly Packages &amp; Click-to-Pay
              </p>
              <h2 className="font-serif text-2xl font-bold text-brand-navy">
                Pay for Core &amp; Elective Subjects via Package
              </h2>
              <p className="text-xs text-brand-navy/65 mt-1">
                All student payments come with a monthly package—no separate individual subject fees. Click any package
                below to receive a Mobile Money payment prompt on your phone.
              </p>
            </div>

            <SectionErrorBoundary sectionName="Monthly Tuition Packages">
              <TuitionPackagesPanel
                courses={visibleCourses}
                onPaymentComplete={(payment) => setMyPayments((prev) => [payment, ...prev])}
              />
            </SectionErrorBoundary>

            {myPayments.length > 0 && (
              <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-3">
                <h3 className="font-serif text-lg font-bold text-brand-navy">Recent Package Payment Prompts</h3>
                <div className="divide-y divide-brand-navy/10">
                  {myPayments.map((p) => (
                    <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div>
                        <p className="font-semibold text-sm text-brand-navy">
                          {p.packageName} · <span className="tabular-nums">GHS {p.priceGhs}/mo</span>
                        </p>
                        <p className="font-mono text-brand-navy/60 tabular-nums mt-0.5">
                          Ref: {p.transactionRef} · {p.paymentMethod} ({p.payerPhone})
                        </p>
                      </div>
                      <span
                        className={`font-semibold ${
                          p.status === 'verified'
                            ? 'text-emerald-700'
                            : p.status === 'rejected'
                              ? 'text-red-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {p.status === 'verified'
                          ? 'Verified & Unlocked'
                          : p.status === 'rejected'
                            ? 'Declined'
                            : 'Pending Admin Approval'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Subject Access & Package Status (Students) */}
        {!isStaff && visibleCourses.length > 0 && (
          <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4 no-print">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-serif text-xl font-bold text-brand-navy">
                  {studentTrack} Subject Access &amp; Package Status
                </h2>
                <p className="text-xs text-brand-navy/65">
                  Your portal shows only Core &amp; Elective subjects for your registered {studentTrack} track. Subjects
                  included in your approved monthly package unlock automatically.
                </p>
              </div>
              <span className="text-xs text-brand-navy/65 tabular-nums">
                Office Contact: 0205103678 / 0555284520
              </span>
            </div>

            <div className="divide-y divide-brand-navy/10">
              {visibleCourses.map((c) => {
                const granted = isStudentAccountActive && Boolean(user.grantedCourseIds?.includes(c.id));
                const rec = user.subjectAccess?.[c.id];
                const isPending = !granted && rec?.status === 'pending';
                const cat = getCourseCategory(c);

                return (
                  <div key={c.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-brand-gold font-medium">
                        {c.level} ·{' '}
                        {cat === 'core' ? 'Core Subject' : c.shsProgramme ? `Elective (${c.shsProgramme})` : 'Elective'}{' '}
                        · {c.subject}
                      </p>
                      <p className="font-semibold text-sm text-brand-navy">{c.title}</p>
                      {rec?.paymentReference && (
                        <p className="text-xs text-brand-navy/60 font-mono tabular-nums mt-0.5">
                          Package Ref: {rec.paymentReference}
                          {rec.note ? ` · ${rec.note}` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      {granted ? (
                        <Link
                          to={`/learn/${c.id}`}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-brand-gold"
                        >
                          <CheckCircle2 className="w-4 h-4" /> Access Granted · Open Course
                        </Link>
                      ) : !isStudentAccountActive ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                          <Lock className="w-3.5 h-3.5" /> {user.activationStageLabel || 'Account Not Activated'}
                        </span>
                      ) : isPending ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                          <Clock className="w-4 h-4" /> Package Pending Approval
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                          <Lock className="w-3.5 h-3.5" /> Not Allocated to Your Account
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Enrolled Courses */}
        <section className="space-y-4 no-print">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-bold text-brand-navy flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-brand-gold" /> My Enrolled Courses
            </h2>
            <Link to="/classroom" className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-gold">
              <Video className="w-4 h-4" /> Go to Live Classroom
            </Link>
          </div>

          {safeEnrollments.length === 0 ? (
            <div className="bg-white rounded-xl border border-brand-navy/10 p-10 text-center">
              <p className="text-sm text-brand-navy/70 mb-4">
                You have not enrolled in any unlocked courses yet. Select an online monthly tuition plan above or explore
                free previews in the catalog.
              </p>
              <Link
                to="/courses"
                className="inline-block bg-brand-navy text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-brand-gold transition-colors"
              >
                Browse Course Catalog
              </Link>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {safeEnrollments.map((enr) => {
                const c = courseMap.get(enr.courseId);
                if (!c) return null;
                const modules = Array.isArray(c.modules) ? c.modules : [];
                const total = modules.reduce((acc, m) => acc + (Array.isArray(m?.lessons) ? m.lessons.length : 0), 0);
                const done = Array.isArray(enr.completedLessonIds) ? enr.completedLessonIds.length : 0;
                const pct = total > 0 ? Math.round((done / total) * 100) : 0;

                return (
                  <div key={enr.id} className="bg-white rounded-xl border border-brand-navy/10 p-6 flex flex-col gap-4">
                    <div>
                      <p className="text-xs text-brand-gold font-medium mb-1">
                        {c.level} · {c.subject}
                      </p>
                      <h3 className="font-serif text-xl font-bold text-brand-navy">{c.title}</h3>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-semibold text-brand-navy tabular-nums">
                        <span>
                          {done} of {total} lessons
                        </span>
                        <span className="text-brand-gold">{pct}%</span>
                      </div>
                      <div className="h-2 bg-brand-navy/10 rounded-full overflow-hidden">
                        <div className="h-full bg-brand-gold" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-brand-navy/10 flex items-center justify-between gap-3 mt-auto">
                      <Link
                        to={`/learn/${c.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                      >
                        Resume Course <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                      {enr.certificateId && (
                        <button
                          type="button"
                          onClick={() =>
                            setCertificateCourse({
                              courseTitle: c.title,
                              certificateId: enr.certificateId!,
                              completedAt: enr.completedAt || enr.enrolledAt,
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-gold hover:underline"
                        >
                          <Award className="w-3.5 h-3.5" /> Certificate
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Assignments & Admissions Grid */}
        <div className="grid lg:grid-cols-2 gap-8 no-print">
          <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
            <h2 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
              <FileText className="w-5 h-5 text-brand-gold" /> Assignment Submissions
            </h2>
            {assignments.length === 0 ? (
              <p className="text-sm text-brand-navy/65">
                No written assignments submitted yet. Assignment lessons inside your courses will appear here with tutor
                grades and feedback.
              </p>
            ) : (
              <div className="divide-y divide-brand-navy/10">
                {assignments.map((a) => (
                  <div key={a.id} className="py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-semibold text-sm text-brand-navy">{a.lessonTitle}</p>
                      <span className="font-mono text-xs font-semibold text-brand-gold tabular-nums">
                        {a.status === 'graded' ? `${a.grade}/100` : 'Awaiting Grade'}
                      </span>
                    </div>
                    <p className="text-xs text-brand-navy/60">{a.courseTitle}</p>
                    {a.feedback && <p className="text-xs text-brand-navy/80 pt-1">Feedback: {a.feedback}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
            <h2 className="font-serif text-xl font-bold text-brand-navy">Admissions & Tuition Requests</h2>
            {admissions.length === 0 ? (
              <div className="space-y-3">
                <p className="text-sm text-brand-navy/65">
                  No BECE registration, Home Tuition, or Online Tuition applications linked to your account yet.
                </p>
                <div className="flex flex-wrap gap-3 text-xs font-semibold">
                  <Link to="/service/bece" className="text-brand-gold hover:underline">
                    BECE Registration
                  </Link>
                  <Link to="/service/home-tuition" className="text-brand-gold hover:underline">
                    Home Tuition
                  </Link>
                  <Link to="/service/online-tuition" className="text-brand-gold hover:underline">
                    Online Admission
                  </Link>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-brand-navy/10">
                {admissions.map((adm) => (
                  <div key={adm.id} className="py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-xs font-semibold text-brand-navy tabular-nums">
                        {adm.referenceCode}
                      </span>
                      <span className="text-xs font-semibold text-brand-gold">
                        {ADMISSION_STATUS_LABELS[adm.status]}
                      </span>
                    </div>
                    <p className="text-xs text-brand-navy/65 capitalize">
                      {adm.type.replace('-', ' ')} · {adm.applicantName}
                    </p>
                    {adm.adminNote && <p className="text-xs text-brand-navy/80">Admin Note: {adm.adminNote}</p>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Community Birthdays & Personal Birthday Privacy Controls */}
        <div className="space-y-6 no-print">
          <SectionErrorBoundary sectionName="Upcoming Birthdays" silent>
            <UpcomingBirthdaysSection feed={birthdayFeed} compact />
          </SectionErrorBoundary>
          <SectionErrorBoundary sectionName="Birthday Preferences">
            <BirthdayProfileCard onUpdated={loadBirthdayFeed} />
          </SectionErrorBoundary>
        </div>
      </div>
    </div>
  );
};

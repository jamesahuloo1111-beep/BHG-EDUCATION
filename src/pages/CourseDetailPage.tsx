import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  CreditCard,
  FileText,
  HelpCircle,
  Lock,
  PlayCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { Course, Lesson } from '../types/lms';
import { CourseCoverVisual } from '../components/CourseCoverVisual';
import { ExamCountdownWidget } from '../components/ExamCountdownWidget';

export const CourseDetailPage: React.FC = () => {
  const { courseId } = useParams<{ courseId: string }>();
  const navigate = useNavigate();
  const { user, enrollments, enrollInCourse } = useAuth();

  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [enrolling, setEnrolling] = useState(false);
  const [previewLesson, setPreviewLesson] = useState<Lesson | null>(null);

  const grantedKey = user?.grantedCourseIds?.join(',') || '';

  useEffect(() => {
    if (!courseId) return;
    let active = true;
    setLoading(true);
    api
      .getCourse(courseId)
      .then((res) => {
        if (active) {
          setCourse(res.course);
          const firstPreview =
            res.course.modules.flatMap((m) => m.lessons).find((l) => l.isFreePreview) ||
            res.course.modules[0]?.lessons[0] ||
            null;
          setPreviewLesson(firstPreview);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load course.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [courseId, user?.id, grantedKey]);

  if (loading) {
    return (
      <div className="pt-32 pb-20 px-6 max-w-6xl mx-auto">
        <div className="h-8 w-48 bg-brand-navy/10 rounded animate-pulse mb-6" />
        <div className="h-64 bg-brand-navy/10 rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (error || !course) {
    const isTrackRestriction = error.toLowerCase().includes('track restricted');
    return (
      <div className="pt-32 pb-20 px-6 max-w-xl mx-auto text-center space-y-4">
        <h2 className="font-serif text-3xl font-bold text-brand-navy">
          {isTrackRestriction ? 'Track Restricted' : 'Course Not Found'}
        </h2>
        <p className="text-brand-navy/70 text-sm leading-relaxed">
          {error || 'This curriculum module could not be located.'}
        </p>
        <Link
          to="/courses"
          className="inline-block bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-sm font-semibold transition-colors"
        >
          View Your Track Courses
        </Link>
      </div>
    );
  }

  const enrollment = (Array.isArray(enrollments) ? enrollments : []).find((e) => e.courseId === course.id);
  const isStaff = user?.role === 'admin' || user?.role === 'instructor';
  const hasSubjectAccess = isStaff || (user?.grantedCourseIds?.includes(course.id) ?? false);
  const accessRecord = user?.subjectAccess?.[course.id];
  const isPending = Boolean(user && !hasSubjectAccess && accessRecord?.status === 'pending');

  const safeModules = Array.isArray(course.modules) ? course.modules : [];
  const totalLessons = safeModules.reduce((acc, m) => acc + (Array.isArray(m?.lessons) ? m.lessons.length : 0), 0);
  const totalMinutes = safeModules
    .flatMap((m) => (Array.isArray(m?.lessons) ? m.lessons : []))
    .reduce((acc, l) => acc + (Number(l?.durationMinutes) || 0), 0);

  const handleEnroll = async () => {
    if (!user) {
      navigate(`/login?tab=student&redirect=${encodeURIComponent(`/courses/${course.id}`)}`);
      return;
    }
    if (!hasSubjectAccess) {
      const el = document.getElementById('subject-payment-panel');
      el?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (enrollment) {
      navigate(`/learn/${course.id}`);
      return;
    }
    setEnrolling(true);
    try {
      await enrollInCourse(course.id);
      navigate(`/learn/${course.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete enrollment.');
    } finally {
      setEnrolling(false);
    }
  };

  const lessonIcon = (type: Lesson['type']) => {
    switch (type) {
      case 'quiz':
        return HelpCircle;
      case 'assignment':
        return FileText;
      case 'reading':
        return BookOpen;
      default:
        return PlayCircle;
    }
  };

  return (
    <div className="pt-28 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-6xl mx-auto space-y-12">
        <div>
          <Link
            to="/courses"
            className="inline-flex items-center gap-1.5 text-brand-gold hover:text-brand-navy transition-colors font-semibold text-xs mb-6"
          >
            <ChevronRight className="w-4 h-4 rotate-180" /> Back to Course Catalog
          </Link>

          <div className="grid lg:grid-cols-12 gap-10 bg-white p-8 rounded-2xl border border-brand-navy/10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
              <div className="space-y-3">
                <p className="text-xs font-medium text-brand-gold tabular-nums">
                  {course.level} · {course.subject} · {course.durationWeeks} Weeks
                </p>
                <h1 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy leading-tight">
                  {course.title}
                </h1>
                <p className="text-brand-navy/75 text-base leading-relaxed">{course.subtitle}</p>
              </div>

              <div className="pt-4 border-t border-brand-navy/10 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-brand-navy">{course.instructorName}</p>
                  <p className="text-xs text-brand-navy/60">{course.instructorCredential}</p>
                </div>
                <div className="text-xs text-brand-navy/70 tabular-nums">
                  {course.modules.length} Modules · {totalLessons} Lessons · {totalMinutes} mins
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                {user && !hasSubjectAccess ? (
                  <a
                    href="#subject-payment-panel"
                    className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-7 py-3.5 rounded-lg font-semibold text-sm transition-colors"
                  >
                    <Lock className="w-4 h-4" />
                    {isPending ? 'Package Verification Pending' : 'Unlock via Monthly Package'}
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={handleEnroll}
                    disabled={enrolling}
                    className="bg-brand-navy hover:bg-brand-gold text-white px-7 py-3.5 rounded-lg font-semibold text-sm transition-colors disabled:opacity-60"
                  >
                    {enrollment
                      ? 'Enter Course Workspace'
                      : enrolling
                        ? 'Enrolling...'
                        : user
                          ? 'Enroll & Start Learning'
                          : 'Sign In to Access Subject'}
                  </button>
                )}
                {previewLesson && (
                  <a
                    href="#free-preview"
                    className="border border-brand-navy/20 hover:border-brand-navy text-brand-navy px-5 py-3.5 rounded-lg font-semibold text-sm transition-colors"
                  >
                    Read Free Preview
                  </a>
                )}
              </div>
            </div>

            <div className="lg:col-span-5">
              <CourseCoverVisual course={course} className="h-full min-h-[240px] rounded-xl" />
            </div>
          </div>
        </div>

        {/* Learning Outcomes & Syllabus */}
        <div className="grid lg:grid-cols-12 gap-10">
          <div className="lg:col-span-7 space-y-6">
            <h2 className="font-serif text-2xl font-bold text-brand-navy">Curriculum Syllabus</h2>
            <div className="space-y-4">
              {course.modules.map((mod) => (
                <div key={mod.id} className="bg-white rounded-xl border border-brand-navy/10 overflow-hidden">
                  <div className="px-6 py-4 bg-brand-offwhite border-b border-brand-navy/10">
                    <h3 className="font-serif text-lg font-bold text-brand-navy">{mod.title}</h3>
                    <p className="text-xs text-brand-navy/65 mt-0.5">{mod.description}</p>
                  </div>
                  <ul className="divide-y divide-brand-navy/10">
                    {(Array.isArray(mod.lessons) ? mod.lessons : []).map((les) => {
                      const Icon = lessonIcon(les.type);
                      const completed = Array.isArray(enrollment?.completedLessonIds)
                        ? enrollment.completedLessonIds.includes(les.id)
                        : false;
                      return (
                        <li key={les.id} className="px-6 py-3.5 flex items-center justify-between gap-4 text-sm">
                          <div className="flex items-center gap-3 min-w-0">
                            {completed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            ) : les.isLocked ? (
                              <Lock className="w-4 h-4 text-brand-navy/40 shrink-0" />
                            ) : (
                              <Icon className="w-4 h-4 text-brand-gold shrink-0" />
                            )}
                            <span className="font-medium text-brand-navy truncate">{les.title}</span>
                            {!hasSubjectAccess && les.isFreePreview && (
                              <span className="text-xs font-semibold text-brand-gold whitespace-nowrap">
                                · Free Preview
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-brand-navy/55 tabular-nums whitespace-nowrap shrink-0 flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> {les.durationMinutes}m
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-6">
            <ExamCountdownWidget trackFilter={course.level} compact />

            {/* Package-Based Subject Access Panel */}
            {user && !hasSubjectAccess && (
              <div
                id="subject-payment-panel"
                className="bg-white rounded-xl border border-brand-gold/50 p-6 space-y-4 gold-shadow"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
                      Online Monthly Tuition Plan
                    </p>
                    <h3 className="font-serif text-xl font-bold text-brand-navy mt-1">
                      {isPending ? 'Tuition Plan Payment Pending Review' : 'Included in Online Monthly Tuition Plan'}
                    </h3>
                  </div>
                  <CreditCard className="w-5 h-5 text-brand-gold shrink-0 mt-1" />
                </div>

                {isPending ? (
                  <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                    <p className="font-semibold">Your tuition plan payment prompt is awaiting Administration approval.</p>
                    <p className="font-mono tabular-nums">
                      Reference: {accessRecord?.paymentReference}
                      {accessRecord?.amountGhs ? ` · GHS ${accessRecord.amountGhs}/mo` : ''}
                    </p>
                    <p>This subject will unlock automatically once your payment is confirmed.</p>
                  </div>
                ) : accessRecord?.status === 'revoked' ? (
                  <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
                    <p className="font-semibold">Subject access is currently paused by Administration.</p>
                    {accessRecord.note && <p>{accessRecord.note}</p>}
                  </div>
                ) : (
                  <p className="text-xs text-brand-navy/75 leading-relaxed">
                    <strong>{course.subject}</strong> is not sold separately. All student payments come through our
                    Online Monthly Tuition Plans — choose <strong>Core Subjects Only (GHS 400/mo)</strong> or{' '}
                    <strong>Core + 1 to 5 Electives (GHS 500–700/mo)</strong> to unlock your {course.level} subjects.
                  </p>
                )}

                <div className="space-y-2.5 pt-1">
                  <Link
                    to={`/packages?courseId=${encodeURIComponent(course.id)}`}
                    className="block text-center w-full bg-brand-navy hover:bg-brand-gold text-white py-3 rounded-lg text-xs font-semibold transition-colors"
                  >
                    {isPending ? 'View Online Monthly Tuition Plans' : 'Choose Online Plan & Pay'}
                  </Link>
                  <Link
                    to="/portal"
                    className="block text-center w-full border border-brand-navy/20 hover:border-brand-navy text-brand-navy py-2.5 rounded-lg text-xs font-semibold transition-colors"
                  >
                    Track Status in Student Portal
                  </Link>
                </div>
              </div>
            )}

            <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
              <h3 className="font-serif text-xl font-bold text-brand-navy flex items-center gap-2">
                <Award className="w-5 h-5 text-brand-gold" /> What You Will Master
              </h3>
              <ul className="space-y-3">
                {(Array.isArray(course.outcomes) ? course.outcomes : []).map((outcome, idx) => (
                  <li key={idx} className="flex items-start gap-3 text-sm text-brand-navy/80">
                    <CheckCircle2 className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                    <span>{outcome}</span>
                  </li>
                ))}
              </ul>
            </div>

            {previewLesson && (
              <div id="free-preview" className="bg-brand-navy text-white rounded-xl p-6 space-y-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
                  Free Preview · {previewLesson.title}
                </p>
                <p className="text-sm text-white/80 leading-relaxed">{previewLesson.summary}</p>
                {(Array.isArray(previewLesson.contentMarkdown) ? previewLesson.contentMarkdown : [])
                  .slice(0, 2)
                  .map((para, i) => (
                  <p key={i} className="text-sm text-white/70 leading-relaxed">
                    {para}
                  </p>
                ))}
                {user ? (
                  hasSubjectAccess ? (
                    <button
                      type="button"
                      onClick={handleEnroll}
                      className="w-full bg-brand-gold hover:bg-white hover:text-brand-navy text-white py-2.5 rounded-lg text-sm font-semibold transition-colors"
                    >
                      {enrollment ? 'Open Full Lesson' : 'Enroll & Unlock All Lessons & Quizzes'}
                    </button>
                  ) : (
                    <Link
                      to={`/learn/${course.id}`}
                      className="block text-center w-full bg-brand-gold hover:bg-white hover:text-brand-navy text-white py-2.5 rounded-lg text-sm font-semibold transition-colors"
                    >
                      Open Free Preview in Classroom
                    </Link>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={handleEnroll}
                    className="w-full bg-brand-gold hover:bg-white hover:text-brand-navy text-white py-2.5 rounded-lg text-sm font-semibold transition-colors"
                  >
                    Sign In to Unlock via Package
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

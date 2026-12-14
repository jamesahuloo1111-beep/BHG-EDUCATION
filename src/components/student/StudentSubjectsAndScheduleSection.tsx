import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  List,
  Lock,
  Paperclip,
  RefreshCw,
  UserCheck,
  Video,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { StudentMyAcademicsResponse, StudentMyScheduleItem } from '../../types/lms';

function getMonthGrid(year: number, monthIndex: number): Array<{ dateStr: string; day: number } | null> {
  const firstDay = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: Array<{ dateStr: string; day: number } | null> = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const m = String(monthIndex + 1).padStart(2, '0');
    const dayStr = String(d).padStart(2, '0');
    cells.push({ dateStr: `${year}-${m}-${dayStr}`, day: d });
  }
  return cells;
}

export const StudentSubjectsAndScheduleSection: React.FC = () => {
  const [data, setData] = useState<StudentMyAcademicsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [scheduleView, setScheduleView] = useState<'list' | 'calendar'>('list');
  const [showPast, setShowPast] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);

  const now = new Date();
  const [calYear, setCalYear] = useState(now.getUTCFullYear());
  const [calMonth, setCalMonth] = useState(now.getUTCMonth());
  const [selectedDateStr, setSelectedDateStr] = useState<string>('');

  const loadAcademics = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getStudentMyAcademics();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your enrolled subjects and schedule.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAcademics();
  }, [loadAcademics]);

  const schedulesByDate = useMemo(() => {
    const map = new Map<string, StudentMyScheduleItem[]>();
    for (const s of data?.mySchedules || []) {
      const list = map.get(s.scheduledDate) || [];
      list.push(s);
      map.set(s.scheduledDate, list);
    }
    return map;
  }, [data?.mySchedules]);

  const monthCells = useMemo(() => getMonthGrid(calYear, calMonth), [calYear, calMonth]);
  const monthTitle = useMemo(() => {
    return new Date(Date.UTC(calYear, calMonth, 1)).toLocaleString('en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }, [calYear, calMonth]);

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalMonth(11);
      setCalYear((y) => y - 1);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalMonth(0);
      setCalYear((y) => y + 1);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllScheduleNotificationsRead();
      await loadAcademics();
    } catch {
      // ignore non-critical error
    }
  };

  const visibleListSchedules = showPast
    ? data?.pastSchedules || []
    : data?.upcomingSchedules || [];

  const selectedDaySchedules = selectedDateStr ? schedulesByDate.get(selectedDateStr) || [] : [];

  return (
    <div className="space-y-6 no-print">
      {/* Schedule Notifications Bar */}
      {(data?.notifications || []).length > 0 && (
        <section className="bg-white rounded-xl border border-brand-gold/40 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowNotifications((v) => !v)}
              className="inline-flex items-center gap-2 text-sm font-semibold text-brand-navy"
            >
              <Bell className="w-4 h-4 text-brand-gold" />
              Class &amp; Enrollment Notifications
              {(data?.unreadNotificationCount ?? 0) > 0 && (
                <span className="bg-brand-gold text-brand-navy font-bold text-[11px] px-2 py-0.5 rounded-full">
                  {data?.unreadNotificationCount} new
                </span>
              )}
            </button>
            <div className="flex items-center gap-3">
              {(data?.unreadNotificationCount ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="text-xs font-semibold text-brand-gold hover:underline"
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowNotifications((v) => !v)}
                className="text-xs font-semibold text-brand-navy/70 hover:text-brand-navy"
              >
                {showNotifications ? 'Hide' : 'View'}
              </button>
            </div>
          </div>

          {showNotifications && (
            <div className="divide-y divide-brand-navy/10 border-t border-brand-navy/10 pt-2 max-h-64 overflow-y-auto">
              {(data?.notifications || []).slice(0, 12).map((n) => (
                <div key={n.id} className="py-2.5 space-y-0.5">
                  <p className="text-xs font-semibold text-brand-navy flex items-center gap-1.5">
                    {!n.read && <span className="w-2 h-2 rounded-full bg-brand-gold shrink-0" />}
                    {n.title}
                  </p>
                  <p className="text-xs text-brand-navy/70">{n.message}</p>
                  <p className="text-[11px] text-brand-navy/45">{new Date(n.createdAt).toLocaleString()}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
      )}

      {/* 5-Stage Student Account Activation Progress Tracker */}
      {data && (
        <section className="bg-white rounded-xl border border-brand-navy/15 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-brand-gold">
                Student Account Activation Status
              </p>
              <h2 className="font-serif text-lg sm:text-xl font-bold text-brand-navy mt-0.5">
                {data.activationStageLabel}
              </h2>
              {data.blockingReason && !data.isAccountActive && (
                <p className="text-xs text-brand-navy/75 mt-1 max-w-2xl leading-relaxed">
                  {data.blockingReason}
                </p>
              )}
            </div>
            <span
              className={`text-xs font-bold px-3 py-1 rounded-full border shrink-0 ${
                data.isAccountActive
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : data.activationStage === 'rejected'
                    ? 'bg-rose-50 text-rose-800 border-rose-200'
                    : data.activationStage === 'suspended'
                      ? 'bg-orange-50 text-orange-800 border-orange-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              {data.isAccountActive ? 'Active & Unlocked' : 'Not Yet Activated'}
            </span>
          </div>

          {/* 5-Step Progress Strip */}
          {data.activationStage !== 'rejected' && data.activationStage !== 'suspended' && (
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              {[
                { step: 1, title: '1. Registered', done: true },
                { step: 2, title: '2. Admin Approved', done: data.isApproved },
                { step: 3, title: '3. Payment Verified', done: data.isPaymentVerified },
                {
                  step: 4,
                  title: '4. Subjects Allocated',
                  done: data.isApproved && data.assignedSubjectsCount > 0,
                },
                { step: 5, title: '5. Account Active', done: data.isAccountActive },
              ].map((item) => {
                const isCurrent = !item.done && data.activationStepNumber === item.step - 1;
                return (
                  <div
                    key={item.step}
                    className={`rounded-lg border px-3 py-2.5 flex items-center gap-2 text-xs font-semibold ${
                      item.done
                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                        : isCurrent
                          ? 'bg-amber-50 border-amber-300 text-amber-900'
                          : 'bg-brand-offwhite/60 border-brand-navy/10 text-brand-navy/55'
                    }`}
                  >
                    {item.done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    )}
                    <span className="leading-tight">{item.title}</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Package & Registration Subjects Summary */}
          <div className="grid sm:grid-cols-2 gap-3 pt-1">
            <div className="rounded-lg border border-brand-navy/10 bg-brand-offwhite/60 p-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-navy/55">
                  Learning Package &amp; Payment
                </p>
                <p className="text-sm font-bold text-brand-navy mt-0.5">
                  {data.tuitionPackageName || 'No Package Selected Yet'}
                </p>
                {data.packageExpiresAt && (
                  <p className="text-[11px] text-brand-navy/60">
                    Valid until {new Date(data.packageExpiresAt).toLocaleDateString('en-GB')}
                  </p>
                )}
              </div>
              {!data.isPaymentVerified && data.isApproved && (
                <a
                  href="#tuition-packages"
                  className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-brand-navy text-white hover:bg-brand-gold transition-colors shrink-0"
                >
                  Pay Package
                </a>
              )}
            </div>

            <div className="rounded-lg border border-brand-navy/10 bg-brand-offwhite/60 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-navy/55">
                Allocated Subjects / Registration Preferences
              </p>
              <p className="text-sm font-bold text-brand-navy mt-0.5">
                {data.assignedSubjectsCount} Officially Allocated
              </p>
              {(data.selectedSubjects || []).length > 0 && data.assignedSubjectsCount === 0 && (
                <p className="text-[11px] text-brand-navy/65 mt-0.5 truncate">
                  Requested: {data.selectedSubjects.join(', ')}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          1. MY SUBJECTS (STRICTLY ENROLLED SUBJECTS ONLY — ACTIVE ACCOUNTS ONLY)
         ===================================================================== */}
      <section className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-brand-navy/10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-gold">
              Assigned Academic Subjects
            </p>
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-brand-navy mt-0.5 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-brand-gold" /> MY SUBJECTS ({data?.mySubjects.length ?? 0})
            </h2>
            <p className="text-xs text-brand-navy/65 mt-0.5">
              Only subjects officially allocated to your account appear here once approval, payment verification, and subject allocation are complete.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAcademics()}
            disabled={loading}
            className="min-h-10 inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-brand-navy/60 py-6 text-center">Loading your enrolled subjects...</p>
        ) : !data?.isAccountActive ? (
          <div className="p-6 rounded-xl bg-amber-50 border border-amber-200 text-center space-y-2">
            <Lock className="w-6 h-6 text-amber-700 mx-auto" />
            <p className="text-sm font-bold text-amber-950">
              {data?.activationStageLabel || 'Learning Access Locked'}
            </p>
            <p className="text-xs text-amber-900 max-w-xl mx-auto">
              {data?.blockingReason ||
                'Learning materials, subjects, and class schedules unlock after Administrator approval, payment verification, and subject allocation.'}
            </p>
          </div>
        ) : data.mySubjects.length === 0 ? (
          <div className="p-6 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center space-y-1">
            <p className="text-sm font-semibold text-brand-navy">No Subjects Assigned Yet</p>
            <p className="text-xs text-brand-navy/65">
              Your subjects will appear here as soon as B.H.G Administration completes your subject allocation.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.mySubjects.map((subj) => (
              <div
                key={subj.enrollmentId}
                className="p-4 rounded-xl border border-brand-navy/12 bg-brand-offwhite/45 flex flex-col gap-3"
              >
                <div>
                  <p className="text-[11px] font-semibold text-brand-gold">
                    {subj.level} · {subj.category}
                    {subj.programme ? ` · ${subj.programme}` : ''}
                  </p>
                  <h3 className="font-serif text-lg font-bold text-brand-navy mt-0.5">{subj.subjectName}</h3>
                </div>

                <div className="text-xs text-brand-navy/70 space-y-1">
                  <p className="flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                    {subj.assignedTeachers.length > 0
                      ? `Teacher: ${subj.assignedTeachers.map((t) => t.name).join(', ')}`
                      : 'Teacher will be shown once lesson is scheduled'}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                    {subj.upcomingLessonsCount} upcoming scheduled class
                    {subj.upcomingLessonsCount === 1 ? '' : 'es'}
                  </p>
                </div>

                {subj.linkedCourseId && (
                  <div className="pt-2 border-t border-brand-navy/10 mt-auto">
                    <Link
                      to={`/learn/${subj.linkedCourseId}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                    >
                      Open Course Materials <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* =====================================================================
          2. MY CLASS SCHEDULE (LIST VIEW & CALENDAR VIEW)
         ===================================================================== */}
      <section className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-brand-navy/10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-gold">
              Published Lessons For Your Enrolled Subjects
            </p>
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-brand-navy mt-0.5 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-brand-gold" /> MY CLASS SCHEDULE (
              {data?.upcomingSchedules.length ?? 0} Upcoming)
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-brand-navy/15 p-0.5 bg-brand-offwhite">
              <button
                type="button"
                onClick={() => setScheduleView('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${
                  scheduleView === 'list' ? 'bg-brand-navy text-white' : 'text-brand-navy/75'
                }`}
              >
                <List className="w-3.5 h-3.5" /> List View
              </button>
              <button
                type="button"
                onClick={() => setScheduleView('calendar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold ${
                  scheduleView === 'calendar' ? 'bg-brand-navy text-white' : 'text-brand-navy/75'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" /> Calendar View
              </button>
            </div>
          </div>
        </div>

        {!loading && data && !data.isAccountActive ? (
          <div className="p-8 rounded-xl bg-amber-50/70 border border-amber-200 text-center space-y-2">
            <Lock className="w-5 h-5 text-amber-700 mx-auto" />
            <p className="text-sm font-semibold text-amber-950">
              Class Schedule Locked Until Account Activation
            </p>
            <p className="text-xs text-amber-900 max-w-xl mx-auto">
              {data.blockingReason ||
                'Your live class schedule will unlock automatically once your account is approved, payment is verified, and subjects are allocated.'}
            </p>
          </div>
        ) : scheduleView === 'list' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowPast(false)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  !showPast ? 'bg-brand-navy text-white' : 'bg-brand-offwhite text-brand-navy/75'
                }`}
              >
                Upcoming Classes ({data?.upcomingSchedules.length ?? 0})
              </button>
              <button
                type="button"
                onClick={() => setShowPast(true)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  showPast ? 'bg-brand-navy text-white' : 'bg-brand-offwhite text-brand-navy/75'
                }`}
              >
                Past &amp; Cancelled ({data?.pastSchedules.length ?? 0})
              </button>
            </div>

            {visibleListSchedules.length === 0 ? (
              <div className="p-8 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center space-y-1">
                <p className="text-sm font-semibold text-brand-navy">
                  {showPast
                    ? 'No past or cancelled lessons recorded.'
                    : 'No upcoming scheduled lessons for your enrolled subjects yet.'}
                </p>
                <p className="text-xs text-brand-navy/60">
                  Whenever Administration publishes a lesson for one of your subjects, it appears here automatically.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleListSchedules.map((lesson) => (
                  <StudentScheduleCard key={lesson.id} lesson={lesson} />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="min-h-9 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy hover:border-brand-gold"
              >
                <ChevronLeft className="w-4 h-4" /> Prev
              </button>
              <h3 className="font-serif text-lg font-bold text-brand-navy">{monthTitle}</h3>
              <button
                type="button"
                onClick={handleNextMonth}
                className="min-h-9 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy hover:border-brand-gold"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-brand-navy/60">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {monthCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} className="h-14 sm:h-16 rounded-lg bg-brand-offwhite/40" />;
                const dayLessons = schedulesByDate.get(cell.dateStr) || [];
                const isSelected = selectedDateStr === cell.dateStr;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => setSelectedDateStr(cell.dateStr)}
                    className={`h-14 sm:h-16 p-1.5 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                      isSelected
                        ? 'border-brand-navy bg-brand-navy text-white'
                        : dayLessons.length > 0
                          ? 'border-brand-gold bg-amber-50/70 text-brand-navy hover:bg-amber-100/70'
                          : 'border-brand-navy/10 bg-white text-brand-navy/75 hover:border-brand-navy/30'
                    }`}
                  >
                    <span className="text-xs font-semibold tabular-nums">{cell.day}</span>
                    {dayLessons.length > 0 && (
                      <span
                        className={`text-[10px] font-bold truncate ${
                          isSelected ? 'text-brand-gold' : 'text-brand-navy'
                        }`}
                      >
                        {dayLessons.length} class{dayLessons.length === 1 ? '' : 'es'}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedDateStr && (
              <div className="pt-3 border-t border-brand-navy/10 space-y-3">
                <h4 className="font-serif text-base font-bold text-brand-navy">
                  Classes on {selectedDateStr} ({selectedDaySchedules.length})
                </h4>
                {selectedDaySchedules.length === 0 ? (
                  <p className="text-xs text-brand-navy/60">No classes scheduled on this date.</p>
                ) : (
                  <div className="space-y-3">
                    {selectedDaySchedules.map((lesson) => (
                      <StudentScheduleCard key={lesson.id} lesson={lesson} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

const StudentScheduleCard: React.FC<{ lesson: StudentMyScheduleItem }> = ({ lesson }) => {
  const isCancelled = lesson.status === 'cancelled';
  return (
    <div
      className={`p-4 sm:p-5 rounded-xl border space-y-2.5 ${
        isCancelled ? 'bg-red-50/40 border-red-200' : 'bg-brand-offwhite/45 border-brand-navy/12'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold text-brand-gold tabular-nums">
            {lesson.subjectName} · {lesson.className} · {lesson.scheduledDate} · {lesson.startTime}–
            {lesson.endTime} GMT
          </p>
          <h3 className="font-serif text-lg font-bold text-brand-navy mt-0.5">{lesson.title}</h3>
        </div>
        <span
          className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded ${
            isCancelled
              ? 'bg-red-100 text-red-800 border border-red-200'
              : lesson.isUpcoming
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-brand-navy/10 text-brand-navy'
          }`}
        >
          {isCancelled ? 'Cancelled' : lesson.isUpcoming ? 'Upcoming' : lesson.status}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-navy/75">
        <span className="inline-flex items-center gap-1">
          <UserCheck className="w-3.5 h-3.5 text-brand-gold" />
          Teacher: <strong className="text-brand-navy">{lesson.teacherName}</strong>
        </span>
        <span className="inline-flex items-center gap-1">
          <Clock className="w-3.5 h-3.5 text-brand-gold" />
          Platform: <strong className="text-brand-navy">{lesson.meetingPlatform}</strong>
        </span>
      </div>

      {lesson.description && <p className="text-xs text-brand-navy/75">{lesson.description}</p>}
      {lesson.instructions && (
        <p className="text-xs text-brand-navy bg-white p-2.5 rounded-lg border border-brand-navy/10">
          <strong>Lesson Instructions:</strong> {lesson.instructions}
        </p>
      )}
      {lesson.teacherNotes && (
        <p className="text-xs text-brand-navy bg-amber-50/60 p-2.5 rounded-lg border border-amber-200/70">
          <strong>Teacher Notes:</strong> {lesson.teacherNotes}
        </p>
      )}
      {isCancelled && lesson.cancellationReason && (
        <p className="text-xs text-red-700 bg-red-50 p-2.5 rounded-lg border border-red-200">
          <strong>Cancellation Notice:</strong> {lesson.cancellationReason}
        </p>
      )}

      {lesson.attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {lesson.attachments.map((att) => (
            <span
              key={att.id}
              className="inline-flex items-center gap-1 text-xs bg-white border border-brand-navy/15 px-2.5 py-1 rounded-lg text-brand-navy"
            >
              <Paperclip className="w-3 h-3 text-brand-gold" />
              {att.url ? (
                <a href={att.url} target="_blank" rel="noopener noreferrer" className="hover:underline font-medium">
                  {att.title}
                </a>
              ) : (
                <span>{att.title}</span>
              )}
            </span>
          ))}
        </div>
      )}

      {!isCancelled && (
        <div className="pt-2 border-t border-brand-navy/10 flex justify-end">
          {lesson.meetingLink.startsWith('/') ? (
            <Link
              to={lesson.meetingLink}
              className="min-h-10 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
            >
              <Video className="w-3.5 h-3.5" /> Join Meeting
            </Link>
          ) : (
            <a
              href={lesson.meetingLink}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-10 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
            >
              <Video className="w-3.5 h-3.5" /> Join Meeting <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}
    </div>
  );
};

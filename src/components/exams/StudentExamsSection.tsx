import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FileText,
  Lock,
  Play,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatGhanaDateTime } from '../../lib/time';
import type { StudentAssignedExamItem } from '../../types/lms';

export const StudentExamsSection: React.FC = () => {
  const [items, setItems] = useState<StudentAssignedExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await api.getStudentAssignedExams();
        if (active) {
          setItems(Array.isArray(res.exams) ? res.exams : []);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load assigned examinations.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    const poll = window.setInterval(load, 30_000);
    return () => {
      active = false;
      window.clearInterval(poll);
    };
  }, []);

  if (loading) {
    return (
      <section className="bg-white rounded-xl border border-brand-navy/15 p-6 space-y-3 no-print">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-brand-gold" />
          <h2 className="font-serif text-xl font-bold text-brand-navy">Assigned Online Examinations &amp; Quizzes</h2>
        </div>
        <p className="text-xs text-brand-navy/60">Checking your scheduled examinations...</p>
      </section>
    );
  }

  return (
    <section className="bg-white rounded-xl border border-brand-navy/15 p-6 space-y-5 no-print">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-navy/10 pb-4">
        <div className="flex items-start gap-2.5">
          <ClipboardCheck className="w-5 h-5 text-brand-gold shrink-0 mt-0.5" />
          <div>
            <h2 className="font-serif text-xl font-bold text-brand-navy">
              Assigned Online Examinations &amp; Quizzes
            </h2>
            <p className="text-xs text-brand-navy/65 mt-0.5">
              Timed online assessments assigned to your class or student account with auto-save and automatic submission.
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold text-brand-gold tabular-nums">
          {items.length} Assigned
        </span>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
      )}

      {items.length === 0 ? (
        <div className="p-6 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center">
          <p className="text-sm text-brand-navy/70">
            No online examinations or quizzes are currently assigned to your account. When your teacher publishes an
            assessment for your class or subject, it will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {items.map(({ exam, availability, attempt }) => {
            const statusText =
              availability === 'in_progress'
                ? 'IN PROGRESS'
                : availability === 'available'
                  ? 'OPEN NOW'
                  : availability === 'upcoming'
                    ? 'UPCOMING'
                    : availability === 'submitted'
                      ? attempt?.awaitingTheoryGrading
                        ? 'SUBMITTED · PENDING THEORY MARKING'
                        : attempt?.passed
                          ? 'COMPLETED · PASS'
                          : 'COMPLETED · FAIL'
                      : availability === 'missed'
                        ? 'WINDOW CLOSED'
                        : 'CLOSED';

            const statusColor =
              availability === 'in_progress' || availability === 'available'
                ? 'text-emerald-800'
                : availability === 'submitted'
                  ? attempt?.awaitingTheoryGrading
                    ? 'text-amber-800'
                    : attempt?.passed
                      ? 'text-emerald-700'
                      : 'text-red-700'
                  : 'text-brand-navy/60';

            return (
              <div
                key={exam.id}
                className="p-5 rounded-xl bg-brand-offwhite border border-brand-navy/12 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                      {exam.kind === 'quiz' ? 'Timed Quiz' : 'Online Exam'} · {exam.subject} · {exam.level}
                    </p>
                    <span className={`text-[11px] font-bold uppercase tracking-wider ${statusColor}`}>
                      {statusText}
                    </span>
                  </div>

                  <h3 className="font-serif text-lg font-bold text-brand-navy">{exam.title}</h3>

                  <div className="text-xs text-brand-navy/75 space-y-1 tabular-nums">
                    <p className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                      {exam.durationMinutes} mins · {exam.questionCount} Questions · {exam.totalMarks} Marks (Pass{' '}
                      {exam.passPercentage}%)
                    </p>
                    <p className="text-brand-navy/65">
                      Opens: {formatGhanaDateTime(exam.startsAt)} · Closes: {formatGhanaDateTime(exam.closesAt)}
                    </p>
                    <p className="text-brand-navy/65">Instructor: {exam.teacherName}</p>
                  </div>

                  {attempt && availability === 'submitted' && (
                    <div className="pt-2 border-t border-brand-navy/10 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                      <span className="font-semibold text-brand-navy">
                        Score: {attempt.totalMarksObtained} / {attempt.totalMarksPossible} ({attempt.percentage}%)
                      </span>
                      {attempt.awaitingTheoryGrading ? (
                        <span className="inline-flex items-center gap-1 text-amber-800 font-semibold">
                          <FileText className="w-3.5 h-3.5" /> Theory marking pending
                        </span>
                      ) : attempt.passed ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Passed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                          <XCircle className="w-3.5 h-3.5" /> Below Pass Mark
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-navy/10">
                  {(availability === 'available' || availability === 'in_progress') && (
                    <Link
                      to={`/exams/${encodeURIComponent(exam.id)}`}
                      className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {availability === 'in_progress' ? 'Resume Examination' : 'View Instructions & Start'}
                    </Link>
                  )}

                  {availability === 'upcoming' && (
                    <Link
                      to={`/exams/${encodeURIComponent(exam.id)}`}
                      className="inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white text-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold hover:border-brand-gold transition-colors"
                    >
                      <Clock className="w-3.5 h-3.5 text-brand-gold" /> Preview Schedule &amp; Instructions
                    </Link>
                  )}

                  {availability === 'submitted' && (
                    <Link
                      to={`/exams/${encodeURIComponent(exam.id)}`}
                      className="inline-flex items-center gap-1.5 border border-brand-navy/25 hover:border-brand-navy bg-white text-brand-navy px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5 text-brand-gold" />
                      {exam.allowStudentReview ? 'View Result & Review Answers' : 'View Result Summary'}
                    </Link>
                  )}

                  {(availability === 'closed' || availability === 'missed') && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-brand-navy/55 font-medium">
                      <Lock className="w-3.5 h-3.5" /> Examination window has closed
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { downloadExamResultsExcel, downloadExamResultsPdf } from '../../lib/examReports';
import { formatGhanaDateTime } from '../../lib/time';
import type { ExamResultRow, ExamSummaryMetrics, OnlineExam } from '../../types/lms';

interface ExamResultsPanelProps {
  examId: string;
  onBack: () => void;
  onUpdated?: () => void;
}

export const ExamResultsPanel: React.FC<ExamResultsPanelProps> = ({ examId, onBack, onUpdated }) => {
  const [exam, setExam] = useState<OnlineExam | null>(null);
  const [metrics, setMetrics] = useState<ExamSummaryMetrics | null>(null);
  const [results, setResults] = useState<ExamResultRow[]>([]);
  const [assignedStudents, setAssignedStudents] = useState<
    Array<{
      id: string;
      name: string;
      studentCode: string;
      email: string;
      gradeLevel: string;
      hasAttempted: boolean;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Selected attempt for manual theory grading / full inspection
  const [gradingRow, setGradingRow] = useState<ExamResultRow | null>(null);
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { marks: string; feedback: string }>>({});
  const [savingGrades, setSavingGrades] = useState(false);

  // Expanded violation details by attemptId
  const [expandedViolationId, setExpandedViolationId] = useState<string | null>(null);

  const loadResults = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getExamResults(examId);
      setExam(res.exam);
      setMetrics(res.metrics);
      setResults(Array.isArray(res?.results) ? res.results : []);
      setAssignedStudents(Array.isArray(res?.assignedStudents) ? res.assignedStudents : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load examination results.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadResults();
  }, [examId]);

  const openGradingDrawer = (row: ExamResultRow) => {
    if (!exam) return;
    setGradingRow(row);
    const nextDrafts: Record<string, { marks: string; feedback: string }> = {};
    for (const q of exam.questions) {
      if (q.type === 'theory' || q.type === 'fill_in_the_gap') {
        const entry = row.answers[q.id];
        nextDrafts[q.id] = {
          marks: typeof entry?.awardedMarks === 'number' ? String(entry.awardedMarks) : '',
          feedback: entry?.teacherFeedback || '',
        };
      }
    }
    setGradeDrafts(nextDrafts);
  };

  const handleSaveGrades = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exam || !gradingRow) return;
    setSavingGrades(true);
    setError('');
    setNotice('');
    try {
      const payload: Record<string, { awardedMarks?: number; teacherFeedback?: string }> = {};
      const entries = Object.entries(gradeDrafts) as Array<[string, { marks: string; feedback: string }]>;
      for (const [qId, draft] of entries) {
        const hasMarks = draft.marks.trim() !== '';
        payload[qId] = {
          ...(hasMarks ? { awardedMarks: Number(draft.marks) } : {}),
          teacherFeedback: draft.feedback.trim(),
        };
      }
      const res = await api.gradeExamAttempt(exam.id, gradingRow.attemptId, payload);
      setResults((prev) => prev.map((r) => (r.attemptId === gradingRow.attemptId ? res.result : r)));
      setMetrics(res.metrics);
      setGradingRow(res.result);
      setNotice(
        `Saved marks for ${res.result.studentName}: ${res.result.totalMarksObtained}/${res.result.totalMarksPossible} (${res.result.percentage}%).`
      );
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save grades.');
    } finally {
      setSavingGrades(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-brand-navy/10 p-8 text-center text-sm text-brand-navy/65">
        Loading examination results and security logs...
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-6 space-y-4">
        <p className="text-sm text-red-700">{error || 'Examination results not found.'}</p>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy hover:text-brand-gold"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Examinations
        </button>
      </div>
    );
  }

  const notStartedStudents = assignedStudents.filter((s) => !s.hasAttempted);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy/70 hover:text-brand-gold mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Examinations
            </button>
            <h2 className="font-serif text-2xl font-bold text-brand-navy">{exam.title} — Results &amp; Reports</h2>
            <p className="text-xs text-brand-navy/65 tabular-nums">
              {exam.subject} · {exam.level} · {exam.questions.length} Questions · {exam.totalMarks} Total Marks · Pass
              Mark {exam.passPercentage}%
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => downloadExamResultsPdf(exam, results)}
              className="min-h-10 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
            >
              <FileText className="w-3.5 h-3.5" /> Download PDF Report
            </button>
            <button
              type="button"
              onClick={() => downloadExamResultsExcel(exam, results)}
              className="min-h-10 inline-flex items-center gap-1.5 border border-brand-navy/25 hover:border-brand-navy bg-white text-brand-navy px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Download Excel (.xlsx)
            </button>
          </div>
        </div>

        {/* Summary Metrics Row */}
        {metrics && (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-2 border-t border-brand-navy/10">
            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/8">
              <p className="text-[11px] text-brand-navy/60">Submitted / Assigned</p>
              <p className="font-serif text-xl font-bold text-brand-navy tabular-nums mt-0.5">
                {metrics.submittedCount} / {metrics.assignedStudentsCount}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/8">
              <p className="text-[11px] text-brand-navy/60">Average Score</p>
              <p className="font-serif text-xl font-bold text-brand-navy tabular-nums mt-0.5">
                {metrics.submittedCount > 0 ? `${metrics.averagePercentage}%` : '—'}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/8">
              <p className="text-[11px] text-brand-navy/60">Passed / Failed</p>
              <p className="font-serif text-xl font-bold text-brand-navy tabular-nums mt-0.5">
                {metrics.passedCount} / {metrics.failedCount}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/8">
              <p className="text-[11px] text-brand-navy/60">Pending Theory Marking</p>
              <p className="font-serif text-xl font-bold text-amber-800 tabular-nums mt-0.5">
                {metrics.awaitingTheoryCount}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/8">
              <p className="text-[11px] text-brand-navy/60">Security Violations</p>
              <p
                className={`font-serif text-xl font-bold tabular-nums mt-0.5 ${
                  metrics.totalViolations > 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {metrics.totalViolations}
              </p>
            </div>
          </div>
        )}
      </div>

      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
      )}

      {/* Results Table */}
      <div className="bg-white rounded-xl border border-brand-navy/10 overflow-hidden">
        <div className="px-6 py-4 border-b border-brand-navy/10 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-lg font-bold text-brand-navy">
            Student Submissions ({results.length})
          </h3>
          <span className="text-xs text-brand-navy/60">
            Click “Mark / Inspect” on any submission to grade theory responses or inspect answers.
          </span>
        </div>

        {results.length === 0 ? (
          <div className="p-8 text-center text-sm text-brand-navy/65">
            No students have started or submitted this examination yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-brand-offwhite border-b border-brand-navy/10 text-brand-navy/70 uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-4 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Student ID</th>
                  <th className="py-3 px-4 font-semibold">Subject</th>
                  <th className="py-3 px-4 font-semibold">Marks</th>
                  <th className="py-3 px-4 font-semibold">Percentage</th>
                  <th className="py-3 px-4 font-semibold">Result</th>
                  <th className="py-3 px-4 font-semibold">Submitted</th>
                  <th className="py-3 px-4 font-semibold">Violations</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-navy/10">
                {results.map((row) => {
                  const isExpanded = expandedViolationId === row.attemptId;
                  return (
                    <React.Fragment key={row.attemptId}>
                      <tr className="hover:bg-brand-offwhite/60 transition-colors">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-brand-navy">{row.studentName}</p>
                          <p className="text-[11px] text-brand-navy/60">{row.studentGradeLevel}</p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-brand-navy tabular-nums">{row.studentCode}</td>
                        <td className="py-3.5 px-4 text-brand-navy/80">{row.subject}</td>
                        <td className="py-3.5 px-4 font-semibold text-brand-navy tabular-nums">
                          {row.totalMarksObtained} / {row.totalMarksPossible}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-brand-navy tabular-nums">
                          {row.percentage}%
                        </td>
                        <td className="py-3.5 px-4">
                          {row.status === 'in_progress' ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-sky-800">
                              <Clock className="w-3.5 h-3.5" /> In Progress
                            </span>
                          ) : row.awaitingTheoryGrading ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                              <ClipboardCheck className="w-3.5 h-3.5" /> Needs Theory Marking
                            </span>
                          ) : row.passed ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                              <XCircle className="w-3.5 h-3.5" /> FAIL
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-brand-navy/75 tabular-nums">
                          {row.submittedAt ? formatGhanaDateTime(row.submittedAt) : 'Active'}
                          {row.autoSubmittedReason && (
                            <span className="block text-[10px] text-amber-800">{row.autoSubmittedReason}</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 tabular-nums">
                          {row.violationCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => setExpandedViolationId(isExpanded ? null : row.attemptId)}
                              className="inline-flex items-center gap-1 font-semibold text-red-700 hover:underline"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" /> {row.violationCount}{' '}
                              {isExpanded ? 'Hide' : 'Details'}
                            </button>
                          ) : (
                            <span className="text-emerald-700 font-medium">0 Clean</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {row.status !== 'in_progress' && (
                            <button
                              type="button"
                              onClick={() => openGradingDrawer(row)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-brand-navy hover:bg-brand-gold text-white font-semibold transition-colors"
                            >
                              {row.awaitingTheoryGrading ? 'Mark Theory' : 'Inspect / Edit'}
                            </button>
                          )}
                        </td>
                      </tr>

                      {isExpanded && row.violations.length > 0 && (
                        <tr className="bg-red-50/40">
                          <td colSpan={9} className="px-6 py-4">
                            <p className="text-xs font-semibold text-red-900 mb-2 flex items-center gap-1.5">
                              <AlertTriangle className="w-3.5 h-3.5" /> Recorded Security Violations for{' '}
                              {row.studentName} ({row.studentCode})
                            </p>
                            <ul className="space-y-1.5 text-xs text-red-950">
                              {row.violations.map((v) => (
                                <li key={v.id} className="flex flex-wrap items-center gap-2 tabular-nums">
                                  <span className="font-mono text-[11px] text-red-800">
                                    {formatGhanaDateTime(v.occurredAt)}
                                  </span>
                                  <span className="font-semibold uppercase text-[11px]">
                                    {v.type.replace(/_/g, ' ')}
                                  </span>
                                  <span>— {v.detail}</span>
                                </li>
                              ))}
                            </ul>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Assigned Students Who Haven't Started Yet */}
      {notStartedStudents.length > 0 && (
        <div className="bg-white rounded-xl border border-brand-navy/10 p-5 space-y-2.5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-navy/65">
            Assigned Students Yet to Start ({notStartedStudents.length})
          </p>
          <p className="text-xs text-brand-navy/80 leading-relaxed">
            {notStartedStudents.map((s) => `${s.name} (${s.studentCode} · ${s.gradeLevel})`).join(' · ')}
          </p>
        </div>
      )}

      {/* Manual Theory Marking & Full Attempt Inspection Panel */}
      {gradingRow && (
        <div
          className="fixed inset-0 z-50 bg-brand-navy/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Mark Student Examination"
        >
          <form
            onSubmit={handleSaveGrades}
            className="bg-brand-offwhite border border-brand-navy/15 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="bg-brand-navy text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-gold">
                  Examination Script Review &amp; Theory Marking
                </p>
                <h3 className="font-serif text-xl font-bold mt-0.5">
                  {gradingRow.studentName} · {gradingRow.studentCode} ({gradingRow.studentGradeLevel})
                </h3>
                <p className="text-xs text-white/75 tabular-nums mt-0.5">
                  Current Total: {gradingRow.totalMarksObtained} / {gradingRow.totalMarksPossible} (
                  {gradingRow.percentage}%) · Violations: {gradingRow.violationCount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGradingRow(null)}
                className="px-3 py-1.5 rounded-lg border border-white/25 text-xs font-semibold hover:bg-white/10"
              >
                Close
              </button>
            </div>

            <div className="overflow-y-auto p-6 space-y-4 flex-1">
              {exam.questions.map((q, idx) => {
                const entry = gradingRow.answers[q.id];
                const isManualEditable = q.type === 'theory' || q.type === 'fill_in_the_gap';
                const draft = gradeDrafts[q.id] || { marks: '', feedback: '' };

                return (
                  <div key={q.id} className="bg-white rounded-xl border border-brand-navy/12 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-brand-navy/10">
                      <span className="text-xs font-semibold uppercase tracking-wider text-brand-navy/70 tabular-nums">
                        Q{idx + 1} · {q.type.replace(/_/g, ' ')}
                      </span>
                      <span className="text-xs font-semibold text-brand-gold tabular-nums">
                        Awarded: {typeof entry?.awardedMarks === 'number' ? entry.awardedMarks : 'Unmarked'} / {q.marks}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-brand-navy whitespace-pre-wrap">{q.prompt}</p>

                    {q.image?.imageUrl && (
                      <img
                        src={q.image.imageUrl}
                        alt={q.image.caption || `Question ${idx + 1} diagram`}
                        className="max-h-48 rounded-lg border border-brand-navy/15 object-contain bg-brand-offwhite p-1"
                      />
                    )}

                    {/* Student's Answer */}
                    <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 text-xs space-y-1">
                      <p className="font-semibold text-brand-navy/70">Student Answer:</p>
                      {q.type === 'multiple_choice' && (
                        <p className="text-brand-navy">
                          {typeof entry?.selectedOptionIndex === 'number' && q.options?.[entry.selectedOptionIndex]
                            ? `${String.fromCharCode(65 + entry.selectedOptionIndex)}. ${q.options[entry.selectedOptionIndex]}`
                            : 'No answer selected'}
                          {typeof q.correctOptionIndex === 'number' && q.options?.[q.correctOptionIndex] && (
                            <span className="block text-emerald-800 mt-1">
                              Correct Answer: {String.fromCharCode(65 + q.correctOptionIndex)}.{' '}
                              {q.options[q.correctOptionIndex]}
                            </span>
                          )}
                        </p>
                      )}
                      {q.type === 'true_false' && (
                        <p className="text-brand-navy">
                          {typeof entry?.booleanAnswer === 'boolean'
                            ? entry.booleanAnswer
                              ? 'True'
                              : 'False'
                            : 'No answer selected'}
                          <span className="block text-emerald-800 mt-1">
                            Correct Answer: {q.correctBoolean ? 'True' : 'False'}
                          </span>
                        </p>
                      )}
                      {(q.type === 'fill_in_the_gap' || q.type === 'theory') && (
                        <>
                          <p className="text-brand-navy whitespace-pre-wrap leading-relaxed">
                            {entry?.textAnswer?.trim() || 'No written response submitted.'}
                          </p>
                          {q.type === 'fill_in_the_gap' && q.acceptedAnswers && (
                            <p className="text-emerald-800 pt-1">
                              Accepted Answer(s): {q.acceptedAnswers.join(' / ')}
                            </p>
                          )}
                          {q.type === 'theory' && q.modelAnswer && (
                            <p className="text-emerald-800 pt-1 whitespace-pre-wrap">
                              Marking Guide: {q.modelAnswer}
                            </p>
                          )}
                        </>
                      )}
                    </div>

                    {isManualEditable && (
                      <div className="grid sm:grid-cols-12 gap-3 pt-1">
                        <label className="sm:col-span-3 block space-y-1">
                          <span className="text-[11px] font-semibold text-brand-navy">
                            Marks (0 – {q.marks})
                          </span>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={q.marks}
                            value={draft.marks}
                            onChange={(e) =>
                              setGradeDrafts((prev) => ({
                                ...prev,
                                [q.id]: { ...draft, marks: e.target.value },
                              }))
                            }
                            placeholder={`0 - ${q.marks}`}
                            className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm tabular-nums"
                          />
                        </label>
                        <label className="sm:col-span-9 block space-y-1">
                          <span className="text-[11px] font-semibold text-brand-navy">
                            Teacher Feedback (optional)
                          </span>
                          <input
                            type="text"
                            value={draft.feedback}
                            onChange={(e) =>
                              setGradeDrafts((prev) => ({
                                ...prev,
                                [q.id]: { ...draft, feedback: e.target.value },
                              }))
                            }
                            placeholder="Explain mark breakdown or key correction..."
                            className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-sm"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="bg-white border-t border-brand-navy/10 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-brand-navy/65">
                Saving updates total marks, percentage, and pass/fail status immediately.
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setGradingRow(null)}
                  className="px-4 py-2 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingGrades}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5 hidden" />
                  {savingGrades ? 'Saving Marks...' : 'Save Marks & Recalculate'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

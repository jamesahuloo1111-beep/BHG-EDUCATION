import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { downloadExamResultsExcel, downloadExamResultsPdf } from '../../lib/examReports';
import { formatGhanaDateTime } from '../../lib/time';
import { ExamResultsPanel } from '../exams/ExamResultsPanel';
import { TeacherExamManager } from '../exams/TeacherExamManager';
import type { AdminExamsOverviewData, Course, ManagedExamListItem, OnlineExamStatus } from '../../types/lms';

interface AdminExamsPanelProps {
  courses: Course[];
}

type AdminExamSubTab = 'monitor' | 'results' | 'permissions' | 'create';

export const AdminExamsPanel: React.FC<AdminExamsPanelProps> = ({ courses }) => {
  const [data, setData] = useState<AdminExamsOverviewData | null>(null);
  const [subTab, setSubTab] = useState<AdminExamSubTab>('monitor');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeResultsExamId, setActiveResultsExamId] = useState<string | null>(null);
  const [savingTeacherId, setSavingTeacherId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [expandedViolationId, setExpandedViolationId] = useState<string | null>(null);

  const loadOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAdminExamsOverview();
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load examination administration data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleExamStatus = async (exam: ManagedExamListItem, nextStatus: OnlineExamStatus) => {
    setError('');
    setNotice('');
    try {
      await api.updateOnlineExam(exam.id, { status: nextStatus });
      setNotice(`Updated "${exam.title}" to ${nextStatus.toUpperCase()}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update examination status.');
    }
  };

  const handleDeleteExam = async (exam: ManagedExamListItem) => {
    setError('');
    setNotice('');
    try {
      await api.deleteOnlineExam(exam.id);
      setNotice(`Deleted examination "${exam.title}".`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete examination.');
    }
  };

  const handleExportExam = async (exam: ManagedExamListItem, format: 'pdf' | 'xlsx') => {
    setExportingId(exam.id);
    setError('');
    try {
      const res = await api.getExamResults(exam.id);
      if (format === 'pdf') {
        downloadExamResultsPdf(res.exam, res.results);
      } else {
        downloadExamResultsExcel(res.exam, res.results);
      }
      setNotice(`Downloaded ${format.toUpperCase()} report for "${exam.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export report.');
    } finally {
      setExportingId(null);
    }
  };

  const handleUpdateTeacherPermission = async (
    teacherId: string,
    teacherName: string,
    next: { canCreateExams: boolean; canPublishExams: boolean }
  ) => {
    setSavingTeacherId(teacherId);
    setError('');
    setNotice('');
    try {
      const res = await api.updateTeacherExamPermissions(teacherId, next);
      setData((prev) =>
        prev
          ? {
              ...prev,
              teachers: prev.teachers.map((t) =>
                t.id === teacherId ? { ...t, examPermissions: res.examPermissions } : t
              ),
            }
          : prev
      );
      setNotice(`Updated examination permissions for ${teacherName}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update teacher permissions.');
    } finally {
      setSavingTeacherId(null);
    }
  };

  if (activeResultsExamId) {
    return (
      <ExamResultsPanel
        examId={activeResultsExamId}
        onBack={() => {
          setActiveResultsExamId(null);
          loadOverview();
        }}
        onUpdated={() => loadOverview()}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & KPI Strip */}
      <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-gold mb-1">
              Administrator Examination Oversight
            </p>
            <h2 className="font-serif text-2xl font-bold text-brand-navy flex items-center gap-2">
              <ClipboardCheck className="w-6 h-6 text-brand-gold" /> Online Examinations, Results &amp; Permissions
            </h2>
            <p className="text-xs text-brand-navy/65 mt-1">
              Monitor every examination across B.H.G teachers, review student submissions and security violation logs,
              export PDF/Excel reports, and manage teacher examination permissions.
            </p>
          </div>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="min-h-10 inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh Data
          </button>
        </div>

        {data?.summary && (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Total Exams', value: data.summary.totalExams ?? 0 },
              { label: 'Published', value: data.summary.publishedExams ?? 0 },
              { label: 'Active Now', value: data.summary.activeAttempts ?? 0 },
              { label: 'Submissions', value: data.summary.submittedAttempts ?? 0 },
              { label: 'Pending Theory', value: data.summary.pendingTheoryGrading ?? 0, warn: (data.summary.pendingTheoryGrading ?? 0) > 0 },
              {
                label: 'Security Violations',
                value: data.summary.totalSecurityViolations ?? 0,
                danger: (data.summary.totalSecurityViolations ?? 0) > 0,
              },
            ].map((kpi) => (
              <div key={kpi.label} className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                <p className="text-[11px] text-brand-navy/60 font-medium">{kpi.label}</p>
                <p
                  className={`font-serif text-2xl font-bold tabular-nums mt-0.5 ${
                    kpi.danger ? 'text-red-700' : kpi.warn ? 'text-amber-800' : 'text-brand-navy'
                  }`}
                >
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>
        )}

        {notice && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
        )}

        {/* Sub-navigation */}
        <div className="inline-flex flex-wrap gap-1 p-1 bg-brand-offwhite border border-brand-navy/10 rounded-lg">
          {(
            [
              { id: 'monitor', label: `All Examinations (${Array.isArray(data?.exams) ? data.exams.length : 0})`, icon: ClipboardCheck },
              { id: 'results', label: `Recent Results & Violations (${Array.isArray(data?.recentResults) ? data.recentResults.length : 0})`, icon: ShieldAlert },
              { id: 'permissions', label: `Teacher Permissions (${Array.isArray(data?.teachers) ? data.teachers.length : 0})`, icon: UserCheck },
              { id: 'create', label: 'Create / Edit Exams', icon: BarChart3 },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors ${
                subTab === item.id ? 'bg-brand-navy text-white' : 'text-brand-navy/70 hover:text-brand-navy'
              }`}
            >
              <item.icon className="w-3.5 h-3.5" /> {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* SUBTAB 1: ALL EXAMINATIONS MONITOR */}
      {subTab === 'monitor' && (
        <div className="bg-white rounded-xl border border-brand-navy/10 overflow-hidden">
          {loading && !data ? (
            <p className="p-8 text-center text-sm text-brand-navy/60">Loading platform examinations...</p>
          ) : !data || !Array.isArray(data.exams) || data.exams.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-brand-navy/65">
                No online examinations have been created yet across the platform.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('create')}
                className="bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
              >
                Create First Examination
              </button>
            </div>
          ) : (
            <div className="divide-y divide-brand-navy/10">
              {data.exams.map((exam) => (
                <div key={exam.id} className="p-5 space-y-3 hover:bg-brand-offwhite/40 transition-colors">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold tabular-nums">
                        {exam.status} · {exam.kind === 'quiz' ? 'Quiz' : 'Exam'} · {exam.subject} · {exam.level} ·
                        Teacher: {exam.teacherName}
                      </p>
                      <h3 className="font-serif text-lg font-bold text-brand-navy">{exam.title}</h3>
                      <p className="text-xs text-brand-navy/70 tabular-nums">
                        {exam.durationMinutes} mins · {Array.isArray(exam.questions) ? exam.questions.length : 0} Qs · {exam.totalMarks} marks · Opens{' '}
                        {formatGhanaDateTime(exam.startsAt)} · Closes {formatGhanaDateTime(exam.closesAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
                      <div>
                        <span className="block text-[10px] uppercase text-brand-navy/55">Submissions</span>
                        <strong className="text-sm text-brand-navy">
                          {exam.metrics?.submittedCount ?? 0}/{exam.metrics?.assignedStudentsCount ?? 0}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-brand-navy/55">Average</span>
                        <strong className="text-sm text-brand-navy">
                          {(exam.metrics?.submittedCount ?? 0) > 0 ? `${exam.metrics?.averagePercentage ?? 0}%` : '—'}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-brand-navy/55">Violations</span>
                        <strong
                          className={`text-sm ${
                            (exam.metrics?.totalViolations ?? 0) > 0 ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {exam.metrics?.totalViolations ?? 0}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-navy/8">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveResultsExamId(exam.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
                      >
                        <BarChart3 className="w-3.5 h-3.5" /> Inspect Results &amp; Violations
                      </button>
                      <button
                        type="button"
                        disabled={exportingId === exam.id}
                        onClick={() => handleExportExam(exam, 'pdf')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy"
                      >
                        <FileText className="w-3.5 h-3.5 text-brand-gold" /> PDF
                      </button>
                      <button
                        type="button"
                        disabled={exportingId === exam.id}
                        onClick={() => handleExportExam(exam, 'xlsx')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Excel
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {exam.status !== 'published' && (
                        <button
                          type="button"
                          onClick={() => handleExamStatus(exam, 'published')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                        >
                          Publish
                        </button>
                      )}
                      {exam.status === 'published' && (
                        <button
                          type="button"
                          onClick={() => handleExamStatus(exam, 'closed')}
                          className="px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold"
                        >
                          Force Close
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteExam(exam)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 2: RECENT RESULTS & SECURITY VIOLATIONS */}
      {subTab === 'results' && data && (
        <div className="bg-white rounded-xl border border-brand-navy/10 overflow-hidden">
          {!Array.isArray(data.recentResults) || data.recentResults.length === 0 ? (
            <p className="p-8 text-center text-sm text-brand-navy/65">
              No student examination submissions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-brand-offwhite border-b border-brand-navy/10 text-brand-navy/70 uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4 font-semibold">Student</th>
                    <th className="py-3 px-4 font-semibold">Student ID</th>
                    <th className="py-3 px-4 font-semibold">Examination &amp; Subject</th>
                    <th className="py-3 px-4 font-semibold">Score</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Submitted</th>
                    <th className="py-3 px-4 font-semibold">Violations</th>
                    <th className="py-3 px-4 font-semibold text-right">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-navy/10">
                  {data.recentResults.map((row) => {
                    const isOpen = expandedViolationId === row.attemptId;
                    const violations = Array.isArray(row.violations) ? row.violations : [];
                    return (
                      <React.Fragment key={row.attemptId}>
                        <tr className="hover:bg-brand-offwhite/50">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-brand-navy">{row.studentName}</p>
                            <p className="text-[11px] text-brand-navy/60">{row.studentGradeLevel}</p>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-brand-navy">{row.studentCode}</td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-brand-navy">{row.examTitle}</p>
                            <p className="text-[11px] text-brand-navy/60">{row.subject}</p>
                          </td>
                          <td className="py-3 px-4 font-semibold tabular-nums text-brand-navy">
                            {row.totalMarksObtained}/{row.totalMarksPossible} ({row.percentage}%)
                          </td>
                          <td className="py-3 px-4">
                            {row.awaitingTheoryGrading ? (
                              <span className="text-amber-800 font-semibold">Pending Theory</span>
                            ) : row.passed ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" /> PASS
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                                <XCircle className="w-3.5 h-3.5" /> FAIL
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 tabular-nums text-brand-navy/75">
                            {row.submittedAt ? formatGhanaDateTime(row.submittedAt) : 'Active'}
                          </td>
                          <td className="py-3 px-4 tabular-nums">
                            {row.violationCount > 0 ? (
                              <button
                                type="button"
                                onClick={() => setExpandedViolationId(isOpen ? null : row.attemptId)}
                                className="inline-flex items-center gap-1 text-red-700 font-semibold hover:underline"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" /> {row.violationCount}{' '}
                                {isOpen ? 'Hide' : 'Log'}
                              </button>
                            ) : (
                              <span className="text-emerald-700">0</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => setActiveResultsExamId(row.examId)}
                              className="text-xs font-semibold text-brand-navy hover:text-brand-gold underline"
                            >
                              Open Exam
                            </button>
                          </td>
                        </tr>
                        {isOpen && violations.length > 0 && (
                          <tr className="bg-red-50/40">
                            <td colSpan={8} className="px-6 py-3.5">
                              <ul className="space-y-1 text-xs text-red-950">
                                {violations.map((v) => (
                                  <li key={v.id} className="tabular-nums">
                                    <span className="font-mono text-red-800 mr-2">
                                      {formatGhanaDateTime(v.occurredAt)}
                                    </span>
                                    <strong className="uppercase mr-1.5">{String(v.type || '').replace(/_/g, ' ')}:</strong>
                                    {v.detail}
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
      )}

      {/* SUBTAB 3: TEACHER EXAMINATION PERMISSIONS */}
      {subTab === 'permissions' && data && (
        <div className="bg-white rounded-xl border border-brand-navy/10 overflow-hidden">
          <div className="px-6 py-4 border-b border-brand-navy/10">
            <h3 className="font-serif text-lg font-bold text-brand-navy flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-brand-gold" /> Teacher Examination Permissions
            </h3>
            <p className="text-xs text-brand-navy/65 mt-0.5">
              Control which verified teachers can create examinations and whether they can publish directly to students
              or require Administrator review.
            </p>
          </div>
          {!Array.isArray(data.teachers) || data.teachers.length === 0 ? (
            <p className="p-8 text-center text-sm text-brand-navy/65">No teacher accounts registered yet.</p>
          ) : (
            <div className="divide-y divide-brand-navy/10">
              {data.teachers.map((t) => {
                const saving = savingTeacherId === t.id;
                const canCreate = Boolean(t.examPermissions?.canCreateExams);
                const canPublish = Boolean(t.examPermissions?.canPublishExams);
                return (
                  <div
                    key={t.id}
                    className="p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-brand-offwhite/40"
                  >
                    <div>
                      <p className="font-semibold text-sm text-brand-navy">
                        {t.name}{' '}
                        <span className="text-xs font-normal text-brand-navy/60">({t.email})</span>
                      </p>
                      <p className="text-xs text-brand-navy/65 tabular-nums mt-0.5">
                        Status: {t.isSuspended ? 'Suspended' : t.teacherStatus} · {t.assignedSubjectsCount} Assigned
                        Subject(s) · {t.examsCreatedCount} Exam(s) Created
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-brand-navy">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={saving}
                          checked={canCreate}
                          onChange={(e) =>
                            handleUpdateTeacherPermission(t.id, t.name, {
                              canCreateExams: e.target.checked,
                              canPublishExams: e.target.checked ? canPublish : false,
                            })
                          }
                        />
                        Can Create Exams
                      </label>

                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={saving || !canCreate}
                          checked={canPublish}
                          onChange={(e) =>
                            handleUpdateTeacherPermission(t.id, t.name, {
                              canCreateExams: canCreate,
                              canPublishExams: e.target.checked,
                            })
                          }
                        />
                        Can Publish Directly
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUBTAB 4: ADMIN CREATE / EDIT EXAMS */}
      {subTab === 'create' && (
        <TeacherExamManager assignedSubjects={[]} courses={courses} isAdmin={true} />
      )}
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Eye,
  FileText,
  Filter,
  GraduationCap,
  History,
  Mail,
  Phone,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import type {
  AdminUserManagementOverviewResponse,
  ManagedTeacherRecord,
  SchedulingCatalogSubject,
  TeacherVerificationCategory,
  TeacherVerificationStatus,
} from '../../types/lms';

const TEACHER_CATEGORY_META: Record<
  TeacherVerificationCategory,
  { label: string; badgeClass: string }
> = {
  pending: {
    label: 'Pending Verification',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  approved: {
    label: 'Approved & Verified',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  rejected: {
    label: 'Rejected',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  suspended: {
    label: 'Suspended',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
};

interface AdminTeacherManagementPanelProps {
  data: AdminUserManagementOverviewResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onOpenScheduleTab?: () => void;
  initialCategory?: 'all' | TeacherVerificationCategory;
  initialOnlyWithAssignments?: boolean;
  filterNonce?: number;
}

const PAGE_SIZE = 10;

export const AdminTeacherManagementPanel: React.FC<AdminTeacherManagementPanelProps> = ({
  data,
  loading,
  onRefresh,
  onOpenScheduleTab,
  initialCategory = 'all',
  initialOnlyWithAssignments = false,
  filterNonce = 0,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | TeacherVerificationCategory>(
    initialCategory
  );
  const [onlyWithAssignments, setOnlyWithAssignments] = useState(initialOnlyWithAssignments);
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modals
  const [reviewTeacher, setReviewTeacher] = useState<ManagedTeacherRecord | null>(null);
  const [mediaState, setMediaState] = useState<{
    loading: boolean;
    cvUrl?: string;
    cvMime?: string;
    videoUrl?: string;
    error?: string;
  }>({ loading: false });

  const [subjectsTeacher, setSubjectsTeacher] = useState<ManagedTeacherRecord | null>(null);
  const [selectedSubjectKeys, setSelectedSubjectKeys] = useState<string[]>([]);
  const [subjectSearch, setSubjectSearch] = useState('');

  const [editTeacher, setEditTeacher] = useState<ManagedTeacherRecord | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    phone: '',
    schoolOrInstitution: '',
    qualifications: '',
    subjectSpecialization: '',
    dateOfBirth: '',
    teacherStatus: 'Verified' as TeacherVerificationStatus,
    isSuspended: false,
    editNote: '',
  });

  const [reasonModal, setReasonModal] = useState<{
    teacher: ManagedTeacherRecord;
    action: 'reject' | 'suspend';
    reason: string;
  } | null>(null);

  useEffect(() => {
    setCategoryFilter(initialCategory);
    setOnlyWithAssignments(initialOnlyWithAssignments);
    setPage(1);
  }, [initialCategory, initialOnlyWithAssignments, filterNonce]);

  const teachers = data?.teachers ?? [];
  const catalogSubjects = data?.catalogSubjects ?? [];

  const categoryCounts = useMemo(() => {
    const counts = { all: teachers.length, pending: 0, approved: 0, rejected: 0, suspended: 0 };
    for (const t of teachers) {
      counts[t.verificationCategory] += 1;
    }
    return counts;
  }, [teachers]);

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teachers.filter((t) => {
      if (categoryFilter !== 'all' && t.verificationCategory !== categoryFilter) return false;
      if (
        onlyWithAssignments &&
        t.activeSubjectAssignments.length === 0 &&
        t.assignedLessonsCount === 0
      ) {
        return false;
      }
      if (
        subjectFilter !== 'all' &&
        !t.activeSubjectAssignments.some((a) => a.subjectKey === subjectFilter) &&
        !t.qualifiedSubjects.some((qs) => qs.subjectKey === subjectFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = `${t.name} ${t.email} ${t.phone || ''} ${t.subjectSpecialization || ''} ${t.applicationReference || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [teachers, categoryFilter, onlyWithAssignments, subjectFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredTeachers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedTeachers = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredTeachers.slice(start, start + PAGE_SIZE);
  }, [filteredTeachers, safePage]);

  const groupedCatalog = useMemo(() => {
    const q = subjectSearch.trim().toLowerCase();
    const groups = new Map<string, SchedulingCatalogSubject[]>();
    for (const item of catalogSubjects) {
      if (q) {
        const hay = `${item.subjectName} ${item.level} ${item.category} ${item.programme || ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const key = item.programme
        ? `${item.level} · ${item.programme} (${item.category})`
        : `${item.level} · ${item.category}`;
      const list = groups.get(key) || [];
      list.push(item);
      groups.set(key, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [catalogSubjects, subjectSearch]);

  const showSuccess = (text: string) => setFeedback({ type: 'success', text });
  const showError = (text: string) => setFeedback({ type: 'error', text });

  const handleOpenReview = async (teacher: ManagedTeacherRecord) => {
    setReviewTeacher(teacher);
    setMediaState({ loading: true });
    try {
      let cvUrl: string | undefined;
      let cvMime: string | undefined;
      let videoUrl: string | undefined;

      if (teacher.applicationId && teacher.cvDocument) {
        const cvAccess = await api.getTeacherMediaAccess(
          teacher.applicationId,
          teacher.cvDocument.id
        );
        cvUrl = cvAccess.streamUrl;
        cvMime = teacher.cvDocument.mimeType;
      }
      if (teacher.applicationId && teacher.introVideo) {
        const vidAccess = await api.getTeacherMediaAccess(
          teacher.applicationId,
          teacher.introVideo.id
        );
        videoUrl = vidAccess.streamUrl;
      }
      setMediaState({ loading: false, cvUrl, cvMime, videoUrl });
    } catch (err) {
      setMediaState({
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to load submitted media preview.',
      });
    }
  };

  const handleDownloadCv = async (teacher: ManagedTeacherRecord) => {
    if (!teacher.applicationId || !teacher.cvDocument) return;
    try {
      await api.downloadTeacherMediaBlob(
        teacher.applicationId,
        teacher.cvDocument.id,
        teacher.cvDocument.originalName || `${teacher.name}-CV.pdf`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to download CV file.');
    }
  };

  const handleQuickStatus = async (
    teacher: ManagedTeacherRecord,
    action: 'approve' | 'reinstate'
  ) => {
    setBusyId(teacher.id);
    setFeedback(null);
    try {
      await api.updateTeacherVerificationStatus(teacher.id, { action });
      await onRefresh();
      showSuccess(
        action === 'approve'
          ? `${teacher.name} is now Approved & Verified and can access teaching functions.`
          : `${teacher.name} has been reinstated.`
      );
      if (reviewTeacher?.id === teacher.id) {
        setReviewTeacher(null);
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update teacher status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReasonStatus = async () => {
    if (!reasonModal) return;
    setBusyId(reasonModal.teacher.id);
    setFeedback(null);
    try {
      await api.updateTeacherVerificationStatus(reasonModal.teacher.id, {
        action: reasonModal.action,
        reason: reasonModal.reason.trim() || undefined,
      });
      await onRefresh();
      showSuccess(
        reasonModal.action === 'reject'
          ? `${reasonModal.teacher.name}'s application was rejected.`
          : `${reasonModal.teacher.name} has been suspended from teaching access.`
      );
      setReasonModal(null);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update teacher status.');
    } finally {
      setBusyId(null);
    }
  };

  const openSubjectsModal = (teacher: ManagedTeacherRecord) => {
    setSubjectsTeacher(teacher);
    setSelectedSubjectKeys(teacher.activeSubjectAssignments.map((a) => a.subjectKey));
    setSubjectSearch('');
  };

  const handleSaveTeacherSubjects = async () => {
    if (!subjectsTeacher) return;
    setBusyId(subjectsTeacher.id);
    setFeedback(null);
    try {
      await api.allocateTeacherSubjects(subjectsTeacher.id, {
        subjectKeys: selectedSubjectKeys,
      });
      await onRefresh();
      showSuccess(
        `Assigned ${selectedSubjectKeys.length} subject${selectedSubjectKeys.length === 1 ? '' : 's'} to ${subjectsTeacher.name}.`
      );
      setSubjectsTeacher(null);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to allocate teacher subjects.');
    } finally {
      setBusyId(null);
    }
  };

  const openEditModal = (teacher: ManagedTeacherRecord) => {
    setEditTeacher(teacher);
    setEditForm({
      name: teacher.name,
      email: teacher.email,
      phone: teacher.phone || '',
      schoolOrInstitution: teacher.schoolOrInstitution || '',
      qualifications: teacher.qualifications || teacher.highestQualification || '',
      subjectSpecialization: teacher.subjectSpecialization || '',
      dateOfBirth: teacher.dateOfBirth || '',
      teacherStatus: teacher.teacherStatus,
      isSuspended: teacher.isSuspended,
      editNote: '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTeacher) return;
    setBusyId(editTeacher.id);
    setFeedback(null);
    try {
      const res = await api.editManagedTeacher(editTeacher.id, {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        schoolOrInstitution: editForm.schoolOrInstitution.trim(),
        qualifications: editForm.qualifications.trim(),
        subjectSpecialization: editForm.subjectSpecialization.trim(),
        dateOfBirth: editForm.dateOfBirth.trim() || undefined,
        teacherStatus: editForm.teacherStatus,
        isSuspended: editForm.isSuspended,
        editNote: editForm.editNote.trim() || undefined,
      });
      await onRefresh();
      showSuccess(
        `Saved teacher profile updates for ${res.teacher.name}${res.changedFields.length > 0 ? ` (${res.changedFields.length} field${res.changedFields.length === 1 ? '' : 's'})` : ''}.`
      );
      setEditTeacher(null);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update teacher profile.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-brand-navy flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-brand-gold" />
              Teacher Management, Verification & Subject Allocation
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Review submitted CVs and self-introduction videos, verify faculty applications, allocate authorized teaching subjects, and manage class assignments.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onOpenScheduleTab && (
              <button
                type="button"
                onClick={onOpenScheduleTab}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-brand-navy text-white text-xs font-semibold hover:bg-brand-navy/90"
              >
                <Calendar className="w-3.5 h-3.5" />
                Assign Class Schedules
              </button>
            )}
            <button
              type="button"
              onClick={() => onRefresh()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Sync Teachers
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm flex items-start justify-between gap-3 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-start gap-2">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="opacity-70 hover:opacity-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-2 mb-4">
          {(
            [
              { id: 'all', label: 'All Teachers', count: categoryCounts.all },
              { id: 'pending', label: 'Pending Verification', count: categoryCounts.pending },
              { id: 'approved', label: 'Approved Teachers', count: categoryCounts.approved },
              { id: 'rejected', label: 'Rejected Applications', count: categoryCounts.rejected },
              { id: 'suspended', label: 'Suspended Teachers', count: categoryCounts.suspended },
            ] as const
          ).map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(tab.id);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-brand-navy text-white border-brand-navy'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search & Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search teacher name, email, phone..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-gold"
            />
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-brand-gold"
          >
            <option value="all">All Subjects</option>
            {catalogSubjects.map((sub) => (
              <option key={sub.subjectKey} value={sub.subjectKey}>
                {sub.subjectName} ({sub.level})
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-2 px-3 py-2 border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-700 bg-slate-50 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyWithAssignments}
              onChange={(e) => {
                setOnlyWithAssignments(e.target.checked);
                setPage(1);
              }}
              className="rounded border-slate-300 text-brand-navy focus:ring-brand-gold"
            />
            Only Teachers with Active Assignments
          </label>
        </div>
      </div>

      {/* Teacher List */}
      <div className="space-y-3">
        {loading && teachers.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            Loading teacher applications & faculty records...
          </div>
        ) : paginatedTeachers.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <Filter className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">
              No teachers match the current filters.
            </p>
          </div>
        ) : (
          paginatedTeachers.map((teacher) => {
            const statusMeta = TEACHER_CATEGORY_META[teacher.verificationCategory];
            const isVerified = teacher.verificationCategory === 'approved';
            const isBusy = busyId === teacher.id;

            return (
              <div
                key={teacher.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs hover:border-slate-300 transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  {/* Left: Identity, CV/Video badges & Subjects */}
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-bold text-brand-navy">
                        {teacher.name}
                      </h3>
                      {teacher.applicationReference && (
                        <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                          {teacher.applicationReference}
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      {teacher.cvDocument && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                          <FileText className="w-3 h-3" />
                          CV Submitted
                        </span>
                      )}
                      {teacher.introVideo && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                          <Video className="w-3 h-3" />
                          Intro Video
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        {teacher.email}
                      </span>
                      {teacher.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {teacher.phone}
                        </span>
                      )}
                      {teacher.schoolOrInstitution && (
                        <span className="text-slate-600">{teacher.schoolOrInstitution}</span>
                      )}
                      <span className="font-semibold text-brand-navy/90">
                        Lessons Scheduled: {teacher.assignedLessonsCount} ({teacher.upcomingLessonsCount}{' '}
                        upcoming)
                      </span>
                      {teacher.availabilitySummary && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                          <Calendar className="w-3 h-3 text-brand-gold" />
                          {teacher.availabilitySummary}
                        </span>
                      )}
                    </div>

                    {/* Assigned Subjects */}
                    <div className="pt-1">
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">
                        Assigned Teaching Subjects ({teacher.activeSubjectAssignments.length}):
                      </div>
                      {teacher.activeSubjectAssignments.length === 0 ? (
                        <span className="text-xs text-slate-400 italic">
                          {isVerified
                            ? 'No active subjects assigned yet — click Assign Subjects.'
                            : 'Approve & verify teacher before assigning subjects.'}
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {teacher.activeSubjectAssignments.map((sub) => (
                            <span
                              key={sub.id}
                              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200"
                            >
                              <BookOpen className="w-3 h-3 text-emerald-600" />
                              {sub.subjectName} ({sub.level})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex flex-wrap items-center gap-1.5 lg:justify-end shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenReview(teacher)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 text-xs font-semibold hover:bg-purple-100"
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      Review CV & Video
                    </button>

                    {teacher.verificationCategory !== 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickStatus(
                            teacher,
                            teacher.verificationCategory === 'suspended' ? 'reinstate' : 'approve'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {teacher.verificationCategory === 'suspended' ? (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reinstate
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Approve
                          </>
                        )}
                      </button>
                    )}

                    {teacher.verificationCategory !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setReasonModal({ teacher, action: 'reject', reason: '' })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    )}

                    {teacher.verificationCategory !== 'suspended' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setReasonModal({ teacher, action: 'suspend', reason: '' })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-50 text-orange-700 border border-orange-200 text-xs font-semibold hover:bg-orange-100 disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Suspend
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy || !isVerified}
                      title={
                        isVerified
                          ? 'Assign or update subjects for this teacher'
                          : 'Teacher must be Approved & Verified first'
                      }
                      onClick={() => openSubjectsModal(teacher)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-navy text-white text-xs font-semibold hover:bg-brand-navy/90 disabled:opacity-40"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Assign Subjects
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(teacher)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 text-xs font-semibold hover:bg-slate-200 disabled:opacity-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Teacher
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {filteredTeachers.length > PAGE_SIZE && (
        <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
          <span className="text-slate-600">
            Showing {(safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filteredTeachers.length)} of {filteredTeachers.length}{' '}
            teachers
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <span className="font-semibold text-brand-navy">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Modal: Review Teacher Profile, CV, Self-Introduction Video & Audit History */}
      {reviewTeacher && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-xl">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-brand-navy flex items-center gap-2">
                  <Eye className="w-4 h-4 text-brand-gold" />
                  Teacher Verification Review — {reviewTeacher.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {reviewTeacher.email} ·{' '}
                  {TEACHER_CATEGORY_META[reviewTeacher.verificationCategory].label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTeacher(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-5 text-xs">
              {/* Identity Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                <div>
                  <span className="text-slate-500">Phone:</span>{' '}
                  <strong className="text-brand-navy">{reviewTeacher.phone || 'Not provided'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">School / Institution:</span>{' '}
                  <strong className="text-brand-navy">
                    {reviewTeacher.schoolOrInstitution || 'Not specified'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Qualifications:</span>{' '}
                  <strong className="text-brand-navy">
                    {reviewTeacher.qualifications ||
                      reviewTeacher.highestQualification ||
                      'Not specified'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Specialization:</span>{' '}
                  <strong className="text-brand-navy">
                    {reviewTeacher.subjectSpecialization || 'General'}
                  </strong>
                </div>
                {reviewTeacher.dateOfBirth && (
                  <div>
                    <span className="text-slate-500">Date of Birth:</span>{' '}
                    <strong className="text-brand-navy">{reviewTeacher.dateOfBirth}</strong>
                  </div>
                )}
                <div>
                  <span className="text-slate-500">Assigned Lessons:</span>{' '}
                  <strong className="text-brand-navy">
                    {reviewTeacher.assignedLessonsCount} total ({reviewTeacher.upcomingLessonsCount}{' '}
                    upcoming)
                  </strong>
                </div>
                {reviewTeacher.availabilitySummary && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Teaching Availability:</span>{' '}
                    <strong className="text-brand-navy">{reviewTeacher.availabilitySummary}</strong>
                  </div>
                )}
              </div>

              {/* Submitted CV & Self-Introduction Video */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-brand-navy flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-blue-600" />
                      Submitted CV / Resume
                    </h4>
                    {reviewTeacher.cvDocument && (
                      <button
                        type="button"
                        onClick={() => handleDownloadCv(reviewTeacher)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download CV
                      </button>
                    )}
                  </div>
                  {!reviewTeacher.cvDocument ? (
                    <p className="text-slate-500 italic">No CV file uploaded on application.</p>
                  ) : mediaState.loading ? (
                    <p className="text-slate-500">Loading CV preview...</p>
                  ) : mediaState.cvUrl ? (
                    <div className="space-y-2">
                      <div className="text-[11px] text-slate-600 truncate">
                        {reviewTeacher.cvDocument.originalName}
                      </div>
                      {mediaState.cvMime?.includes('pdf') ? (
                        <iframe
                          title={`CV preview for ${reviewTeacher.name}`}
                          src={mediaState.cvUrl}
                          className="w-full h-56 rounded-lg border border-slate-200 bg-slate-50"
                        />
                      ) : (
                        <a
                          href={mediaState.cvUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-50 text-blue-800 font-semibold hover:bg-blue-100"
                        >
                          <FileText className="w-4 h-4" />
                          Open Submitted CV Document
                        </a>
                      )}
                    </div>
                  ) : (
                    <p className="text-rose-600">{mediaState.error || 'Preview unavailable.'}</p>
                  )}
                </div>

                <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <h4 className="font-bold text-brand-navy flex items-center gap-1.5">
                    <Video className="w-4 h-4 text-purple-600" />
                    Self-Introduction Video
                  </h4>
                  {!reviewTeacher.introVideo ? (
                    <p className="text-slate-500 italic">
                      No self-introduction video uploaded on application.
                    </p>
                  ) : mediaState.loading ? (
                    <p className="text-slate-500">Loading video stream...</p>
                  ) : mediaState.videoUrl ? (
                    <video
                      controls
                      preload="metadata"
                      src={mediaState.videoUrl}
                      className="w-full max-h-56 rounded-lg bg-slate-950"
                    />
                  ) : (
                    <p className="text-rose-600">
                      {mediaState.error || 'Video stream unavailable.'}
                    </p>
                  )}
                </div>
              </div>

              {/* Assigned Lessons */}
              {reviewTeacher.assignedLessons.length > 0 && (
                <div>
                  <h4 className="font-bold text-brand-navy mb-2">
                    Assigned Class Schedules ({reviewTeacher.assignedLessons.length})
                  </h4>
                  <div className="space-y-1.5">
                    {reviewTeacher.assignedLessons.slice(0, 6).map((lesson) => (
                      <div
                        key={lesson.id}
                        className="flex flex-wrap items-center justify-between gap-2 border border-slate-200 rounded-lg px-3 py-2"
                      >
                        <div>
                          <span className="font-semibold text-brand-navy">{lesson.title}</span>
                          <span className="text-slate-500">
                            {' '}
                            · {lesson.subjectName} ({lesson.level})
                          </span>
                        </div>
                        <span className="text-slate-600">
                          {lesson.scheduledDate} · {lesson.startTime}–{lesson.endTime}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Audit History */}
              <div>
                <h4 className="font-bold text-brand-navy mb-2 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-brand-gold" />
                  Audit History ({reviewTeacher.auditHistory.length})
                </h4>
                {reviewTeacher.auditHistory.length === 0 ? (
                  <p className="text-slate-500">No administrative audit entries yet.</p>
                ) : (
                  <div className="space-y-2">
                    {reviewTeacher.auditHistory.map((log) => (
                      <div key={log.id} className="border border-slate-200 rounded-xl p-2.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-brand-navy">{log.action}</span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(log.createdAt).toLocaleString('en-GB')}
                          </span>
                        </div>
                        <div className="text-slate-600 mt-0.5">{log.details}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">By: {log.adminName}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {reviewTeacher.verificationCategory !== 'approved' && (
                  <button
                    type="button"
                    disabled={busyId === reviewTeacher.id}
                    onClick={() => handleQuickStatus(reviewTeacher, 'approve')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Approve & Verify Teacher
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setReviewTeacher(null)}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-brand-navy text-white hover:bg-brand-navy/90"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Reject / Suspend Teacher */}
      {reasonModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-brand-navy">
                {reasonModal.action === 'reject'
                  ? 'Reject Teacher Application'
                  : 'Suspend Teacher Account'}
              </h3>
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              {reasonModal.action === 'reject'
                ? `Rejecting ${reasonModal.teacher.name} blocks access to all teaching functions.`
                : `Suspending ${reasonModal.teacher.name} immediately pauses teaching access until reinstated.`}
            </p>
            <textarea
              rows={3}
              value={reasonModal.reason}
              onChange={(e) => setReasonModal({ ...reasonModal, reason: e.target.value })}
              placeholder="Enter reason for audit log..."
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === reasonModal.teacher.id}
                onClick={handleConfirmReasonStatus}
                className={`px-4 py-2 text-xs font-semibold rounded-xl text-white ${
                  reasonModal.action === 'reject'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-orange-600 hover:bg-orange-700'
                }`}
              >
                Confirm {reasonModal.action === 'reject' ? 'Rejection' : 'Suspension'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Assign Subjects to Verified Teacher */}
      {subjectsTeacher && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-xl">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-brand-navy">
                  Assign Teaching Subjects — {subjectsTeacher.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Teachers can only teach and manage classes for subjects allocated here. Selected:{' '}
                  {selectedSubjectKeys.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubjectsTeacher(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-100">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={subjectSearch}
                  onChange={(e) => setSubjectSearch(e.target.value)}
                  placeholder="Search B.H.G subjects..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              {groupedCatalog.map(([groupLabel, items]) => (
                <div key={groupLabel} className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {groupLabel}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {items.map((item) => {
                      const checked = selectedSubjectKeys.includes(item.subjectKey);
                      return (
                        <label
                          key={item.subjectKey}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer ${
                            checked
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setSelectedSubjectKeys((prev) =>
                                prev.includes(item.subjectKey)
                                  ? prev.filter((k) => k !== item.subjectKey)
                                  : [...prev, item.subjectKey]
                              );
                            }}
                            className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-500"
                          />
                          <span className="truncate">{item.subjectName}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-4 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedSubjectKeys([])}
                className="text-xs font-semibold text-rose-600 hover:underline"
              >
                Clear All
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubjectsTeacher(null)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyId === subjectsTeacher.id}
                  onClick={handleSaveTeacherSubjects}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-brand-navy text-white hover:bg-brand-navy/90 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Teacher Subjects
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Teacher Information */}
      {editTeacher && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl"
          >
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-brand-navy">
                  Edit Teacher Profile — {editTeacher.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Updates sync across faculty records, assignments, and schedules with full audit tracking.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTeacher(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                <input
                  required
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Email Address *</label>
                <input
                  required
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Phone Number</label>
                <input
                  type="text"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={editForm.dateOfBirth}
                  onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">School / Institution</label>
                <input
                  type="text"
                  value={editForm.schoolOrInstitution}
                  onChange={(e) =>
                    setEditForm({ ...editForm, schoolOrInstitution: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Qualifications</label>
                <input
                  type="text"
                  value={editForm.qualifications}
                  onChange={(e) => setEditForm({ ...editForm, qualifications: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Subject Specialization
                </label>
                <input
                  type="text"
                  value={editForm.subjectSpecialization}
                  onChange={(e) =>
                    setEditForm({ ...editForm, subjectSpecialization: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Verification Status</label>
                <select
                  value={editForm.teacherStatus}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      teacherStatus: e.target.value as TeacherVerificationStatus,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="Pending Verification">Pending Verification</option>
                  <option value="Verified">Approved & Verified</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>
              <div className="sm:col-span-2 flex items-center gap-2 pt-1">
                <input
                  id="teacher-suspended-toggle"
                  type="checkbox"
                  checked={editForm.isSuspended}
                  onChange={(e) => setEditForm({ ...editForm, isSuspended: e.target.checked })}
                  className="rounded border-slate-300"
                />
                <label htmlFor="teacher-suspended-toggle" className="font-semibold text-slate-700">
                  Account Suspended (blocks teaching functions)
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">Audit Note</label>
                <input
                  type="text"
                  value={editForm.editNote}
                  onChange={(e) => setEditForm({ ...editForm, editNote: e.target.value })}
                  placeholder="Optional note for audit trail..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTeacher(null)}
                className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === editTeacher.id}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-brand-navy text-white hover:bg-brand-navy/90 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Save Teacher Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

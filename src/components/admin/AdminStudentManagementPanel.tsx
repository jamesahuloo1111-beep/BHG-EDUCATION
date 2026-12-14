import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Edit3,
  Eye,
  Filter,
  History,
  Mail,
  Package,
  Phone,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import type {
  AdminUserManagementOverviewResponse,
  ManagedStudentRecord,
  PaymentMethod,
  SchedulingCatalogSubject,
  ShsProgramme,
  StudentActivationStage,
  StudentAdmissionStatus,
  StudentApprovalCategory,
  StudentPackageStatus,
} from '../../types/lms';

const GRADE_LEVEL_OPTIONS = [
  'Primary 1',
  'Primary 2',
  'Primary 3',
  'Primary 4',
  'Primary 5',
  'Primary 6',
  'JHS 1',
  'JHS 2',
  'JHS 3 (BECE)',
  'SHS 1',
  'SHS 2',
  'SHS 3 (WASSCE)',
];

const SHS_PROGRAMMES: ShsProgramme[] = ['Science', 'Business', 'General Arts'];

const PACKAGE_STATUS_META: Record<
  StudentPackageStatus,
  { label: string; badgeClass: string }
> = {
  not_registered: {
    label: 'Not Registered',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  pending: {
    label: 'Pending',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  active: {
    label: 'Active',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  expired: {
    label: 'Expired',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  suspended: {
    label: 'Suspended',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
};

const APPROVAL_CATEGORY_META: Record<
  StudentApprovalCategory,
  { label: string; badgeClass: string }
> = {
  pending: {
    label: 'Pending Approval',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  approved: {
    label: 'Approved',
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

const ACTIVATION_STAGE_META: Record<
  StudentActivationStage,
  { shortLabel: string; badgeClass: string }
> = {
  pending_approval: {
    shortLabel: 'Stage 1 · Pending Approval',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  approved_awaiting_payment: {
    shortLabel: 'Stage 2 · Awaiting Payment',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  payment_verified_awaiting_subjects: {
    shortLabel: 'Stage 3 · Awaiting Subjects',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  active: {
    shortLabel: 'Stage 5 · Active Account',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  rejected: {
    shortLabel: 'Rejected',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  suspended: {
    shortLabel: 'Suspended',
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
};

const MANUAL_PAYMENT_METHODS: PaymentMethod[] = [
  'MTN Mobile Money',
  'Telecel Cash',
  'AT Money',
  'Card / Bank Transfer',
  'Cash / Office Payment',
  'Other',
];

interface AdminStudentManagementPanelProps {
  data: AdminUserManagementOverviewResponse | null;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  initialCategory?: 'all' | StudentApprovalCategory;
  initialPackageFilter?: 'all' | StudentPackageStatus;
  initialActivationStage?: 'all' | StudentActivationStage;
  filterNonce?: number;
}

const PAGE_SIZE = 10;

export const AdminStudentManagementPanel: React.FC<AdminStudentManagementPanelProps> = ({
  data,
  loading,
  onRefresh,
  initialCategory = 'all',
  initialPackageFilter = 'all',
  initialActivationStage = 'all',
  filterNonce = 0,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | StudentApprovalCategory>(
    initialCategory
  );
  const [packageFilter, setPackageFilter] = useState<'all' | StudentPackageStatus>(
    initialPackageFilter
  );
  const [activationStageFilter, setActivationStageFilter] = useState<
    'all' | StudentActivationStage
  >(initialActivationStage);
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Modals
  const [profileStudent, setProfileStudent] = useState<ManagedStudentRecord | null>(null);
  const [subjectsStudent, setSubjectsStudent] = useState<ManagedStudentRecord | null>(null);
  const [selectedSubjectKeys, setSelectedSubjectKeys] = useState<string[]>([]);
  const [subjectSearch, setSubjectSearch] = useState('');

  const [editStudent, setEditStudent] = useState<ManagedStudentRecord | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    email: '',
    phone: '',
    parentContact: '',
    gradeLevel: 'JHS 1',
    shsProgramme: 'Science' as ShsProgramme,
    dateOfBirth: '',
    admissionStatus: 'approved' as StudentAdmissionStatus,
    tuitionPackageId: '',
    packageStatus: 'not_registered' as StudentPackageStatus,
    packageExpiresAt: '',
    editNote: '',
  });

  const [packageStudent, setPackageStudent] = useState<ManagedStudentRecord | null>(null);
  const [packageForm, setPackageForm] = useState({
    packageId: '',
    packageStatus: 'active' as StudentPackageStatus,
    packageExpiresAt: '',
    note: '',
  });

  const [reasonModal, setReasonModal] = useState<{
    student: ManagedStudentRecord;
    action: 'reject' | 'suspend';
    reason: string;
  } | null>(null);

  const [manualPaymentStudent, setManualPaymentStudent] = useState<ManagedStudentRecord | null>(
    null
  );
  const [manualPaymentForm, setManualPaymentForm] = useState({
    amountGhs: '250',
    paymentMethod: 'MTN Mobile Money' as PaymentMethod,
    transactionRef: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    packageId: '',
    payerPhone: '',
    notes: '',
    decision: 'approve' as 'approve' | 'reject',
  });

  useEffect(() => {
    setCategoryFilter(initialCategory);
    setPackageFilter(initialPackageFilter);
    setActivationStageFilter(initialActivationStage);
    setPage(1);
  }, [initialCategory, initialPackageFilter, initialActivationStage, filterNonce]);

  const students = data?.students ?? [];
  const standaloneAdmissions = data?.standaloneAdmissions ?? [];
  const catalogSubjects = data?.catalogSubjects ?? [];
  const packages = data?.packages ?? [];

  const categoryCounts = useMemo(() => {
    const counts = {
      all: students.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      suspended: 0,
      active: 0,
      awaitingPayment: 0,
      awaitingSubjects: 0,
    };
    for (const s of students) {
      counts[s.approvalCategory] += 1;
      if (s.activationStage === 'active') counts.active += 1;
      if (s.activationStage === 'approved_awaiting_payment') counts.awaitingPayment += 1;
      if (s.activationStage === 'payment_verified_awaiting_subjects') counts.awaitingSubjects += 1;
    }
    return counts;
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return students.filter((s) => {
      if (categoryFilter !== 'all' && s.approvalCategory !== categoryFilter) return false;
      if (activationStageFilter !== 'all' && s.activationStage !== activationStageFilter) {
        return false;
      }
      if (packageFilter !== 'all' && s.packageStatus !== packageFilter) return false;
      if (levelFilter !== 'all' && s.academicCategory !== levelFilter && s.gradeLevel !== levelFilter) {
        return false;
      }
      if (
        subjectFilter !== 'all' &&
        !s.assignedSubjects.some((sub) => sub.subjectKey === subjectFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = `${s.name} ${s.email} ${s.phone || ''} ${s.studentCode} ${s.gradeLevel} ${s.tuitionPackageName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    students,
    categoryFilter,
    activationStageFilter,
    packageFilter,
    levelFilter,
    subjectFilter,
    searchQuery,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedStudents = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStudents.slice(start, start + PAGE_SIZE);
  }, [filteredStudents, safePage]);

  const groupedCatalogForStudent = useMemo(() => {
    if (!subjectsStudent) return [];
    const q = subjectSearch.trim().toLowerCase();
    const list = catalogSubjects.filter((item) => {
      if (q) {
        const hay = `${item.subjectName} ${item.level} ${item.category} ${item.programme || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const groups = new Map<string, SchedulingCatalogSubject[]>();
    for (const item of list) {
      const label = item.programme
        ? `${item.level} · ${item.programme} (${item.category})`
        : `${item.level} · ${item.category}`;
      const existing = groups.get(label) || [];
      existing.push(item);
      groups.set(label, existing);
    }

    // Put the student's own track groups first
    return Array.from(groups.entries()).sort(([a], [b]) => {
      const aMatch = a.startsWith(subjectsStudent.academicCategory) ? 0 : 1;
      const bMatch = b.startsWith(subjectsStudent.academicCategory) ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      return a.localeCompare(b);
    });
  }, [catalogSubjects, subjectsStudent, subjectSearch]);

  const showSuccess = (text: string) => setFeedback({ type: 'success', text });
  const showError = (text: string) => setFeedback({ type: 'error', text });

  const handleQuickStatus = async (
    student: ManagedStudentRecord,
    action: 'approve' | 'reinstate'
  ) => {
    setBusyId(student.id);
    setFeedback(null);
    try {
      await api.updateStudentApprovalStatus(student.id, { action });
      await onRefresh();
      showSuccess(
        action === 'approve'
          ? `${student.name} has been approved and moved to Approved Students (Stage 2: Awaiting Payment Verification & Subject Allocation).`
          : `${student.name} has been reinstated to Approved Students.`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to update student status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveSelectedSubjects = async (student: ManagedStudentRecord) => {
    setBusyId(student.id);
    setFeedback(null);
    try {
      const res = await api.approveStudentSelectedSubjects(student.id);
      await onRefresh();
      const addedCount = res.addedSubjects.length;
      showSuccess(
        `Approved ${addedCount} registration-selected subject${addedCount === 1 ? '' : 's'} for ${student.name}.${
          res.student.isAccountActive
            ? ' Account is now fully Active.'
            : ` Current status: ${res.student.activationStageLabel}.`
        }`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to approve student-selected subjects.');
    } finally {
      setBusyId(null);
    }
  };

  const openManualPaymentModal = (student: ManagedStudentRecord) => {
    const matchedPkg =
      packages.find((p) => p.id === student.tuitionPackageId) ||
      packages.find((p) => p.name === student.tuitionPackageName) ||
      packages[0];
    setManualPaymentStudent(student);
    setManualPaymentForm({
      amountGhs: matchedPkg ? String(matchedPkg.priceGhs) : '250',
      paymentMethod: 'MTN Mobile Money',
      transactionRef: '',
      paymentDate: new Date().toISOString().slice(0, 10),
      packageId: matchedPkg?.id || '',
      payerPhone: student.phone || student.parentContact || '',
      notes: '',
      decision: 'approve',
    });
  };

  const handleSubmitManualPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualPaymentStudent) return;
    const numericAmount = Number(manualPaymentForm.amountGhs);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      showError('Please enter a valid payment amount in GHS greater than 0.');
      return;
    }
    setBusyId(manualPaymentStudent.id);
    setFeedback(null);
    try {
      const res = await api.recordManualStudentPayment(manualPaymentStudent.id, {
        amountGhs: numericAmount,
        paymentMethod: manualPaymentForm.paymentMethod,
        transactionRef: manualPaymentForm.transactionRef.trim(),
        paymentDate: manualPaymentForm.paymentDate || undefined,
        packageId: manualPaymentForm.packageId || undefined,
        payerPhone: manualPaymentForm.payerPhone.trim() || undefined,
        paymentNotes: manualPaymentForm.notes.trim() || undefined,
        decision: manualPaymentForm.decision,
      });
      await onRefresh();
      showSuccess(
        manualPaymentForm.decision === 'approve'
          ? `Verified ${manualPaymentForm.paymentMethod} payment (GHS ${numericAmount}, Ref: ${res.payment.transactionRef}) for ${manualPaymentStudent.name}. Status: ${res.student.activationStageLabel}.`
          : `Recorded rejected payment (Ref: ${res.payment.transactionRef}) for ${manualPaymentStudent.name}.`
      );
      setManualPaymentStudent(null);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to record manual payment.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmReasonStatus = async () => {
    if (!reasonModal) return;
    setBusyId(reasonModal.student.id);
    setFeedback(null);
    try {
      await api.updateStudentApprovalStatus(reasonModal.student.id, {
        action: reasonModal.action,
        reason: reasonModal.reason.trim() || undefined,
      });
      await onRefresh();
      showSuccess(
        reasonModal.action === 'reject'
          ? `${reasonModal.student.name}'s application has been marked as Rejected.`
          : `${reasonModal.student.name} has been suspended.`
      );
      setReasonModal(null);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to update student status.');
    } finally {
      setBusyId(null);
    }
  };

  const openSubjectModal = (student: ManagedStudentRecord) => {
    setSubjectsStudent(student);
    setSelectedSubjectKeys(student.assignedSubjects.map((s) => s.subjectKey));
    setSubjectSearch('');
  };

  const handleSaveSubjects = async () => {
    if (!subjectsStudent) return;
    setBusyId(subjectsStudent.id);
    setFeedback(null);
    try {
      await api.updateStudentSubjectEnrollments(subjectsStudent.id, selectedSubjectKeys);
      await onRefresh();
      showSuccess(
        `Updated allocated subjects for ${subjectsStudent.name} (${selectedSubjectKeys.length} subject${selectedSubjectKeys.length === 1 ? '' : 's'}).`
      );
      setSubjectsStudent(null);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to save student subject allocation.');
    } finally {
      setBusyId(null);
    }
  };

  const openEditModal = (student: ManagedStudentRecord) => {
    setEditStudent(student);
    setEditForm({
      name: student.name,
      email: student.email,
      phone: student.phone || '',
      parentContact: student.parentContact || '',
      gradeLevel: student.gradeLevel || 'JHS 1',
      shsProgramme: student.shsProgramme || 'Science',
      dateOfBirth: student.dateOfBirth || '',
      admissionStatus: student.admissionStatus,
      tuitionPackageId: student.tuitionPackageId || '',
      packageStatus: student.packageStatus,
      packageExpiresAt: student.packageExpiresAt ? student.packageExpiresAt.slice(0, 10) : '',
      editNote: '',
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editStudent) return;
    setBusyId(editStudent.id);
    setFeedback(null);
    try {
      const res = await api.editManagedStudent(editStudent.id, {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        parentContact: editForm.parentContact.trim(),
        gradeLevel: editForm.gradeLevel,
        shsProgramme: editForm.gradeLevel.toUpperCase().includes('SHS')
          ? editForm.shsProgramme
          : undefined,
        dateOfBirth: editForm.dateOfBirth.trim() || undefined,
        admissionStatus: editForm.admissionStatus,
        isSuspended: editForm.admissionStatus === 'suspended',
        tuitionPackageId: editForm.tuitionPackageId || undefined,
        packageStatus: editForm.packageStatus,
        packageExpiresAt: editForm.packageExpiresAt || undefined,
        editNote: editForm.editNote.trim() || undefined,
      });
      await onRefresh();
      showSuccess(
        `Saved updates for ${res.student.name}${res.changedFields.length > 0 ? ` (${res.changedFields.length} field${res.changedFields.length === 1 ? '' : 's'} updated)` : ''}.`
      );
      setEditStudent(null);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update student profile.');
    } finally {
      setBusyId(null);
    }
  };

  const openPackageModal = (student: ManagedStudentRecord) => {
    setPackageStudent(student);
    setPackageForm({
      packageId: student.tuitionPackageId || packages[0]?.id || '',
      packageStatus: student.packageStatus === 'active' ? 'active' : 'active',
      packageExpiresAt: student.packageExpiresAt ? student.packageExpiresAt.slice(0, 10) : '',
      note: '',
    });
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packageStudent) return;
    setBusyId(packageStudent.id);
    setFeedback(null);
    try {
      await api.updateStudentPackageAccess(packageStudent.id, {
        packageId: packageForm.packageId || undefined,
        packageStatus: packageForm.packageStatus,
        packageExpiresAt: packageForm.packageExpiresAt || undefined,
        note: packageForm.note.trim() || undefined,
      });
      await onRefresh();
      showSuccess(
        `Updated learning package for ${packageStudent.name} (${PACKAGE_STATUS_META[packageForm.packageStatus].label}).`
      );
      setPackageStudent(null);
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to update student package access.');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveStandaloneAdmission = async (admissionId: string, name: string) => {
    setBusyId(admissionId);
    setFeedback(null);
    try {
      const res = await api.approveStandaloneAdmission(admissionId);
      await onRefresh();
      showSuccess(
        `Approved admission for ${name} and linked student account ${res.student.studentCode}.${
          res.temporaryPassword ? ` Temporary password: ${res.temporaryPassword}` : ''
        }`
      );
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to approve admission application.');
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
              <Users className="w-5 h-5 text-brand-gold" />
              Student Management & Subject Allocation
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              Approve or review student applications, allocate subjects per approved student, edit records with audit logs, and manage learning package access separately.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sync Students
          </button>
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

        {/* Standalone Pending Admissions Banner (if any admission forms do not yet have a student user account) */}
        {standaloneAdmissions.length > 0 && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
            <div className="text-xs font-bold text-amber-900 mb-2 flex items-center gap-1.5">
              <Clock className="w-4 h-4" />
              {standaloneAdmissions.length} Pending Admission Form
              {standaloneAdmissions.length === 1 ? '' : 's'} Without a Linked Student Account
            </div>
            <div className="space-y-2">
              {standaloneAdmissions.map((adm) => (
                <div
                  key={adm.id}
                  className="bg-white border border-amber-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-brand-navy">{adm.applicantName}</span>{' '}
                    <span className="text-slate-500">({adm.contactEmail || adm.referenceCode})</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="text-slate-600">{adm.gradeLevel || 'General'}</span>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === adm.id}
                    onClick={() => handleApproveStandaloneAdmission(adm.id, adm.applicantName)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Approve & Create Approved Student
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Primary Section Tabs (Applications vs Approved Students vs Lifecycle Stages) */}
        <div className="flex flex-wrap gap-2 mb-3">
          {(
            [
              {
                id: 'pending',
                label: 'Student Applications (Pending)',
                count: categoryCounts.pending,
                cat: 'pending' as const,
                stage: 'all' as const,
              },
              {
                id: 'approved',
                label: 'Approved Students',
                count: categoryCounts.approved,
                cat: 'approved' as const,
                stage: 'all' as const,
              },
              {
                id: 'active',
                label: 'Active Students',
                count: categoryCounts.active,
                cat: 'approved' as const,
                stage: 'active' as const,
              },
              {
                id: 'awaiting_payment',
                label: 'Awaiting Payment',
                count: categoryCounts.awaitingPayment,
                cat: 'approved' as const,
                stage: 'approved_awaiting_payment' as const,
              },
              {
                id: 'awaiting_subjects',
                label: 'Awaiting Subjects',
                count: categoryCounts.awaitingSubjects,
                cat: 'approved' as const,
                stage: 'payment_verified_awaiting_subjects' as const,
              },
              {
                id: 'all',
                label: 'All Students',
                count: categoryCounts.all,
                cat: 'all' as const,
                stage: 'all' as const,
              },
              {
                id: 'rejected',
                label: 'Rejected',
                count: categoryCounts.rejected,
                cat: 'rejected' as const,
                stage: 'all' as const,
              },
              {
                id: 'suspended',
                label: 'Suspended',
                count: categoryCounts.suspended,
                cat: 'suspended' as const,
                stage: 'all' as const,
              },
            ]
          ).map((tab) => {
            const active = categoryFilter === tab.cat && activationStageFilter === tab.stage;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCategoryFilter(tab.cat);
                  setActivationStageFilter(tab.stage);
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email, phone..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-gold"
            />
          </div>

          <select
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-brand-gold"
          >
            <option value="all">All Academic Levels</option>
            <option value="Primary">Primary</option>
            <option value="JHS / BECE">JHS / BECE</option>
            <option value="SHS / WASSCE">SHS / WASSCE</option>
          </select>

          <select
            value={packageFilter}
            onChange={(e) => {
              setPackageFilter(e.target.value as 'all' | StudentPackageStatus);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-brand-gold"
          >
            <option value="all">All Package Statuses</option>
            <option value="not_registered">Package: Not Registered</option>
            <option value="pending">Package: Pending Verification</option>
            <option value="active">Package: Active</option>
            <option value="expired">Package: Expired</option>
            <option value="suspended">Package: Suspended</option>
          </select>

          <select
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-brand-gold"
          >
            <option value="all">All Assigned Subjects</option>
            {catalogSubjects.map((sub) => (
              <option key={sub.subjectKey} value={sub.subjectKey}>
                {sub.subjectName} ({sub.level})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Student Cards List */}
      <div className="space-y-3">
        {loading && students.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            Loading student records...
          </div>
        ) : paginatedStudents.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <Filter className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-700">
              No students match the current filters.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Adjust your search, category tab, academic level, or package filter to view more records.
            </p>
          </div>
        ) : (
          paginatedStudents.map((student) => {
            const approvalMeta = APPROVAL_CATEGORY_META[student.approvalCategory];
            const pkgMeta = PACKAGE_STATUS_META[student.packageStatus];
            const stageMeta =
              ACTIVATION_STAGE_META[student.activationStage] ||
              ACTIVATION_STAGE_META.pending_approval;
            const isApproved = student.approvalCategory === 'approved';
            const isBusy = busyId === student.id;
            const selectedRegSubjects = student.selectedSubjects || [];

            return (
              <div
                key={student.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs hover:border-slate-300 transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  {/* Left: Identity, 5-Stage Status, Package & Subjects */}
                  <div className="space-y-2.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm sm:text-base font-bold text-brand-navy">
                        {student.name}
                      </h3>
                      <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                        {student.studentCode}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${stageMeta.badgeClass}`}
                      >
                        {stageMeta.shortLabel}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${approvalMeta.badgeClass}`}
                      >
                        {approvalMeta.label}
                      </span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${pkgMeta.badgeClass}`}
                      >
                        Payment / Pkg: {student.isPaymentVerified ? 'Verified' : pkgMeta.label}
                        {student.tuitionPackageName ? ` · ${student.tuitionPackageName}` : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-slate-400" />
                        {student.email}
                      </span>
                      {student.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-slate-400" />
                          {student.phone}
                        </span>
                      )}
                      <span className="font-medium text-brand-navy/90">
                        {student.gradeLevel}
                        {student.shsProgramme ? ` (${student.shsProgramme})` : ''}
                      </span>
                      <span className="text-slate-500">
                        Registered:{' '}
                        {new Date(student.applicationDate).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                      {student.verifiedPaymentsCount > 0 && (
                        <span className="text-emerald-700 font-semibold">
                          {student.verifiedPaymentsCount} Verified Payment
                          {student.verifiedPaymentsCount === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>

                    {/* Registration-Selected Subjects */}
                    {selectedRegSubjects.length > 0 && (
                      <div className="rounded-xl bg-amber-50/60 border border-amber-200/80 px-3 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <span className="text-[11px] font-bold text-amber-900">
                            Selected During Registration ({selectedRegSubjects.length}):
                          </span>
                          {isApproved && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApproveSelectedSubjects(student)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-brand-navy text-white text-[11px] font-semibold hover:bg-brand-gold transition-colors disabled:opacity-50"
                            >
                              <Sparkles className="w-3 h-3" />
                              Approve Selected Subjects
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedRegSubjects.map((subj) => (
                            <span
                              key={subj}
                              className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-white text-amber-950 border border-amber-200"
                            >
                              {subj}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Assigned Subjects */}
                    <div>
                      <div className="text-[11px] font-semibold text-slate-500 mb-1">
                        Allocated Subjects ({student.assignedSubjects.length}):
                      </div>
                      {student.assignedSubjects.length === 0 ? (
                        <span className="text-xs text-slate-400 italic">
                          {isApproved
                            ? 'No subjects allocated yet — click Assign Subjects or Approve Selected Subjects.'
                            : 'Approve student first to allocate subjects.'}
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {student.assignedSubjects.map((sub) => (
                            <span
                              key={sub.id}
                              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-lg bg-brand-navy/5 text-brand-navy border border-brand-navy/15"
                            >
                              <BookOpen className="w-3 h-3 text-brand-gold" />
                              {sub.subjectName}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right: Action Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 lg:justify-end shrink-0">
                    {student.approvalCategory !== 'approved' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleQuickStatus(
                            student,
                            student.approvalCategory === 'suspended' ? 'reinstate' : 'approve'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {student.approvalCategory === 'suspended' ? (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reinstate
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approve
                          </>
                        )}
                      </button>
                    )}

                    {student.approvalCategory !== 'rejected' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setReasonModal({ student, action: 'reject', reason: '' })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Reject
                      </button>
                    )}

                    {student.approvalCategory !== 'suspended' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          setReasonModal({ student, action: 'suspend', reason: '' })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-orange-50 text-orange-700 border border-orange-200 text-xs font-semibold hover:bg-orange-100 disabled:opacity-50"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Suspend
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isBusy || !isApproved}
                      title={
                        isApproved
                          ? 'Record and verify a direct Mobile Money, Bank Transfer, or Cash payment'
                          : 'Approve student first before verifying payments'
                      }
                      onClick={() => openManualPaymentModal(student)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 disabled:opacity-40"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Verify Payment
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || !isApproved}
                      title={
                        isApproved
                          ? 'Assign or update subjects for this student'
                          : 'Approve student first before assigning subjects'
                      }
                      onClick={() => openSubjectModal(student)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-brand-navy text-white text-xs font-semibold hover:bg-brand-navy/90 disabled:opacity-40"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Assign Subjects
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openPackageModal(student)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-semibold hover:bg-indigo-100 disabled:opacity-50"
                    >
                      <Package className="w-3.5 h-3.5" />
                      Package
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openEditModal(student)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 text-xs font-semibold hover:bg-slate-200 disabled:opacity-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Student
                    </button>

                    <button
                      type="button"
                      onClick={() => setProfileStudent(student)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white text-slate-700 border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Profile
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {filteredStudents.length > PAGE_SIZE && (
        <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
          <span className="text-slate-600">
            Showing {(safePage - 1) * PAGE_SIZE + 1}–
            {Math.min(safePage * PAGE_SIZE, filteredStudents.length)} of {filteredStudents.length}{' '}
            students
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

      {/* Modal: Reject / Suspend Reason */}
      {reasonModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-brand-navy">
                {reasonModal.action === 'reject'
                  ? 'Reject Student Application'
                  : 'Suspend Student Account'}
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
                ? `Rejecting ${reasonModal.student.name} will move them to Rejected Applications and prevent package enrollment until approved.`
                : `Suspending ${reasonModal.student.name} will restrict active portal access until reinstated.`}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason / Administrative Note
              </label>
              <textarea
                rows={3}
                value={reasonModal.reason}
                onChange={(e) =>
                  setReasonModal({ ...reasonModal, reason: e.target.value })
                }
                placeholder="Enter a clear reason for the audit log and student notice..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-gold"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReasonModal(null)}
                className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === reasonModal.student.id}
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

      {/* Modal: Assign Subjects */}
      {subjectsStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-xl">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-brand-navy">
                  Allocate Subjects — {subjectsStudent.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {subjectsStudent.gradeLevel} ({subjectsStudent.academicCategory}) · Selected:{' '}
                  {selectedSubjectKeys.length} subject
                  {selectedSubjectKeys.length === 1 ? '' : 's'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubjectsStudent(null)}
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
                  placeholder="Filter B.H.G subjects by name, level, or category..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand-gold"
                />
              </div>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              {groupedCatalogForStudent.map(([groupLabel, items]) => (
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
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'bg-brand-navy/5 border-brand-navy/40 text-brand-navy font-semibold'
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
                            className="rounded border-slate-300 text-brand-navy focus:ring-brand-gold"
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
                  onClick={() => setSubjectsStudent(null)}
                  className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busyId === subjectsStudent.id}
                  onClick={handleSaveSubjects}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-brand-navy text-white hover:bg-brand-navy/90 disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save Subject Allocation
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Student */}
      {editStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-xl"
          >
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-brand-navy">
                  Edit Student Information — {editStudent.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Changes persist immediately to the database and are recorded in the Audit Log.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditStudent(null)}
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
                  placeholder="e.g. 0244 000 000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Parent / Guardian Contact</label>
                <input
                  type="text"
                  value={editForm.parentContact}
                  onChange={(e) => setEditForm({ ...editForm, parentContact: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Academic Level / Class</label>
                <select
                  value={editForm.gradeLevel}
                  onChange={(e) => setEditForm({ ...editForm, gradeLevel: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  {GRADE_LEVEL_OPTIONS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>
              {editForm.gradeLevel.toUpperCase().includes('SHS') && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">SHS Programme</label>
                  <select
                    value={editForm.shsProgramme}
                    onChange={(e) =>
                      setEditForm({ ...editForm, shsProgramme: e.target.value as ShsProgramme })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    {SHS_PROGRAMMES.map((prog) => (
                      <option key={prog} value={prog}>
                        {prog}
                      </option>
                    ))}
                  </select>
                </div>
              )}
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
                <label className="block font-semibold text-slate-700 mb-1">Approval / Enrollment Status</label>
                <select
                  value={editForm.admissionStatus}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      admissionStatus: e.target.value as StudentAdmissionStatus,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="pending_review">Pending Approval</option>
                  <option value="approved">Approved</option>
                  <option value="enrolled">Approved / Enrolled</option>
                  <option value="waitlisted">Waitlisted</option>
                  <option value="rejected">Rejected</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Learning Package</label>
                <select
                  value={editForm.tuitionPackageId}
                  onChange={(e) => setEditForm({ ...editForm, tuitionPackageId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">No Package Assigned</option>
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.name} (GHS {pkg.priceGhs})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Package Status (Independent of Approval)
                </label>
                <select
                  value={editForm.packageStatus}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      packageStatus: e.target.value as StudentPackageStatus,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="not_registered">Not Registered</option>
                  <option value="pending">Pending Verification</option>
                  <option value="active">Active</option>
                  <option value="expired">Expired</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Package Expiry Date (Optional)
                </label>
                <input
                  type="date"
                  value={editForm.packageExpiresAt}
                  onChange={(e) => setEditForm({ ...editForm, packageExpiresAt: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Audit Note (Optional)
                </label>
                <input
                  type="text"
                  value={editForm.editNote}
                  onChange={(e) => setEditForm({ ...editForm, editNote: e.target.value })}
                  placeholder="Reason for updating student details..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditStudent(null)}
                className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === editStudent.id}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-brand-navy text-white hover:bg-brand-navy/90 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Save Student Changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Package Access Management */}
      {packageStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePackage}
            className="bg-white rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-brand-navy">
                  Learning Package Access — {packageStudent.name}
                </h3>
                <p className="text-slate-500">
                  Student approval and package activation are tracked separately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPackageStudent(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {packageStudent.approvalCategory !== 'approved' && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-900">
                This student is currently{' '}
                <strong>{APPROVAL_CATEGORY_META[packageStudent.approvalCategory].label}</strong>.
                Approve the student before activating a learning package.
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Learning Package</label>
              <select
                value={packageForm.packageId}
                onChange={(e) => setPackageForm({ ...packageForm, packageId: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option value="">None / Unassigned</option>
                {packages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {pkg.name} — GHS {pkg.priceGhs}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Package Status</label>
              <select
                value={packageForm.packageStatus}
                onChange={(e) =>
                  setPackageForm({
                    ...packageForm,
                    packageStatus: e.target.value as StudentPackageStatus,
                  })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
              >
                <option value="not_registered">Not Registered</option>
                <option value="pending">Pending Verification</option>
                <option value="active">Active (Unlock Access)</option>
                <option value="expired">Expired</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Expiry Date (Optional)
              </label>
              <input
                type="date"
                value={packageForm.packageExpiresAt}
                onChange={(e) =>
                  setPackageForm({ ...packageForm, packageExpiresAt: e.target.value })
                }
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Admin Note</label>
              <input
                type="text"
                value={packageForm.note}
                onChange={(e) => setPackageForm({ ...packageForm, note: e.target.value })}
                placeholder="e.g. Verified MoMo receipt or scholarship activation"
                className="w-full px-3 py-2 border border-slate-200 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPackageStudent(null)}
                className="px-3.5 py-2 font-semibold rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === packageStudent.id}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold rounded-xl bg-indigo-700 text-white hover:bg-indigo-800 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                Update Package
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: View Student Profile & Audit History */}
      {profileStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] flex flex-col shadow-xl">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-brand-navy flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-brand-gold" />
                  Student Profile — {profileStudent.name}
                </h3>
                <p className="text-xs text-slate-500">{profileStudent.studentCode}</p>
              </div>
              <button
                type="button"
                onClick={() => setProfileStudent(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                <div>
                  <span className="text-slate-500">Email:</span>{' '}
                  <strong className="text-brand-navy">{profileStudent.email}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Phone:</span>{' '}
                  <strong className="text-brand-navy">{profileStudent.phone || 'Not provided'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Parent / Guardian:</span>{' '}
                  <strong className="text-brand-navy">
                    {profileStudent.parentContact || 'Not provided'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Academic Level:</span>{' '}
                  <strong className="text-brand-navy">
                    {profileStudent.gradeLevel}
                    {profileStudent.shsProgramme ? ` (${profileStudent.shsProgramme})` : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">5-Stage Account Status:</span>{' '}
                  <strong className="text-brand-navy">{profileStudent.activationStageLabel}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Learning Package:</span>{' '}
                  <strong className="text-brand-navy">
                    {profileStudent.tuitionPackageName || 'Not Selected'} (
                    {profileStudent.isPaymentVerified
                      ? 'Payment Verified'
                      : PACKAGE_STATUS_META[profileStudent.packageStatus].label}
                    )
                  </strong>
                </div>
                {profileStudent.dateOfBirth && (
                  <div>
                    <span className="text-slate-500">Date of Birth:</span>{' '}
                    <strong className="text-brand-navy">{profileStudent.dateOfBirth}</strong>
                  </div>
                )}
                {profileStudent.latestPaymentRef && (
                  <div>
                    <span className="text-slate-500">Latest Payment Ref:</span>{' '}
                    <strong className="text-brand-navy">{profileStudent.latestPaymentRef}</strong>
                  </div>
                )}
              </div>

              {(profileStudent.selectedSubjects || []).length > 0 && (
                <div>
                  <h4 className="font-bold text-brand-navy mb-2">
                    Subjects Selected During Registration ({profileStudent.selectedSubjects.length})
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {profileStudent.selectedSubjects.map((subj) => (
                      <span
                        key={subj}
                        className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-medium"
                      >
                        {subj}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 className="font-bold text-brand-navy mb-2">
                  Allocated Subjects ({profileStudent.assignedSubjects.length})
                </h4>
                {profileStudent.assignedSubjects.length === 0 ? (
                  <p className="text-slate-500">No subjects assigned yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {profileStudent.assignedSubjects.map((sub) => (
                      <span
                        key={sub.id}
                        className="px-2.5 py-1 rounded-lg bg-brand-navy/5 text-brand-navy border border-brand-navy/15 font-medium"
                      >
                        {sub.subjectName} · {sub.level}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Payment History */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h4 className="font-bold text-brand-navy flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-brand-gold" />
                    Payment Verification History ({(profileStudent.payments || []).length})
                  </h4>
                  {profileStudent.approvalCategory === 'approved' && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = profileStudent;
                        setProfileStudent(null);
                        openManualPaymentModal(target);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-600 text-white text-[11px] font-semibold hover:bg-teal-700"
                    >
                      <CreditCard className="w-3 h-3" />
                      Record Manual Payment
                    </button>
                  )}
                </div>
                {(profileStudent.payments || []).length === 0 ? (
                  <p className="text-slate-500">
                    No online or manual payments recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(profileStudent.payments || []).map((pmt) => (
                      <div
                        key={pmt.id}
                        className="border border-slate-200 rounded-xl p-2.5 bg-white flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-brand-navy">
                              GHS {pmt.priceGhs} · {pmt.paymentMethod}
                            </span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {pmt.paymentSource === 'manual_admin'
                                ? 'Manual Admin Verification'
                                : 'Online Portal'}
                            </span>
                          </div>
                          <div className="text-slate-600 mt-0.5">
                            {pmt.packageName} · Ref:{' '}
                            <span className="font-mono">{pmt.transactionRef}</span>
                          </div>
                          {pmt.paymentNotes && (
                            <div className="text-slate-500 mt-0.5">Note: {pmt.paymentNotes}</div>
                          )}
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Date: {pmt.paymentDate || new Date(pmt.createdAt).toLocaleDateString('en-GB')}
                            {pmt.recordedByAdminName ? ` · Verified by ${pmt.recordedByAdminName}` : ''}
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                            pmt.status === 'verified'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : pmt.status === 'rejected'
                                ? 'bg-rose-50 text-rose-800 border-rose-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {pmt.status === 'verified'
                            ? 'Verified'
                            : pmt.status === 'rejected'
                              ? 'Rejected'
                              : 'Pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="font-bold text-brand-navy mb-2 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-brand-gold" />
                  Administrative Edit & Approval History ({profileStudent.auditHistory.length})
                </h4>
                {profileStudent.auditHistory.length === 0 ? (
                  <p className="text-slate-500">No administrative changes recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {profileStudent.auditHistory.map((log) => (
                      <div
                        key={log.id}
                        className="border border-slate-200 rounded-xl p-2.5 bg-white"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-brand-navy">{log.action}</span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(log.createdAt).toLocaleString('en-GB')}
                          </span>
                        </div>
                        <div className="text-slate-600 mt-0.5">{log.details}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          By: {log.adminName}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setProfileStudent(null)}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-brand-navy text-white hover:bg-brand-navy/90"
              >
                Close Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Manual Payment Recording & Verification */}
      {manualPaymentStudent && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitManualPayment}
            className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-xl text-xs"
          >
            <div className="p-4 sm:p-5 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-brand-navy flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-teal-600" />
                  Record &amp; Verify Manual Payment — {manualPaymentStudent.name}
                </h3>
                <p className="text-slate-500 mt-0.5">
                  Verify direct Mobile Money, Bank Transfer, or Cash payments made outside the website. Persisted identically to online payments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualPaymentStudent(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Learning Package
                </label>
                <select
                  value={manualPaymentForm.packageId}
                  onChange={(e) => {
                    const pkg = packages.find((p) => p.id === e.target.value);
                    setManualPaymentForm({
                      ...manualPaymentForm,
                      packageId: e.target.value,
                      amountGhs: pkg ? String(pkg.priceGhs) : manualPaymentForm.amountGhs,
                    });
                  }}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="">Manual Tuition Package (Custom)</option>
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.name} — GHS {pkg.priceGhs} ({pkg.track})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Amount Paid (GHS) *
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  step="0.01"
                  value={manualPaymentForm.amountGhs}
                  onChange={(e) =>
                    setManualPaymentForm({ ...manualPaymentForm, amountGhs: e.target.value })
                  }
                  placeholder="e.g. 250"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Payment Method *
                </label>
                <select
                  value={manualPaymentForm.paymentMethod}
                  onChange={(e) =>
                    setManualPaymentForm({
                      ...manualPaymentForm,
                      paymentMethod: e.target.value as PaymentMethod,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  {MANUAL_PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Transaction / Receipt Reference *
                </label>
                <input
                  required
                  type="text"
                  value={manualPaymentForm.transactionRef}
                  onChange={(e) =>
                    setManualPaymentForm({
                      ...manualPaymentForm,
                      transactionRef: e.target.value,
                    })
                  }
                  placeholder="e.g. MOMO-4928173 or RCPT-041"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Date</label>
                <input
                  type="date"
                  value={manualPaymentForm.paymentDate}
                  onChange={(e) =>
                    setManualPaymentForm({ ...manualPaymentForm, paymentDate: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Payer Phone / Account (Optional)
                </label>
                <input
                  type="text"
                  value={manualPaymentForm.payerPhone}
                  onChange={(e) =>
                    setManualPaymentForm({ ...manualPaymentForm, payerPhone: e.target.value })
                  }
                  placeholder="e.g. 0244 000 000"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Verification Decision *
                </label>
                <select
                  value={manualPaymentForm.decision}
                  onChange={(e) =>
                    setManualPaymentForm({
                      ...manualPaymentForm,
                      decision: e.target.value as 'approve' | 'reject',
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="approve">Approve &amp; Verify Payment</option>
                  <option value="reject">Reject Payment Record</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Verification Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={manualPaymentForm.notes}
                  onChange={(e) =>
                    setManualPaymentForm({ ...manualPaymentForm, notes: e.target.value })
                  }
                  placeholder="e.g. Confirmed MTN MoMo SMS receipt from parent to office line 0205103678."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="sm:col-span-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600">
                <strong>5-Stage Activation Check:</strong>{' '}
                {manualPaymentStudent.assignedSubjects.length > 0
                  ? `This student already has ${manualPaymentStudent.assignedSubjects.length} subject${manualPaymentStudent.assignedSubjects.length === 1 ? '' : 's'} allocated — approving this payment will immediately activate their account (Stage 5).`
                  : 'Approving this payment advances the student to Stage 3 (Payment Verified – Awaiting Subject Allocation). Learning access unlocks once subjects are assigned.'}
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setManualPaymentStudent(null)}
                className="px-3.5 py-2 font-semibold rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === manualPaymentStudent.id}
                className={`inline-flex items-center gap-1.5 px-4 py-2 font-semibold rounded-xl text-white disabled:opacity-50 ${
                  manualPaymentForm.decision === 'approve'
                    ? 'bg-teal-600 hover:bg-teal-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {manualPaymentForm.decision === 'approve'
                  ? 'Approve & Verify Payment'
                  : 'Record Rejected Payment'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

import React from 'react';
import {
  Ban,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  GraduationCap,
  Layers,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserX,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import type {
  AdminUserManagementLiveStats,
  StudentActivationStage,
  StudentApprovalCategory,
  TeacherVerificationCategory,
} from '../../types/lms';

export interface StudentStatsFilterTarget {
  category: 'all' | StudentApprovalCategory;
  packageStatus?: 'all' | 'active';
  activationStage?: 'all' | StudentActivationStage;
}

export interface TeacherStatsFilterTarget {
  category: 'all' | TeacherVerificationCategory;
  onlyWithAssignments?: boolean;
}

interface AdminLiveStatsBarProps {
  stats: AdminUserManagementLiveStats | null;
  loading?: boolean;
  onRefresh?: () => void;
  onSelectStudentStat: (target: StudentStatsFilterTarget) => void;
  onSelectTeacherStat: (target: TeacherStatsFilterTarget) => void;
  onSelectConsoleTab?: (tab: 'access' | 'enrollment_scheduling') => void;
}

export const AdminLiveStatsBar: React.FC<AdminLiveStatsBarProps> = ({
  stats,
  loading = false,
  onRefresh,
  onSelectStudentStat,
  onSelectTeacherStat,
  onSelectConsoleTab,
}) => {
  const s = stats?.students ?? {
    totalRegistered: 0,
    totalPending: 0,
    totalApproved: 0,
    totalActive: 0,
    awaitingPayment: 0,
    awaitingSubjectAllocation: 0,
    totalRejected: 0,
    totalSuspended: 0,
    totalActivePackage: 0,
  };
  const t = stats?.teachers ?? {
    totalRegistered: 0,
    totalPendingApplications: 0,
    totalApprovedVerified: 0,
    totalRejected: 0,
    totalSuspended: 0,
    totalWithActiveAssignments: 0,
  };
  const a = stats?.academics ?? {
    totalSubjectsAllocated: 0,
    totalVerifiedPayments: 0,
    totalPendingPayments: 0,
    totalScheduledLessons: 0,
  };

  const studentCards: Array<{
    key: string;
    label: string;
    value: number;
    icon: React.ReactNode;
    tone: string;
    accent: string;
    target: StudentStatsFilterTarget;
  }> = [
    {
      key: 'stu_total',
      label: 'Total Registered Students',
      value: s.totalRegistered,
      icon: <Users className="w-4 h-4" />,
      tone: 'border-slate-200 bg-white hover:border-brand-navy/40',
      accent: 'text-brand-navy bg-brand-navy/10',
      target: { category: 'all', packageStatus: 'all', activationStage: 'all' },
    },
    {
      key: 'stu_pending',
      label: 'Pending Student Applications',
      value: s.totalPending,
      icon: <Clock className="w-4 h-4" />,
      tone: 'border-amber-200 bg-amber-50/50 hover:border-amber-400',
      accent: 'text-amber-700 bg-amber-100',
      target: { category: 'pending', packageStatus: 'all', activationStage: 'all' },
    },
    {
      key: 'stu_approved',
      label: 'Total Approved Students',
      value: s.totalApproved,
      icon: <CheckCircle2 className="w-4 h-4" />,
      tone: 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-400',
      accent: 'text-emerald-700 bg-emerald-100',
      target: { category: 'approved', packageStatus: 'all', activationStage: 'all' },
    },
    {
      key: 'stu_active',
      label: 'Total Active Students',
      value: s.totalActive,
      icon: <Sparkles className="w-4 h-4" />,
      tone: 'border-teal-200 bg-teal-50/60 hover:border-teal-400',
      accent: 'text-teal-700 bg-teal-100',
      target: { category: 'approved', packageStatus: 'all', activationStage: 'active' },
    },
    {
      key: 'stu_await_payment',
      label: 'Students Awaiting Payment',
      value: s.awaitingPayment,
      icon: <Wallet className="w-4 h-4" />,
      tone: 'border-indigo-200 bg-indigo-50/50 hover:border-indigo-400',
      accent: 'text-indigo-700 bg-indigo-100',
      target: {
        category: 'approved',
        packageStatus: 'all',
        activationStage: 'approved_awaiting_payment',
      },
    },
    {
      key: 'stu_await_subjects',
      label: 'Students Awaiting Subjects',
      value: s.awaitingSubjectAllocation,
      icon: <BookOpen className="w-4 h-4" />,
      tone: 'border-sky-200 bg-sky-50/50 hover:border-sky-400',
      accent: 'text-sky-700 bg-sky-100',
      target: {
        category: 'approved',
        packageStatus: 'all',
        activationStage: 'payment_verified_awaiting_subjects',
      },
    },
  ];

  const academicCards: Array<{
    key: string;
    label: string;
    value: number;
    icon: React.ReactNode;
    tone: string;
    accent: string;
    onClick: () => void;
  }> = [
    {
      key: 'acad_verified_payments',
      label: 'Total Verified Payments',
      value: a.totalVerifiedPayments,
      icon: <CreditCard className="w-4 h-4" />,
      tone: 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400',
      accent: 'text-emerald-700 bg-emerald-100',
      onClick: () =>
        onSelectConsoleTab
          ? onSelectConsoleTab('access')
          : onSelectStudentStat({ category: 'approved', activationStage: 'all' }),
    },
    {
      key: 'acad_pending_payments',
      label: 'Pending Payment Verifications',
      value: a.totalPendingPayments,
      icon: <Clock className="w-4 h-4" />,
      tone: 'border-amber-200 bg-amber-50/40 hover:border-amber-400',
      accent: 'text-amber-700 bg-amber-100',
      onClick: () =>
        onSelectConsoleTab
          ? onSelectConsoleTab('access')
          : onSelectStudentStat({
              category: 'approved',
              activationStage: 'approved_awaiting_payment',
            }),
    },
    {
      key: 'acad_subjects_allocated',
      label: 'Total Subjects Allocated',
      value: a.totalSubjectsAllocated,
      icon: <BookOpen className="w-4 h-4" />,
      tone: 'border-brand-gold/40 bg-amber-50/30 hover:border-brand-gold',
      accent: 'text-brand-navy bg-brand-gold/25',
      onClick: () =>
        onSelectStudentStat({ category: 'approved', packageStatus: 'all', activationStage: 'all' }),
    },
    {
      key: 'acad_schedules',
      label: 'Published Class Schedules',
      value: a.totalScheduledLessons,
      icon: <Calendar className="w-4 h-4" />,
      tone: 'border-slate-200 bg-white hover:border-brand-navy/40',
      accent: 'text-brand-navy bg-brand-navy/10',
      onClick: () =>
        onSelectConsoleTab
          ? onSelectConsoleTab('enrollment_scheduling')
          : onSelectTeacherStat({ category: 'approved', onlyWithAssignments: true }),
    },
  ];

  const teacherCards: Array<{
    key: string;
    label: string;
    value: number;
    icon: React.ReactNode;
    tone: string;
    accent: string;
    target: TeacherStatsFilterTarget;
  }> = [
    {
      key: 'tch_total',
      label: 'Total Registered Teachers',
      value: t.totalRegistered,
      icon: <GraduationCap className="w-4 h-4" />,
      tone: 'border-slate-200 bg-white hover:border-brand-navy/40',
      accent: 'text-brand-navy bg-brand-navy/10',
      target: { category: 'all', onlyWithAssignments: false },
    },
    {
      key: 'tch_pending',
      label: 'Pending Teacher Applications',
      value: t.totalPendingApplications,
      icon: <Clock className="w-4 h-4" />,
      tone: 'border-amber-200 bg-amber-50/50 hover:border-amber-400',
      accent: 'text-amber-700 bg-amber-100',
      target: { category: 'pending', onlyWithAssignments: false },
    },
    {
      key: 'tch_approved',
      label: 'Total Approved Teachers',
      value: t.totalApprovedVerified,
      icon: <ShieldCheck className="w-4 h-4" />,
      tone: 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-400',
      accent: 'text-emerald-700 bg-emerald-100',
      target: { category: 'approved', onlyWithAssignments: false },
    },
    {
      key: 'tch_active_assign',
      label: 'Active Teaching Assignments',
      value: t.totalWithActiveAssignments,
      icon: <Layers className="w-4 h-4" />,
      tone: 'border-teal-200 bg-teal-50/50 hover:border-teal-400',
      accent: 'text-teal-700 bg-teal-100',
      target: { category: 'approved', onlyWithAssignments: true },
    },
    {
      key: 'tch_rejected',
      label: 'Rejected Teachers',
      value: t.totalRejected,
      icon: <UserX className="w-4 h-4" />,
      tone: 'border-rose-200 bg-rose-50/50 hover:border-rose-400',
      accent: 'text-rose-700 bg-rose-100',
      target: { category: 'rejected', onlyWithAssignments: false },
    },
    {
      key: 'tch_suspended',
      label: 'Suspended Teachers',
      value: t.totalSuspended,
      icon: <Ban className="w-4 h-4" />,
      tone: 'border-orange-200 bg-orange-50/50 hover:border-orange-400',
      accent: 'text-orange-700 bg-orange-100',
      target: { category: 'suspended', onlyWithAssignments: false },
    },
  ];

  return (
    <section
      aria-label="Live Student, Payment, Subject and Teacher Statistics"
      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm mb-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-brand-navy flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-brand-gold" />
            Live B.H.G Portal Statistics (Students, Payments, Subjects &amp; Teachers)
          </h2>
          <p className="text-xs text-slate-500">
            Real-time database counts. Click any metric card to filter the matching student, payment, or teacher view.
          </p>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Counts
          </button>
        )}
      </div>

      <div className="space-y-4">
        {/* Students Lifecycle Row */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Students &amp; 5-Stage Activation
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() =>
                  onSelectStudentStat({ category: 'rejected', activationStage: 'all' })
                }
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-rose-200 bg-rose-50 text-rose-700 font-semibold hover:bg-rose-100"
              >
                <XCircle className="w-3 h-3" />
                Rejected: {loading && !stats ? '—' : s.totalRejected}
              </button>
              <button
                type="button"
                onClick={() =>
                  onSelectStudentStat({ category: 'suspended', activationStage: 'all' })
                }
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-orange-200 bg-orange-50 text-orange-700 font-semibold hover:bg-orange-100"
              >
                <Ban className="w-3 h-3" />
                Suspended: {loading && !stats ? '—' : s.totalSuspended}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {studentCards.map((card) => (
              <button
                key={card.key}
                type="button"
                onClick={() => onSelectStudentStat(card.target)}
                className={`text-left rounded-xl border p-3 transition-all shadow-xs hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-gold ${card.tone}`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-lg ${card.accent}`}
                  >
                    {card.icon}
                  </span>
                  <span className="text-xl sm:text-2xl font-extrabold text-brand-navy tabular-nums">
                    {loading && !stats ? '—' : card.value}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-slate-700 leading-tight">
                  {card.label}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Payments, Subjects & Schedules Row */}
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Payments, Subject Allocations &amp; Class Schedules
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {academicCards.map((card) => (
              <button
                key={card.key}
                type="button"
                onClick={card.onClick}
                className={`text-left rounded-xl border p-3 transition-all shadow-xs hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-gold ${card.tone}`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-lg ${card.accent}`}
                  >
                    {card.icon}
                  </span>
                  <span className="text-xl sm:text-2xl font-extrabold text-brand-navy tabular-nums">
                    {loading && !stats ? '—' : card.value}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-slate-700 leading-tight">
                  {card.label}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Teachers Row */}
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Teachers &amp; Verification
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {teacherCards.map((card) => (
              <button
                key={card.key}
                type="button"
                onClick={() => onSelectTeacherStat(card.target)}
                className={`text-left rounded-xl border p-3 transition-all shadow-xs hover:shadow-sm focus:outline-none focus:ring-2 focus:ring-brand-gold ${card.tone}`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded-lg ${card.accent}`}
                  >
                    {card.icon}
                  </span>
                  <span className="text-xl sm:text-2xl font-extrabold text-brand-navy tabular-nums">
                    {loading && !stats ? '—' : card.value}
                  </span>
                </div>
                <div className="text-[11px] font-semibold text-slate-700 leading-tight">
                  {card.label}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

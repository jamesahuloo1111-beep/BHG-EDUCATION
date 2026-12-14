import React from 'react';
import {
  Award,
  Ban,
  CheckCircle2,
  Clock,
  GraduationCap,
  Layers,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AdminUserManagementLiveStats,
  StudentApprovalCategory,
  TeacherVerificationCategory,
} from '../../types/lms';

export interface StudentStatsFilterTarget {
  category: 'all' | StudentApprovalCategory;
  packageStatus?: 'all' | 'active';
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
}

export const AdminLiveStatsBar: React.FC<AdminLiveStatsBarProps> = ({
  stats,
  loading = false,
  onRefresh,
  onSelectStudentStat,
  onSelectTeacherStat,
}) => {
  const s = stats?.students ?? {
    totalRegistered: 0,
    totalPending: 0,
    totalApproved: 0,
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
      target: { category: 'all', packageStatus: 'all' },
    },
    {
      key: 'stu_pending',
      label: 'Pending Students',
      value: s.totalPending,
      icon: <Clock className="w-4 h-4" />,
      tone: 'border-amber-200 bg-amber-50/50 hover:border-amber-400',
      accent: 'text-amber-700 bg-amber-100',
      target: { category: 'pending', packageStatus: 'all' },
    },
    {
      key: 'stu_approved',
      label: 'Approved Students',
      value: s.totalApproved,
      icon: <CheckCircle2 className="w-4 h-4" />,
      tone: 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-400',
      accent: 'text-emerald-700 bg-emerald-100',
      target: { category: 'approved', packageStatus: 'all' },
    },
    {
      key: 'stu_rejected',
      label: 'Rejected Students',
      value: s.totalRejected,
      icon: <XCircle className="w-4 h-4" />,
      tone: 'border-rose-200 bg-rose-50/50 hover:border-rose-400',
      accent: 'text-rose-700 bg-rose-100',
      target: { category: 'rejected', packageStatus: 'all' },
    },
    {
      key: 'stu_suspended',
      label: 'Suspended Students',
      value: s.totalSuspended,
      icon: <Ban className="w-4 h-4" />,
      tone: 'border-orange-200 bg-orange-50/50 hover:border-orange-400',
      accent: 'text-orange-700 bg-orange-100',
      target: { category: 'suspended', packageStatus: 'all' },
    },
    {
      key: 'stu_active_pkg',
      label: 'Active Package Students',
      value: s.totalActivePackage,
      icon: <Award className="w-4 h-4" />,
      tone: 'border-indigo-200 bg-indigo-50/50 hover:border-indigo-400',
      accent: 'text-indigo-700 bg-indigo-100',
      target: { category: 'all', packageStatus: 'active' },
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
      label: 'Pending Applications',
      value: t.totalPendingApplications,
      icon: <Clock className="w-4 h-4" />,
      tone: 'border-amber-200 bg-amber-50/50 hover:border-amber-400',
      accent: 'text-amber-700 bg-amber-100',
      target: { category: 'pending', onlyWithAssignments: false },
    },
    {
      key: 'tch_approved',
      label: 'Approved & Verified',
      value: t.totalApprovedVerified,
      icon: <ShieldCheck className="w-4 h-4" />,
      tone: 'border-emerald-200 bg-emerald-50/50 hover:border-emerald-400',
      accent: 'text-emerald-700 bg-emerald-100',
      target: { category: 'approved', onlyWithAssignments: false },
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
    {
      key: 'tch_active_assign',
      label: 'Active Teaching Assignments',
      value: t.totalWithActiveAssignments,
      icon: <Layers className="w-4 h-4" />,
      tone: 'border-teal-200 bg-teal-50/50 hover:border-teal-400',
      accent: 'text-teal-700 bg-teal-100',
      target: { category: 'approved', onlyWithAssignments: true },
    },
  ];

  return (
    <section
      aria-label="Live Student and Teacher Statistics"
      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-sm mb-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-brand-navy flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-brand-gold" />
            Live B.H.G Directory & Approval Statistics
          </h2>
          <p className="text-xs text-slate-500">
            Real-time database counts. Click any card to open the matching filtered student or teacher directory.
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
        {/* Students Row */}
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Students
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
                  <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg ${card.accent}`}>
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
            Teachers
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
                  <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg ${card.accent}`}>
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

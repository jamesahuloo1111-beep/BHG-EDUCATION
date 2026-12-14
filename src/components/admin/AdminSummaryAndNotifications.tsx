import React, { useState } from 'react';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  GraduationCap,
  History,
  Mail,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { formatGhanaDateTime } from '../../lib/time';
import type {
  AdminAuditLog,
  AdminDashboardSummary,
  AdminNotification,
  RecentRegistrationItem,
} from '../../types/lms';

export type RegistrationSubTab = 'students' | 'teachers' | 'documents' | 'emails';

interface AdminSummaryAndNotificationsProps {
  summary: AdminDashboardSummary;
  notifications: AdminNotification[];
  recentRegistrations: RecentRegistrationItem[];
  auditLogs: AdminAuditLog[];
  onNavigateSubTab: (subTab: RegistrationSubTab) => void;
  onNavigateConsoleTab: (tab: 'access' | 'admissions' | 'registration_centre') => void;
  onInspectRecent: (item: RecentRegistrationItem) => void;
  onMarkNotificationRead: (notificationId: string) => Promise<void>;
  onMarkAllNotificationsRead: () => Promise<void>;
}

const NOTIFICATION_LABELS: Record<AdminNotification['type'], string> = {
  student_registered: 'Student Registration',
  student_manual_enrolled: 'Direct Enrollment',
  admission_submitted: 'Admission Request',
  teacher_applied: 'Teacher Application',
  document_submitted: 'Document Uploaded',
  package_requested: 'Tuition Package Request',
  birthday_celebration: 'Birthday Celebration',
  teacher_assigned: 'Teacher Assignment',
  schedule_published: 'Schedule Published',
  schedule_updated: 'Schedule Updated',
  schedule_cancelled: 'Schedule Cancelled',
  schedule_change_requested: 'Schedule Change Request',
};

const KIND_LABELS: Record<RecentRegistrationItem['kind'], string> = {
  student_account: 'Student Account',
  teacher_application: 'Teacher Application',
  student_admission: 'Admission Request',
  package_request: 'Package Request',
};

function formatDateShort(iso: string): string {
  try {
    return formatGhanaDateTime(iso);
  } catch {
    return new Date(iso).toLocaleDateString();
  }
}

export const AdminSummaryAndNotifications: React.FC<AdminSummaryAndNotificationsProps> = ({
  summary,
  notifications,
  recentRegistrations,
  auditLogs,
  onNavigateSubTab,
  onNavigateConsoleTab,
  onInspectRecent,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
}) => {
  const [showReviewedNotifications, setShowReviewedNotifications] = useState(false);
  const [showAuditLogs, setShowAuditLogs] = useState(false);
  const [busyNotifId, setBusyNotifId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const unreadNotifications = notifications.filter((n) => !n.reviewed);
  const visibleNotifications = showReviewedNotifications ? notifications.slice(0, 20) : unreadNotifications.slice(0, 12);

  const summaryCards: Array<{
    label: string;
    value: number;
    icon: React.ComponentType<{ className?: string }>;
    highlight?: boolean;
    onClick: () => void;
  }> = [
    {
      label: 'Total Registered Students',
      value: summary.totalRegisteredStudents,
      icon: GraduationCap,
      onClick: () => onNavigateSubTab('students'),
    },
    {
      label: 'Total Registered Teachers',
      value: summary.totalRegisteredTeachers,
      icon: Users,
      onClick: () => onNavigateSubTab('teachers'),
    },
    {
      label: 'Pending Student Applications',
      value: summary.pendingStudentApplications,
      icon: Clock,
      highlight: summary.pendingStudentApplications > 0,
      onClick: () => onNavigateSubTab('students'),
    },
    {
      label: 'Pending Teacher Applications',
      value: summary.pendingTeacherApplications,
      icon: UserCheck,
      highlight: summary.pendingTeacherApplications > 0,
      onClick: () => onNavigateSubTab('teachers'),
    },
    {
      label: 'Verified Teachers',
      value: summary.verifiedTeachers,
      icon: ShieldCheck,
      onClick: () => onNavigateSubTab('teachers'),
    },
    {
      label: 'Registered Email Addresses',
      value: summary.totalRegisteredEmails,
      icon: Mail,
      onClick: () => onNavigateSubTab('emails'),
    },
    {
      label: 'Pending Package Requests',
      value: summary.pendingPackageRequests,
      icon: FileText,
      highlight: summary.pendingPackageRequests > 0,
      onClick: () => onNavigateConsoleTab('access'),
    },
    {
      label: 'Recent Submissions (7d)',
      value: summary.recentSubmissionsCount,
      icon: Bell,
      onClick: () => onNavigateConsoleTab('registration_centre'),
    },
  ];

  const handleMarkSingle = async (id: string) => {
    setBusyNotifId(id);
    try {
      await onMarkNotificationRead(id);
    } finally {
      setBusyNotifId(null);
    }
  };

  const handleMarkAll = async () => {
    setMarkingAll(true);
    try {
      await onMarkAllNotificationsRead();
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 8 Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        {summaryCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={card.onClick}
            className={`text-left bg-white rounded-xl border p-4 transition-colors hover:border-brand-gold ${
              card.highlight ? 'border-brand-gold/60' : 'border-brand-navy/10'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-brand-navy/65 leading-snug">{card.label}</p>
              <card.icon className="w-4 h-4 text-brand-gold shrink-0" />
            </div>
            <p className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy mt-2 tabular-nums">
              {card.value}
            </p>
          </button>
        ))}
      </div>

      {/* Persistent Admin Notifications + Recent Registrations Split */}
      <div className="grid lg:grid-cols-12 gap-5">
        {/* Notifications Panel */}
        <section className="lg:col-span-5 bg-white rounded-xl border border-brand-navy/10 p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-navy/10 pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-brand-gold" />
                <h2 className="font-serif text-lg font-bold text-brand-navy">Administrator Notifications</h2>
              </div>
              <p className="text-xs text-brand-navy/60 mt-0.5 tabular-nums">
                {unreadNotifications.length} pending review · {notifications.length} total recorded
              </p>
            </div>
            <div className="flex items-center gap-2">
              {unreadNotifications.length > 0 && (
                <button
                  type="button"
                  disabled={markingAll}
                  onClick={handleMarkAll}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold disabled:opacity-50"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  {markingAll ? 'Updating...' : 'Mark All Reviewed'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowReviewedNotifications((v) => !v)}
                className="text-xs font-medium text-brand-navy/65 hover:text-brand-navy underline"
              >
                {showReviewedNotifications ? 'Unread Only' : 'Show History'}
              </button>
            </div>
          </div>

          <div className="mt-3.5 space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {visibleNotifications.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 mx-auto" />
                <p className="text-sm font-medium text-brand-navy">All notifications reviewed</p>
                <p className="text-xs text-brand-navy/60">
                  New student registrations, teacher applications, documents, and tuition requests will appear here
                  automatically.
                </p>
              </div>
            ) : (
              visibleNotifications.map((item) => (
                <div
                  key={item.id}
                  className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                    item.reviewed
                      ? 'bg-brand-offwhite/50 border-brand-navy/10 text-brand-navy/70'
                      : 'bg-brand-offwhite border-brand-gold/45 text-brand-navy'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-brand-gold">
                        {NOTIFICATION_LABELS[item.type]} · {formatDateShort(item.createdAt)}
                      </p>
                      <p className="font-semibold text-brand-navy mt-0.5">{item.title}</p>
                    </div>
                    {!item.reviewed && (
                      <button
                        type="button"
                        disabled={busyNotifId === item.id}
                        onClick={() => handleMarkSingle(item.id)}
                        className="text-[11px] font-semibold text-brand-navy hover:text-brand-gold underline shrink-0 disabled:opacity-50"
                      >
                        {busyNotifId === item.id ? 'Saving...' : 'Mark Reviewed'}
                      </button>
                    )}
                  </div>
                  <p className="text-brand-navy/75 leading-relaxed">{item.message}</p>
                  {item.applicantEmail && (
                    <p className="text-[11px] text-brand-navy/55 font-mono truncate">{item.applicantEmail}</p>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        {/* Recent Registrations Table */}
        <section className="lg:col-span-7 bg-white rounded-xl border border-brand-navy/10 p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-navy/10 pb-3.5">
            <div>
              <h2 className="font-serif text-lg font-bold text-brand-navy">Recent Registrations &amp; Submissions</h2>
              <p className="text-xs text-brand-navy/60 mt-0.5">
                Latest student registrations, teacher applications, admissions, and tuition package requests.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateSubTab('students')}
              className="text-xs font-semibold text-brand-navy hover:text-brand-gold underline"
            >
              Open Full Directory
            </button>
          </div>

          <div className="mt-3 overflow-x-auto">
            {recentRegistrations.length === 0 ? (
              <p className="py-8 text-center text-xs text-brand-navy/60">
                No student or teacher submissions recorded yet.
              </p>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-brand-navy/10 text-[11px] font-semibold uppercase tracking-wider text-brand-navy/55">
                    <th className="py-2 pr-3">Applicant / Account</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Submitted</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-navy/8 text-xs">
                  {recentRegistrations.slice(0, 8).map((item) => (
                    <tr key={item.id} className="hover:bg-brand-offwhite/60 transition-colors">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-brand-navy">{item.name}</p>
                        <p className="text-[11px] text-brand-navy/60 truncate max-w-[220px]">
                          {item.email} · {item.detail}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-brand-navy/80">
                        {KIND_LABELS[item.kind]}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap font-medium text-brand-navy capitalize">
                        {item.status}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-brand-navy/60 tabular-nums">
                        {formatDateShort(item.createdAt)}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectRecent(item)}
                          className="text-xs font-semibold text-brand-navy hover:text-brand-gold underline"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* Collapsible Administrator Audit Log */}
      <div className="bg-white rounded-xl border border-brand-navy/10 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAuditLogs((v) => !v)}
          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-brand-offwhite/50 transition-colors"
        >
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-brand-gold" />
            <span className="text-xs font-semibold text-brand-navy">
              Administrator Activity &amp; Audit Log ({auditLogs.length} entries)
            </span>
          </div>
          {showAuditLogs ? (
            <ChevronUp className="w-4 h-4 text-brand-navy/60" />
          ) : (
            <ChevronDown className="w-4 h-4 text-brand-navy/60" />
          )}
        </button>

        {showAuditLogs && (
          <div className="border-t border-brand-navy/10 px-5 py-4 overflow-x-auto">
            {auditLogs.length === 0 ? (
              <p className="text-xs text-brand-navy/60">No administrative actions have been logged yet.</p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-brand-navy/10 text-[11px] font-semibold uppercase tracking-wider text-brand-navy/55">
                    <th className="py-2 pr-3">Timestamp</th>
                    <th className="py-2 pr-3">Administrator</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Target</th>
                    <th className="py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-navy/8">
                  {auditLogs.slice(0, 25).map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2 pr-3 whitespace-nowrap text-brand-navy/60 tabular-nums">
                        {formatDateShort(entry.createdAt)}
                      </td>
                      <td className="py-2 pr-3 whitespace-nowrap font-medium text-brand-navy">{entry.adminName}</td>
                      <td className="py-2 pr-3 whitespace-nowrap font-mono text-[11px] text-brand-navy/80">
                        {entry.action}
                      </td>
                      <td className="py-2 pr-3 text-brand-navy">{entry.targetLabel}</td>
                      <td className="py-2 text-brand-navy/65">{entry.details || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

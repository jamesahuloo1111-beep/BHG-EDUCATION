import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  GraduationCap,
  Mail,
  MessageSquare,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  getAllCatalogSubjects,
  groupTeacherSubjectsByLevelAndCategory,
  makeTeacherSubjectKey,
} from '../../lib/curriculumCatalog';
import { resolveUserTrack } from '../../lib/packages';
import { formatGhanaDateTime } from '../../lib/time';
import type {
  AdminRegistrationCentreData,
  AdmissionRequest,
  AdmissionStatus,
  Course,
  PublicUser,
  SubmittedDocumentEntry,
  TeacherAssignedSubject,
} from '../../types/lms';
import type { RegistrationSubTab } from './AdminSummaryAndNotifications';

interface RegistrationCentrePanelProps {
  data: AdminRegistrationCentreData;
  courses: Course[];
  activeSubTab: RegistrationSubTab;
  onChangeSubTab: (tab: RegistrationSubTab) => void;
  onOpenDirectEnroll: () => void;
  onOpenStudentProfile: (studentId: string) => void;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

function escapeCsvCell(raw: string | undefined | null): string {
  const value = String(raw ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const idx = str.indexOf(',');
      if (idx === -1) {
        reject(new Error('Unable to encode file.'));
        return;
      }
      resolve(str.slice(idx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export const RegistrationCentrePanel: React.FC<RegistrationCentrePanelProps> = ({
  data,
  courses,
  activeSubTab,
  onChangeSubTab,
  onOpenDirectEnroll,
  onOpenStudentProfile,
  onRefresh,
  onNotice,
  onError,
}) => {
  // Sub-tab A: Student Registrations filters & admission inspection
  const [studentQuery, setStudentQuery] = useState('');
  const [studentStatusFilter, setStudentStatusFilter] = useState<'all' | 'active' | 'pending' | 'invited' | 'suspended'>(
    'all'
  );
  const [selectedAdmission, setSelectedAdmission] = useState<AdmissionRequest | null>(null);
  const [admissionNoteDraft, setAdmissionNoteDraft] = useState('');
  const [updatingAdmissionId, setUpdatingAdmissionId] = useState<string | null>(null);

  // Sub-tab B: Teacher Applications filters & controls
  const [teacherQuery, setTeacherQuery] = useState('');
  const [teacherFilter, setTeacherFilter] = useState<'all' | 'Pending Verification' | 'Verified' | 'Rejected'>('all');
  const [expandedAppId, setExpandedAppId] = useState<string | null>(null);
  const [appNotes, setAppNotes] = useState<Record<string, string>>({});
  const [infoRequestDrafts, setInfoRequestDrafts] = useState<Record<string, string>>({});
  const [showInfoBoxId, setShowInfoBoxId] = useState<string | null>(null);
  const [subjectEdits, setSubjectEdits] = useState<Record<string, TeacherAssignedSubject[]>>({});
  const [busyAppId, setBusyAppId] = useState<string | null>(null);

  // Sub-tab C: Documents filters, upload & in-app preview modal
  const [docQuery, setDocQuery] = useState('');
  const [docOwnerFilter, setDocOwnerFilter] = useState<'all' | 'teacher' | 'student'>('all');
  const [uploadStudentId, setUploadStudentId] = useState('');
  const [uploadDocCategory, setUploadDocCategory] = useState('Student Admission Record');
  const [uploadingStudentDoc, setUploadingStudentDoc] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{
    entry: SubmittedDocumentEntry;
    objectUrl: string;
    contentType: string;
  } | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  // Sub-tab D: Email Directory filters
  const [emailQuery, setEmailQuery] = useState('');
  const [emailTypeFilter, setEmailTypeFilter] = useState<'All' | 'Student' | 'Teacher' | 'Administrator' | 'Applicant'>(
    'All'
  );

  const groupedSubjects = useMemo(
    () => groupTeacherSubjectsByLevelAndCategory(getAllCatalogSubjects(courses)),
    [courses]
  );

  const teacherById = useMemo(
    () => new Map<string, PublicUser>(data.teachers.map((t) => [t.id, t])),
    [data.teachers]
  );

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return data.students.filter((st) => {
      const matchesQ =
        !q ||
        st.name.toLowerCase().includes(q) ||
        st.email.toLowerCase().includes(q) ||
        (st.phone || '').toLowerCase().includes(q) ||
        (st.studentCode || '').toLowerCase().includes(q) ||
        (st.gradeLevel || '').toLowerCase().includes(q);
      if (!matchesQ) return false;
      if (studentStatusFilter === 'suspended') return Boolean(st.isSuspended);
      if (studentStatusFilter === 'invited') return Boolean(st.requiresPasswordSetup);
      if (studentStatusFilter === 'pending') return st.admissionStatus === 'pending_review';
      if (studentStatusFilter === 'active') return !st.isSuspended && !st.requiresPasswordSetup;
      return true;
    });
  }, [data.students, studentQuery, studentStatusFilter]);

  const filteredAdmissions = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    return data.admissions.filter((adm) => {
      const matchesQ =
        !q ||
        adm.applicantName.toLowerCase().includes(q) ||
        (adm.contactEmail || '').toLowerCase().includes(q) ||
        (adm.contactPhone || '').toLowerCase().includes(q) ||
        adm.referenceCode.toLowerCase().includes(q);
      if (!matchesQ) return false;
      if (studentStatusFilter === 'pending') return adm.status === 'pending_review';
      return true;
    });
  }, [data.admissions, studentQuery, studentStatusFilter]);

  const filteredTeacherApps = useMemo(() => {
    const q = teacherQuery.trim().toLowerCase();
    return data.teacherApplications.filter((app) => {
      const matchesQ =
        !q ||
        app.fullName.toLowerCase().includes(q) ||
        app.email.toLowerCase().includes(q) ||
        app.phone.toLowerCase().includes(q) ||
        app.subjectsTaught.some((s) => s.subjectName.toLowerCase().includes(q));
      if (!matchesQ) return false;
      if (teacherFilter !== 'all') return app.status === teacherFilter;
      return true;
    });
  }, [data.teacherApplications, teacherQuery, teacherFilter]);

  const filteredDocs = useMemo(() => {
    const q = docQuery.trim().toLowerCase();
    return data.documents.filter((doc) => {
      if (docOwnerFilter !== 'all' && doc.ownerType !== docOwnerFilter) return false;
      if (!q) return true;
      return (
        doc.originalName.toLowerCase().includes(q) ||
        doc.applicantName.toLowerCase().includes(q) ||
        doc.applicantEmail.toLowerCase().includes(q) ||
        (doc.category || '').toLowerCase().includes(q)
      );
    });
  }, [data.documents, docQuery, docOwnerFilter]);

  const filteredEmails = useMemo(() => {
    const q = emailQuery.trim().toLowerCase();
    return data.emails.filter((entry) => {
      if (emailTypeFilter !== 'All' && entry.accountType !== emailTypeFilter) return false;
      if (!q) return true;
      return (
        entry.email.toLowerCase().includes(q) ||
        entry.name.toLowerCase().includes(q) ||
        entry.accountType.toLowerCase().includes(q) ||
        entry.status.toLowerCase().includes(q)
      );
    });
  }, [data.emails, emailQuery, emailTypeFilter]);

  const openDocumentPreview = async (doc: SubmittedDocumentEntry) => {
    setLoadingPreviewId(doc.id);
    onError('');
    try {
      if (previewDoc?.objectUrl) {
        URL.revokeObjectURL(previewDoc.objectUrl);
      }
      const { blob, contentType } = await api.fetchProtectedDocumentBlob(doc.downloadPath, true);
      const objectUrl = URL.createObjectURL(blob);
      setPreviewDoc({ entry: doc, objectUrl, contentType });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to open document preview.');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const closeDocumentPreview = () => {
    if (previewDoc?.objectUrl) {
      URL.revokeObjectURL(previewDoc.objectUrl);
    }
    setPreviewDoc(null);
  };

  const handleDownloadDocument = async (doc: SubmittedDocumentEntry) => {
    onError('');
    try {
      await api.downloadProtectedDocument(doc.downloadPath, doc.originalName);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to download document.');
    }
  };

  const handleUploadStudentDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!uploadStudentId) {
      onError('Select a student before attaching a document.');
      return;
    }
    setUploadingStudentDoc(true);
    onError('');
    onNotice('');
    try {
      const base64Data = await fileToBase64(file);
      await api.uploadStudentDocument({
        studentId: uploadStudentId,
        category: uploadDocCategory,
        originalName: file.name,
        mimeType: file.type || 'application/pdf',
        base64Data,
      });
      await onRefresh();
      onNotice(`Uploaded "${file.name}" to the secure student document vault.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to upload student document.');
    } finally {
      setUploadingStudentDoc(false);
    }
  };

  const handleUpdateAdmission = async (admission: AdmissionRequest, status: AdmissionStatus) => {
    setUpdatingAdmissionId(admission.id);
    onError('');
    onNotice('');
    try {
      await api.updateAdmission(admission.id, status, admissionNoteDraft || admission.adminNote);
      await onRefresh();
      onNotice(`Admission ${admission.referenceCode} updated to ${status.replace(/_/g, ' ')}.`);
      setSelectedAdmission(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update admission request.');
    } finally {
      setUpdatingAdmissionId(null);
    }
  };

  const handleTeacherAction = async (
    appId: string,
    action: 'approve' | 'reject' | 'request_info' | 'mark_pending' | 'verify_documents',
    extra?: { documentsVerified?: boolean; assignedSubjects?: TeacherAssignedSubject[] }
  ) => {
    setBusyAppId(appId);
    onError('');
    onNotice('');
    try {
      const res = await api.reviewTeacherApplication(appId, {
        action,
        documentsVerified: extra?.documentsVerified,
        adminNote: appNotes[appId],
        infoRequestedNote: action === 'request_info' ? infoRequestDrafts[appId] : undefined,
        assignedSubjects: extra?.assignedSubjects,
      });
      if (action === 'request_info') {
        setShowInfoBoxId(null);
      }
      await onRefresh();
      const labelMap: Record<typeof action, string> = {
        approve: `Approved ${res.application.fullName} as a Verified B.H.G Teacher.`,
        reject: `Rejected teacher application for ${res.application.fullName}.`,
        request_info: `Requested additional information from ${res.application.fullName}.`,
        mark_pending: `Marked ${res.application.fullName}'s application as Pending Verification.`,
        verify_documents: `Updated document verification for ${res.application.fullName}.`,
      };
      onNotice(labelMap[action]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update teacher application.');
    } finally {
      setBusyAppId(null);
    }
  };

  const handleToggleTeacherSuspension = async (teacherId: string, suspended: boolean) => {
    setBusyAppId(teacherId);
    onError('');
    onNotice('');
    try {
      const res = await api.toggleTeacherSuspension(teacherId, {
        suspended,
        reason: suspended ? 'Suspended by B.H.G Administration.' : undefined,
      });
      await onRefresh();
      onNotice(
        suspended
          ? `Suspended teacher account ${res.teacher.name}.`
          : `Reactivated teacher account ${res.teacher.name}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update teacher account status.');
    } finally {
      setBusyAppId(null);
    }
  };

  const handleExportEmailsCsv = () => {
    const header = ['Email Address', 'Account Holder Name', 'Account Type', 'Class / Role', 'Phone', 'Registration Date', 'Account Status'];
    const rows = filteredEmails.map((entry) => [
      escapeCsvCell(entry.email),
      escapeCsvCell(entry.name),
      escapeCsvCell(entry.accountType),
      escapeCsvCell(entry.gradeOrRole || ''),
      escapeCsvCell(entry.phone || ''),
      escapeCsvCell(entry.registeredAt),
      escapeCsvCell(entry.status),
    ]);
    const csvContent = [header.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bhg-registered-emails-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    onNotice(`Exported ${filteredEmails.length} registered B.H.G email address(es) to CSV.`);
  };

  return (
    <div className="bg-white rounded-xl border border-brand-navy/10 overflow-hidden">
      {/* Header & Sub-tabs */}
      <div className="p-6 border-b border-brand-navy/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-gold mb-1">
              Unified Admissions, Faculty &amp; Records Hub
            </p>
            <h2 className="font-serif text-2xl font-bold text-brand-navy">Registration &amp; Applications</h2>
            <p className="text-xs text-brand-navy/65 mt-0.5">
              Review all student registrations, teacher applications, private supporting documents, and registered B.H.G
              email addresses.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenDirectEnroll}
            className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4" /> Add Student Manually
          </button>
        </div>

        {/* 4 Clean Sub-tabs */}
        <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-brand-offwhite border border-brand-navy/10">
          {(
            [
              {
                id: 'students',
                label: `Student Registrations (${data.students.length + data.admissions.length})`,
                icon: GraduationCap,
              },
              {
                id: 'teachers',
                label: `Teacher Applications (${data.teacherApplications.length})`,
                icon: UserCheck,
              },
              {
                id: 'documents',
                label: `Submitted Documents (${data.documents.length})`,
                icon: FileText,
              },
              {
                id: 'emails',
                label: `All Registered Emails (${data.emails.length})`,
                icon: Mail,
              },
            ] as const
          ).map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => onChangeSubTab(sub.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                activeSubTab === sub.id ? 'bg-brand-navy text-white' : 'text-brand-navy/70 hover:text-brand-navy'
              }`}
            >
              <sub.icon className="w-3.5 h-3.5" />
              {sub.label}
            </button>
          ))}
        </div>
      </div>

      {/* SUB-TAB A: STUDENT REGISTRATIONS & ADMISSIONS */}
      {activeSubTab === 'students' && (
        <div className="p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-brand-navy/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Search student name, email, phone, ID, or class..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-brand-navy/20 text-xs focus:border-brand-navy outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'active', label: 'Active' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'invited', label: 'Invited' },
                  { id: 'suspended', label: 'Suspended' },
                ] as const
              ).map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => setStudentStatusFilter(flt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    studentStatusFilter === flt.id
                      ? 'bg-brand-navy text-white border-brand-navy'
                      : 'bg-brand-offwhite text-brand-navy border-brand-navy/15 hover:border-brand-gold'
                  }`}
                >
                  {flt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Registered Student Accounts Table */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-brand-navy">
                Registered Student Accounts ({filteredStudents.length})
              </h3>
              <p className="text-[11px] text-brand-navy/60">Click any student to open full profile &amp; controls</p>
            </div>
            <div className="overflow-x-auto border border-brand-navy/10 rounded-xl">
              {filteredStudents.length === 0 ? (
                <p className="p-6 text-center text-xs text-brand-navy/60">
                  No student accounts match your current search or filter.
                </p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-brand-offwhite border-b border-brand-navy/10 text-[11px] font-semibold uppercase tracking-wider text-brand-navy/60">
                    <tr>
                      <th className="py-2.5 px-3">Student &amp; ID</th>
                      <th className="py-2.5 px-3">Email &amp; Phone</th>
                      <th className="py-2.5 px-3">Class &amp; Category</th>
                      <th className="py-2.5 px-3">Subjects &amp; Package</th>
                      <th className="py-2.5 px-3">Registered</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-navy/10">
                    {filteredStudents.map((st) => {
                      const latestPay = data.payments.find((p) => p.userId === st.id);
                      const packageLabel = st.tuitionPackageName || latestPay?.packageName || 'Not selected';
                      const subjectList =
                        st.selectedSubjects && st.selectedSubjects.length > 0
                          ? st.selectedSubjects.join(', ')
                          : st.grantedCourseIds.length > 0
                            ? `${st.grantedCourseIds.length} unlocked subject(s)`
                            : 'None selected yet';
                      const statusLabel = st.isSuspended
                        ? 'Suspended'
                        : st.requiresPasswordSetup
                          ? 'Invited (Setup Pending)'
                          : st.admissionStatus
                            ? st.admissionStatus.replace(/_/g, ' ')
                            : 'Active';

                      return (
                        <tr key={st.id} className="hover:bg-brand-offwhite/60 transition-colors">
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => onOpenStudentProfile(st.id)}
                              className="text-left group"
                            >
                              <p className="font-semibold text-brand-navy group-hover:text-brand-gold">{st.name}</p>
                              <p className="text-[11px] font-mono text-brand-navy/55">
                                {st.studentCode || 'Standard Account'}
                                {st.registrationSource === 'admin_manual' ? ' · Direct Admin' : ''}
                              </p>
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-mono text-[11px] text-brand-navy">{st.email}</p>
                            <p className="text-[11px] text-brand-navy/60">{st.phone || 'No phone'}</p>
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-medium text-brand-navy">{st.gradeLevel}</p>
                            <p className="text-[11px] text-brand-navy/60">
                              {st.academicCategory || resolveUserTrack(st.gradeLevel)}
                              {st.shsProgramme ? ` · ${st.shsProgramme}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-3 max-w-[220px]">
                            <p className="text-brand-navy truncate" title={subjectList}>
                              {subjectList}
                            </p>
                            <p className="text-[11px] text-brand-navy/60 truncate">
                              {packageLabel} · {st.grantedCourseIds.length} unlocked
                            </p>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-brand-navy/65 tabular-nums">
                            {formatGhanaDateTime(st.createdAt)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap font-semibold text-brand-navy capitalize">
                            {statusLabel}
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenStudentProfile(st.id)}
                              className="inline-flex items-center gap-1 bg-brand-navy hover:bg-brand-gold text-white px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors"
                            >
                              Open Profile
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Public Student Admission Applications */}
          <div className="space-y-2.5 pt-2">
            <h3 className="text-sm font-bold text-brand-navy">
              Student Admission &amp; Tuition Requests ({filteredAdmissions.length})
            </h3>
            <div className="overflow-x-auto border border-brand-navy/10 rounded-xl">
              {filteredAdmissions.length === 0 ? (
                <p className="p-6 text-center text-xs text-brand-navy/60">No admission applications recorded yet.</p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-brand-offwhite border-b border-brand-navy/10 text-[11px] font-semibold uppercase tracking-wider text-brand-navy/60">
                    <tr>
                      <th className="py-2.5 px-3">Applicant &amp; Ref</th>
                      <th className="py-2.5 px-3">Contact</th>
                      <th className="py-2.5 px-3">Program &amp; Level</th>
                      <th className="py-2.5 px-3">Selected Subjects</th>
                      <th className="py-2.5 px-3">Submitted</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-navy/10">
                    {filteredAdmissions.map((adm) => (
                      <tr key={adm.id} className="hover:bg-brand-offwhite/60">
                        <td className="py-3 px-3">
                          <p className="font-semibold text-brand-navy">{adm.applicantName}</p>
                          <p className="text-[11px] font-mono text-brand-navy/55">{adm.referenceCode}</p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="text-[11px] font-mono text-brand-navy">{adm.contactEmail || '—'}</p>
                          <p className="text-[11px] text-brand-navy/60">{adm.contactPhone || '—'}</p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-medium text-brand-navy uppercase text-[11px]">
                            {adm.type.replace('-', ' ')}
                          </p>
                          <p className="text-[11px] text-brand-navy/60">{adm.gradeLevel || adm.location || 'General'}</p>
                        </td>
                        <td className="py-3 px-3 max-w-[200px] truncate text-brand-navy/80">
                          {adm.subjects.join(', ') || '—'}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-brand-navy/65 tabular-nums">
                          {formatGhanaDateTime(adm.createdAt)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap font-semibold text-brand-navy capitalize">
                          {adm.status.replace(/_/g, ' ')}
                        </td>
                        <td className="py-3 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAdmission(adm);
                              setAdmissionNoteDraft(adm.adminNote || '');
                            }}
                            className="text-xs font-semibold text-brand-navy hover:text-brand-gold underline"
                          >
                            View Application
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB B: TEACHER APPLICATIONS */}
      {activeSubTab === 'teachers' && (
        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-brand-navy/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={teacherQuery}
                onChange={(e) => setTeacherQuery(e.target.value)}
                placeholder="Search teacher name, email, phone, or subject..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-brand-navy/20 text-xs focus:border-brand-navy outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'Pending Verification', 'Verified', 'Rejected'] as const).map((statusOpt) => (
                <button
                  key={statusOpt}
                  type="button"
                  onClick={() => setTeacherFilter(statusOpt)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    teacherFilter === statusOpt
                      ? 'bg-brand-navy text-white border-brand-navy'
                      : 'bg-brand-offwhite text-brand-navy border-brand-navy/15 hover:border-brand-gold'
                  }`}
                >
                  {statusOpt === 'all' ? 'All Applications' : statusOpt}
                </button>
              ))}
            </div>
          </div>

          {filteredTeacherApps.length === 0 ? (
            <p className="p-6 text-center text-xs text-brand-navy/60 border border-brand-navy/10 rounded-xl">
              No teacher applications match this filter yet.
            </p>
          ) : (
            <div className="space-y-4">
              {filteredTeacherApps.map((app) => {
                const linkedTeacher = teacherById.get(app.userId);
                const isExpanded = expandedAppId === app.id;
                const draftSubjects = subjectEdits[app.id] ?? app.subjectsTaught;
                const busy = busyAppId === app.id || busyAppId === app.userId;

                return (
                  <div key={app.id} className="rounded-xl border border-brand-navy/15 overflow-hidden bg-white">
                    <div className="p-4 flex flex-wrap items-start justify-between gap-4 bg-brand-offwhite/60">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-serif text-lg font-bold text-brand-navy">{app.fullName}</h3>
                          <span className="text-xs font-semibold text-brand-gold">
                            · {linkedTeacher?.isSuspended ? 'Suspended' : app.status}
                          </span>
                        </div>
                        <p className="text-xs text-brand-navy/70">
                          {app.email} · {app.phone} · {app.location}
                        </p>
                        <p className="text-xs text-brand-navy/75">
                          <span className="font-semibold">Subjects:</span>{' '}
                          {app.subjectsTaught.map((s) => `${s.subjectName} (${s.level})`).join(', ') || 'None listed'}
                        </p>
                        <p className="text-[11px] text-brand-navy/60">
                          {app.yearsExperience} yr(s) experience · {app.schoolOrInstitution} ·{' '}
                          {app.documents.length} attachment(s) · Submitted {formatGhanaDateTime(app.createdAt)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setExpandedAppId(isExpanded ? null : app.id)}
                          className="px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy hover:border-brand-navy"
                        >
                          {isExpanded ? 'Hide Details' : 'Review Application'}
                        </button>
                        {app.status !== 'Verified' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleTeacherAction(app.id, 'approve', { assignedSubjects: draftSubjects })
                            }
                            className="inline-flex items-center gap-1 bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve Teacher
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-5 border-t border-brand-navy/10 space-y-4 text-xs">
                        <div className="grid md:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <p className="font-semibold text-brand-navy">Qualifications</p>
                            <p className="text-brand-navy/75 whitespace-pre-line bg-brand-offwhite p-3 rounded-lg border border-brand-navy/10">
                              {app.qualifications}
                            </p>
                          </div>
                          <div className="space-y-1.5">
                            <p className="font-semibold text-brand-navy">Teaching Experience</p>
                            <p className="text-brand-navy/75 whitespace-pre-line bg-brand-offwhite p-3 rounded-lg border border-brand-navy/10">
                              {app.experienceSummary}
                            </p>
                          </div>
                        </div>

                        {/* Supporting Documents */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <p className="font-semibold text-brand-navy">
                              Uploaded Verification Documents ({app.documents.length})
                            </p>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                handleTeacherAction(app.id, 'verify_documents', {
                                  documentsVerified: !app.documentsVerified,
                                })
                              }
                              className="text-xs font-semibold text-brand-navy hover:text-brand-gold underline"
                            >
                              {app.documentsVerified ? 'Documents Marked Verified' : 'Mark Documents Verified'}
                            </button>
                          </div>
                          {app.documents.length === 0 ? (
                            <p className="text-brand-navy/60">No documents attached.</p>
                          ) : (
                            <div className="grid sm:grid-cols-2 gap-2">
                              {app.documents.map((doc) => {
                                const docEntry: SubmittedDocumentEntry = {
                                  id: doc.id,
                                  ownerType: 'teacher',
                                  ownerUserId: app.userId,
                                  applicationId: app.id,
                                  applicantName: app.fullName,
                                  applicantEmail: app.email,
                                  originalName: doc.originalName,
                                  mimeType: doc.mimeType,
                                  sizeBytes: doc.sizeBytes,
                                  uploadedAt: doc.uploadedAt,
                                  verified: Boolean(doc.verified || app.documentsVerified),
                                  category: 'Teacher Verification Document',
                                  downloadPath: `/api/teacher-applications/${encodeURIComponent(
                                    app.id
                                  )}/documents/${encodeURIComponent(doc.id)}`,
                                };
                                return (
                                  <div
                                    key={doc.id}
                                    className="p-3 rounded-lg border border-brand-navy/10 bg-brand-offwhite flex items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-semibold text-brand-navy truncate">{doc.originalName}</p>
                                      <p className="text-[11px] text-brand-navy/60">
                                        {(doc.sizeBytes / 1024).toFixed(1)} KB · {doc.mimeType}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        disabled={loadingPreviewId === doc.id}
                                        onClick={() => openDocumentPreview(docEntry)}
                                        className="inline-flex items-center gap-1 text-brand-navy hover:text-brand-gold font-semibold"
                                      >
                                        <Eye className="w-3.5 h-3.5" /> View
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDownloadDocument(docEntry)}
                                        className="inline-flex items-center gap-1 text-brand-navy hover:text-brand-gold font-semibold"
                                      >
                                        <Download className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Assign Teaching Subjects */}
                        <div className="space-y-2">
                          <p className="font-semibold text-brand-navy">
                            Assigned Teaching Subjects ({draftSubjects.length} selected)
                          </p>
                          <div className="max-h-40 overflow-y-auto p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10 space-y-2.5">
                            {groupedSubjects.map((lvl) => (
                              <div key={lvl.level} className="space-y-1">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-gold">
                                  {lvl.sectionHeading}
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {lvl.categories.flatMap((cat) =>
                                    cat.subjects.map((subj) => {
                                      const key = makeTeacherSubjectKey(subj);
                                      const selected = draftSubjects.some((s) => makeTeacherSubjectKey(s) === key);
                                      return (
                                        <button
                                          key={key}
                                          type="button"
                                          onClick={() => {
                                            setSubjectEdits((prev) => {
                                              const cur = prev[app.id] ?? app.subjectsTaught;
                                              const exists = cur.some((s) => makeTeacherSubjectKey(s) === key);
                                              return {
                                                ...prev,
                                                [app.id]: exists
                                                  ? cur.filter((s) => makeTeacherSubjectKey(s) !== key)
                                                  : [...cur, subj],
                                              };
                                            });
                                          }}
                                          className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition-colors ${
                                            selected
                                              ? 'bg-brand-navy text-white border-brand-navy'
                                              : 'bg-white text-brand-navy border-brand-navy/15 hover:border-brand-gold'
                                          }`}
                                        >
                                          {subj.subjectName}
                                        </button>
                                      );
                                    })
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Admin Note & Info Request */}
                        <div className="space-y-2">
                          <input
                            type="text"
                            value={appNotes[app.id] ?? app.adminNote ?? ''}
                            onChange={(e) => setAppNotes((prev) => ({ ...prev, [app.id]: e.target.value }))}
                            placeholder="Optional administrator review note..."
                            className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-xs"
                          />
                          {showInfoBoxId === app.id && (
                            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 space-y-2">
                              <textarea
                                rows={2}
                                value={infoRequestDrafts[app.id] || ''}
                                onChange={(e) =>
                                  setInfoRequestDrafts((prev) => ({ ...prev, [app.id]: e.target.value }))
                                }
                                placeholder="Specify what additional documents or details the applicant should submit..."
                                className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleTeacherAction(app.id, 'request_info')}
                                className="bg-amber-700 hover:bg-amber-800 text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold"
                              >
                                Send Information Request
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Review Actions */}
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-brand-navy/10">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleTeacherAction(app.id, 'approve', { assignedSubjects: draftSubjects })
                            }
                            className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 rounded-lg font-semibold disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve Teacher
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setShowInfoBoxId(showInfoBoxId === app.id ? null : app.id)}
                            className="inline-flex items-center gap-1.5 border border-brand-navy/25 text-brand-navy hover:border-brand-navy px-3.5 py-2 rounded-lg font-semibold"
                          >
                            <MessageSquare className="w-3.5 h-3.5" /> Request Additional Info
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleTeacherAction(app.id, 'mark_pending')}
                            className="inline-flex items-center gap-1.5 border border-amber-300 text-amber-900 hover:bg-amber-50 px-3.5 py-2 rounded-lg font-semibold"
                          >
                            <Clock className="w-3.5 h-3.5" /> Mark as Pending
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleTeacherAction(app.id, 'reject')}
                            className="inline-flex items-center gap-1.5 border border-red-200 text-red-700 hover:bg-red-50 px-3.5 py-2 rounded-lg font-semibold"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject Application
                          </button>
                          {linkedTeacher && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleTeacherSuspension(linkedTeacher.id, !linkedTeacher.isSuspended)}
                              className="inline-flex items-center gap-1.5 ml-auto border border-brand-navy/20 text-brand-navy hover:border-brand-navy px-3.5 py-2 rounded-lg font-semibold"
                            >
                              {linkedTeacher.isSuspended ? (
                                <>
                                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" /> Activate Teacher
                                </>
                              ) : (
                                <>
                                  <ShieldAlert className="w-3.5 h-3.5 text-red-600" /> Suspend Teacher
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB C: SUBMITTED DOCUMENTS */}
      {activeSubTab === 'documents' && (
        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-brand-navy/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={docQuery}
                onChange={(e) => setDocQuery(e.target.value)}
                placeholder="Search document filename, applicant name, or email..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-brand-navy/20 text-xs focus:border-brand-navy outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${data.documents.length})` },
                  {
                    id: 'teacher',
                    label: `Teacher Docs (${data.documents.filter((d) => d.ownerType === 'teacher').length})`,
                  },
                  {
                    id: 'student',
                    label: `Student Docs (${data.documents.filter((d) => d.ownerType === 'student').length})`,
                  },
                ] as const
              ).map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => setDocOwnerFilter(flt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    docOwnerFilter === flt.id
                      ? 'bg-brand-navy text-white border-brand-navy'
                      : 'bg-brand-offwhite text-brand-navy border-brand-navy/15 hover:border-brand-gold'
                  }`}
                >
                  {flt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Attach Private Student Document Bar */}
          <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-brand-navy">Attach Student Document:</span>
            <select
              value={uploadStudentId}
              onChange={(e) => setUploadStudentId(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-brand-navy/20 text-xs bg-white min-w-[200px]"
            >
              <option value="">Select student account...</option>
              {data.students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.email})
                </option>
              ))}
            </select>
            <select
              value={uploadDocCategory}
              onChange={(e) => setUploadDocCategory(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-brand-navy/20 text-xs bg-white"
            >
              <option value="Student Admission Record">Admission Record</option>
              <option value="Academic Transcript">Academic Transcript</option>
              <option value="Payment Receipt">Payment Receipt</option>
              <option value="Guardian Consent Form">Guardian Consent Form</option>
            </select>
            <label className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              {uploadingStudentDoc ? 'Uploading...' : 'Upload PDF / Image'}
              <input
                type="file"
                accept=".pdf,image/png,image/jpeg"
                className="hidden"
                disabled={uploadingStudentDoc}
                onChange={handleUploadStudentDocument}
              />
            </label>
          </div>

          {/* Documents Table */}
          <div className="overflow-x-auto border border-brand-navy/10 rounded-xl">
            {filteredDocs.length === 0 ? (
              <p className="p-6 text-center text-xs text-brand-navy/60">No submitted documents match this filter.</p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-brand-offwhite border-b border-brand-navy/10 text-[11px] font-semibold uppercase tracking-wider text-brand-navy/60">
                  <tr>
                    <th className="py-2.5 px-3">Document</th>
                    <th className="py-2.5 px-3">Applicant</th>
                    <th className="py-2.5 px-3">Owner Type</th>
                    <th className="py-2.5 px-3">Size &amp; Format</th>
                    <th className="py-2.5 px-3">Uploaded</th>
                    <th className="py-2.5 px-3 text-right">Secure Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-navy/10">
                  {filteredDocs.map((doc) => (
                    <tr key={doc.id} className="hover:bg-brand-offwhite/60">
                      <td className="py-3 px-3">
                        <p className="font-semibold text-brand-navy">{doc.originalName}</p>
                        <p className="text-[11px] text-brand-navy/60">{doc.category || 'Private Document'}</p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-brand-navy">{doc.applicantName}</p>
                        <p className="text-[11px] font-mono text-brand-navy/60">{doc.applicantEmail}</p>
                      </td>
                      <td className="py-3 px-3 capitalize text-brand-navy">{doc.ownerType}</td>
                      <td className="py-3 px-3 text-brand-navy/70 tabular-nums">
                        {(doc.sizeBytes / 1024).toFixed(1)} KB · {doc.mimeType.split('/')[1]?.toUpperCase()}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-brand-navy/65 tabular-nums">
                        {formatGhanaDateTime(doc.uploadedAt)}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          disabled={loadingPreviewId === doc.id}
                          onClick={() => openDocumentPreview(doc)}
                          className="inline-flex items-center gap-1 border border-brand-navy/20 hover:border-brand-navy px-2.5 py-1.5 rounded-lg font-semibold text-brand-navy"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {loadingPreviewId === doc.id ? 'Opening...' : 'View'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadDocument(doc)}
                          className="inline-flex items-center gap-1 bg-brand-navy hover:bg-brand-gold text-white px-2.5 py-1.5 rounded-lg font-semibold"
                        >
                          <Download className="w-3.5 h-3.5" /> Download
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB D: ALL REGISTERED EMAIL ADDRESSES */}
      {activeSubTab === 'emails' && (
        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-brand-navy/45 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={emailQuery}
                onChange={(e) => setEmailQuery(e.target.value)}
                placeholder="Search registered email address, holder name, or status..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-brand-navy/20 text-xs focus:border-brand-navy outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(['All', 'Student', 'Teacher', 'Administrator', 'Applicant'] as const).map((typeOpt) => (
                <button
                  key={typeOpt}
                  type="button"
                  onClick={() => setEmailTypeFilter(typeOpt)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    emailTypeFilter === typeOpt
                      ? 'bg-brand-navy text-white border-brand-navy'
                      : 'bg-brand-offwhite text-brand-navy border-brand-navy/15 hover:border-brand-gold'
                  }`}
                >
                  {typeOpt}
                </button>
              ))}
              <button
                type="button"
                onClick={handleExportEmailsCsv}
                className="inline-flex items-center gap-1.5 bg-brand-gold hover:bg-brand-navy text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Export CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-brand-navy/10 rounded-xl">
            {filteredEmails.length === 0 ? (
              <p className="p-6 text-center text-xs text-brand-navy/60">No registered email addresses match this filter.</p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-brand-offwhite border-b border-brand-navy/10 text-[11px] font-semibold uppercase tracking-wider text-brand-navy/60">
                  <tr>
                    <th className="py-2.5 px-3">Email Address</th>
                    <th className="py-2.5 px-3">Account Holder</th>
                    <th className="py-2.5 px-3">Account Type</th>
                    <th className="py-2.5 px-3">Registration Date</th>
                    <th className="py-2.5 px-3">Account Status</th>
                    <th className="py-2.5 px-3 text-right">Profile</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-navy/10">
                  {filteredEmails.map((entry) => (
                    <tr key={entry.id} className="hover:bg-brand-offwhite/60">
                      <td className="py-3 px-3 font-mono text-[11px] text-brand-navy">{entry.email}</td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-brand-navy">{entry.name}</p>
                        {entry.gradeOrRole && <p className="text-[11px] text-brand-navy/60">{entry.gradeOrRole}</p>}
                      </td>
                      <td className="py-3 px-3 text-brand-navy font-medium">{entry.accountType}</td>
                      <td className="py-3 px-3 whitespace-nowrap text-brand-navy/65 tabular-nums">
                        {formatGhanaDateTime(entry.registeredAt)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-semibold text-brand-navy capitalize">
                        {entry.status}
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        {entry.accountType === 'Student' && entry.userId ? (
                          <button
                            type="button"
                            onClick={() => onOpenStudentProfile(entry.userId!)}
                            className="text-xs font-semibold text-brand-navy hover:text-brand-gold underline"
                          >
                            Open Student
                          </button>
                        ) : (
                          <span className="text-brand-navy/40">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* Full Admission Request Review Modal */}
      {selectedAdmission && (
        <div
          className="fixed inset-0 z-50 bg-brand-navy/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl bg-white rounded-2xl border border-brand-navy/15 shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-brand-offwhite border-b border-brand-navy/10 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-gold">
                  {selectedAdmission.referenceCode} · {selectedAdmission.type.replace('-', ' ')}
                </p>
                <h3 className="font-serif text-xl font-bold text-brand-navy">{selectedAdmission.applicantName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAdmission(null)}
                className="p-1.5 rounded-lg hover:bg-brand-navy/5"
              >
                <X className="w-4 h-4 text-brand-navy" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-brand-offwhite p-3.5 rounded-xl border border-brand-navy/10">
                <div>
                  <p className="text-brand-navy/55">Email</p>
                  <p className="font-mono font-medium text-brand-navy">{selectedAdmission.contactEmail || '—'}</p>
                </div>
                <div>
                  <p className="text-brand-navy/55">Phone</p>
                  <p className="font-medium text-brand-navy">{selectedAdmission.contactPhone || '—'}</p>
                </div>
                <div>
                  <p className="text-brand-navy/55">Class / Grade</p>
                  <p className="font-medium text-brand-navy">{selectedAdmission.gradeLevel || '—'}</p>
                </div>
                <div>
                  <p className="text-brand-navy/55">Location / School</p>
                  <p className="font-medium text-brand-navy">
                    {selectedAdmission.location || selectedAdmission.schoolName || '—'}
                  </p>
                </div>
              </div>
              <div>
                <p className="font-semibold text-brand-navy mb-1">Selected Subjects</p>
                <p className="text-brand-navy/80">{selectedAdmission.subjects.join(', ') || 'None specified'}</p>
              </div>
              {selectedAdmission.notes && (
                <div>
                  <p className="font-semibold text-brand-navy mb-1">Applicant Notes</p>
                  <p className="text-brand-navy/80 bg-brand-offwhite p-3 rounded-lg">{selectedAdmission.notes}</p>
                </div>
              )}
              <label className="block space-y-1">
                <span className="font-semibold text-brand-navy">Administrator Note</span>
                <input
                  type="text"
                  value={admissionNoteDraft}
                  onChange={(e) => setAdmissionNoteDraft(e.target.value)}
                  placeholder="Optional internal note for this admission..."
                  className="w-full px-3 py-2 rounded-lg border border-brand-navy/20"
                />
              </label>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-brand-navy/10">
                {(
                  [
                    { status: 'approved', label: 'Approve' },
                    { status: 'tutor_assigned', label: 'Assign Tutor' },
                    { status: 'enrolled', label: 'Mark Enrolled' },
                    { status: 'pending_review', label: 'Keep Pending' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.status}
                    type="button"
                    disabled={updatingAdmissionId === selectedAdmission.id}
                    onClick={() => handleUpdateAdmission(selectedAdmission, opt.status)}
                    className={`px-3.5 py-2 rounded-lg font-semibold transition-colors ${
                      opt.status === 'enrolled' || opt.status === 'approved'
                        ? 'bg-brand-navy hover:bg-brand-gold text-white'
                        : 'border border-brand-navy/20 text-brand-navy hover:border-brand-navy'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Safe In-App Private Document Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-brand-navy/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-4xl h-[85vh] bg-white rounded-2xl border border-brand-navy/15 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-brand-offwhite border-b border-brand-navy/10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-brand-navy truncate">{previewDoc.entry.originalName}</p>
                <p className="text-[11px] text-brand-navy/60">
                  {previewDoc.entry.applicantName} ({previewDoc.entry.applicantEmail}) · {previewDoc.contentType}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadDocument(previewDoc.entry)}
                  className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3 py-1.5 rounded-lg text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5" /> Download
                </button>
                <button
                  type="button"
                  onClick={closeDocumentPreview}
                  className="p-1.5 rounded-lg hover:bg-brand-navy/10"
                  aria-label="Close document preview"
                >
                  <X className="w-4 h-4 text-brand-navy" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-brand-offwhite overflow-auto flex items-center justify-center p-4">
              {previewDoc.contentType.startsWith('image/') ? (
                <img
                  src={previewDoc.objectUrl}
                  alt={previewDoc.entry.originalName}
                  className="max-w-full max-h-full object-contain rounded-lg border border-brand-navy/10 bg-white"
                />
              ) : (
                <iframe
                  src={previewDoc.objectUrl}
                  title={previewDoc.entry.originalName}
                  className="w-full h-full rounded-lg border border-brand-navy/10 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

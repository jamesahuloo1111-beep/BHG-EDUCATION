import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileText,
  KeyRound,
  Lock,
  Save,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { resolveUserTrack, SHS_PROGRAMMES, TUITION_PACKAGES } from '../../lib/packages';
import { formatGhanaDateTime } from '../../lib/time';
import { DateOfBirthField, formatFullDateOfBirth } from '../DateOfBirthField';
import type {
  AdmissionRequest,
  Course,
  Enrollment,
  PaymentTransaction,
  PublicUser,
  ShsProgramme,
  StudentAdmissionStatus,
  SubmittedDocumentEntry,
} from '../../types/lms';

interface StudentProfileDrawerProps {
  student: PublicUser | null;
  courses: Course[];
  enrollments: Enrollment[];
  payments: PaymentTransaction[];
  admissions: AdmissionRequest[];
  documents: SubmittedDocumentEntry[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onPreviewDocument: (doc: SubmittedDocumentEntry) => void;
}

const GRADE_OPTIONS = [
  'Upper Primary (Basic 4)',
  'Upper Primary (Basic 5)',
  'Upper Primary (Basic 6)',
  'Upper Primary (Basic 4–6)',
  'JHS 1',
  'JHS 2',
  'JHS 3 / BECE',
  'BECE Private Candidate',
  'SHS 1',
  'SHS 2',
  'SHS 3 / WASSCE',
  'SHS 1–3 / WAEC (WASSCE)',
  'WASSCE Private Candidate',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const idx = str.indexOf(',');
      if (idx === -1) {
        reject(new Error('Unable to read file contents.'));
        return;
      }
      resolve(str.slice(idx + 1));
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export const StudentProfileDrawer: React.FC<StudentProfileDrawerProps> = ({
  student,
  courses,
  enrollments,
  payments,
  admissions,
  documents,
  onClose,
  onRefresh,
  onPreviewDocument,
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'access' | 'history'>('profile');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [parentContact, setParentContact] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [birthdayVisibility, setBirthdayVisibility] = useState(true);
  const [gradeLevel, setGradeLevel] = useState('JHS 3 / BECE');
  const [shsProgramme, setShsProgramme] = useState<ShsProgramme>('Science');
  const [academicYear, setAcademicYear] = useState('');
  const [academicTerm, setAcademicTerm] = useState('Term 1');
  const [tuitionPackageId, setTuitionPackageId] = useState('');
  const [admissionStatus, setAdmissionStatus] = useState<StudentAdmissionStatus>('enrolled');
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);

  const [paymentRefInput, setPaymentRefInput] = useState('');
  const [paymentAmountInput, setPaymentAmountInput] = useState('');
  const [suspendReason, setSuspendReason] = useState('');

  const [docCategory, setDocCategory] = useState('Student Admission Record');
  const [uploadingDoc, setUploadingDoc] = useState(false);

  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [latestInvite, setLatestInvite] = useState<{
    inviteUrl: string;
    activationCode: string;
    expiresAt: string;
    emailSent: boolean;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    if (!student) return;
    setName(student.name);
    setPhone(student.phone || '');
    setParentContact(student.parentContact || '');
    setDateOfBirth(student.dateOfBirth || '');
    setBirthdayVisibility(student.birthdayVisibility !== false);
    setGradeLevel(student.gradeLevel || 'JHS 3 / BECE');
    setShsProgramme(student.shsProgramme || 'Science');
    setAcademicYear(student.academicYear || `${new Date().getFullYear()}/${new Date().getFullYear() + 1}`);
    setAcademicTerm(student.academicTerm || 'Term 1');
    setTuitionPackageId(student.tuitionPackageId || '');
    setAdmissionStatus(student.admissionStatus || (student.isSuspended ? 'suspended' : 'enrolled'));
    setSelectedCourseIds(student.selectedCourseIds || []);
    setSuspendReason(student.suspensionReason || '');
    setFeedback('');
    setError('');
    setLatestInvite(null);
  }, [student]);

  const safeCourses = useMemo(() => (Array.isArray(courses) ? courses : []), [courses]);
  const studentTrack = useMemo(() => resolveUserTrack(gradeLevel), [gradeLevel]);
  const trackCourses = useMemo(() => safeCourses.filter((c) => c.level === studentTrack), [safeCourses, studentTrack]);

  if (!student) return null;

  const grantedCourseIds = Array.isArray(student.grantedCourseIds) ? student.grantedCourseIds : [];
  const studentEmailLower = (student.email || '').toLowerCase();
  const studentEnrollments = (Array.isArray(enrollments) ? enrollments : []).filter((e) => e.userId === student.id);
  const studentPayments = (Array.isArray(payments) ? payments : []).filter((p) => p.userId === student.id);
  const studentAdmissions = (Array.isArray(admissions) ? admissions : []).filter(
    (a) =>
      a.userId === student.id ||
      (Boolean(a.contactEmail) && Boolean(studentEmailLower) && a.contactEmail!.toLowerCase() === studentEmailLower)
  );
  const studentDocs = (Array.isArray(documents) ? documents : []).filter(
    (d) => d.ownerType === 'student' && d.ownerUserId === student.id
  );

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    setError('');
    try {
      await api.updateAdminStudent(student.id, {
        name: name.trim(),
        phone: phone.trim(),
        parentContact: parentContact.trim(),
        dateOfBirth: dateOfBirth.trim(),
        birthdayVisibility,
        academicCategory: studentTrack,
        gradeLevel,
        shsProgramme: studentTrack === 'SHS / WASSCE' ? shsProgramme : undefined,
        academicYear: academicYear.trim(),
        academicTerm,
        tuitionPackageId,
        admissionStatus,
        selectedCourseIds,
      });
      await onRefresh();
      setFeedback('Student profile, class level, package, and selected subjects saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save student changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubjectAccess = async (courseId: string, action: 'grant' | 'revoke') => {
    setBusyAction(`access:${courseId}`);
    setFeedback('');
    setError('');
    try {
      await api.updateStudentSubjectAccess(student.id, {
        courseId,
        action,
        paymentReference: paymentRefInput.trim() || undefined,
        amountGhs: paymentAmountInput.trim() || undefined,
      });
      await onRefresh();
      setFeedback(action === 'grant' ? 'Subject access granted.' : 'Subject access revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update subject access.');
    } finally {
      setBusyAction('');
    }
  };

  const handleToggleSuspension = async (nextSuspended: boolean) => {
    setBusyAction('status');
    setFeedback('');
    setError('');
    try {
      await api.toggleStudentStatus(student.id, {
        suspended: nextSuspended,
        reason: nextSuspended ? suspendReason.trim() || 'Suspended by B.H.G Administration.' : undefined,
      });
      await onRefresh();
      setFeedback(nextSuspended ? 'Student account suspended.' : 'Student account activated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change student account status.');
    } finally {
      setBusyAction('');
    }
  };

  const handleIssueInvite = async () => {
    setBusyAction('invite');
    setFeedback('');
    setError('');
    try {
      const res = await api.issueStudentInvitation(student.id);
      setLatestInvite(res.invitation);
      await onRefresh();
      setFeedback('Generated a fresh 7-day student password-setup invitation link and activation code.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate invitation.');
    } finally {
      setBusyAction('');
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingDoc(true);
    setFeedback('');
    setError('');
    try {
      const base64Data = await fileToBase64(file);
      await api.uploadStudentDocument({
        studentId: student.id,
        category: docCategory,
        originalName: file.name,
        mimeType: file.type || 'application/pdf',
        base64Data,
      });
      await onRefresh();
      setFeedback(`Uploaded "${file.name}" to ${student.name}'s secure document file.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload student document.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      setError('Clipboard unavailable.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-navy/60 backdrop-blur-[1px] flex items-center justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="student-drawer-title"
    >
      <div className="w-full max-w-3xl h-full bg-white shadow-2xl border-l border-brand-navy/15 flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-brand-navy/10 bg-brand-offwhite flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-gold">
              Student Record · {student.studentCode || student.id.slice(0, 12)}
            </p>
            <h2 id="student-drawer-title" className="font-serif text-2xl font-bold text-brand-navy truncate">
              {student.name}
            </h2>
            <p className="text-xs text-brand-navy/65 mt-0.5">
              {student.email} · {student.gradeLevel}
              {student.isSuspended
                ? ' · Suspended'
                : student.requiresPasswordSetup
                  ? ' · Invitation Pending'
                  : ' · Active'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-brand-navy/70 hover:text-brand-navy hover:bg-brand-navy/5 shrink-0"
            aria-label="Close student profile"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Navigation */}
        <div className="px-6 py-2.5 border-b border-brand-navy/10 flex flex-wrap gap-1.5 bg-white">
          {(
            [
              { id: 'profile', label: 'Profile & Subjects' },
              { id: 'access', label: `Subject Access (${grantedCourseIds.length} Unlocked)` },
              { id: 'history', label: `Documents & History (${studentDocs.length + studentPayments.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                activeTab === t.id
                  ? 'bg-brand-navy text-white'
                  : 'text-brand-navy/70 hover:text-brand-navy bg-brand-offwhite'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {feedback && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              {feedback}
            </div>
          )}
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
          )}

          {/* TAB 1: Profile & Subjects */}
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Full Name</span>
                  <input
                    required
                    minLength={2}
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Registered Email</span>
                  <input
                    disabled
                    type="email"
                    value={student.email}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/10 bg-brand-offwhite text-sm text-brand-navy/70"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Phone / WhatsApp</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 024 000 0000"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Parent / Guardian Contact</span>
                  <input
                    type="text"
                    value={parentContact}
                    onChange={(e) => setParentContact(e.target.value)}
                    placeholder="Parent name and phone"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Class / Grade</span>
                  <select
                    value={GRADE_OPTIONS.includes(gradeLevel) ? gradeLevel : GRADE_OPTIONS[6]}
                    onChange={(e) => setGradeLevel(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    {GRADE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
                {studentTrack === 'SHS / WASSCE' && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-brand-navy">SHS Programme</span>
                    <select
                      value={shsProgramme}
                      onChange={(e) => setShsProgramme(e.target.value as ShsProgramme)}
                      className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                    >
                      {SHS_PROGRAMMES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Academic Year</span>
                  <input
                    type="text"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Academic Term</span>
                  <select
                    value={academicTerm}
                    onChange={(e) => setAcademicTerm(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="Term 1">Term 1</option>
                    <option value="Term 2">Term 2</option>
                    <option value="Term 3">Term 3</option>
                    <option value="Vacation Intensive">Vacation Intensive</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Assigned Tuition Package</span>
                  <select
                    value={tuitionPackageId}
                    onChange={(e) => setTuitionPackageId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="">No package assigned</option>
                    {TUITION_PACKAGES.map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.name} (GHS {pkg.priceGhs}/mo)
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Admission Status</span>
                  <select
                    value={admissionStatus}
                    onChange={(e) => setAdmissionStatus(e.target.value as StudentAdmissionStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-sm bg-white"
                  >
                    <option value="enrolled">Enrolled</option>
                    <option value="approved">Approved</option>
                    <option value="pending_review">Pending Review</option>
                    <option value="waitlisted">Waitlisted</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>
                <DateOfBirthField
                  key={student.id}
                  compact
                  label="Date of Birth (Day, Month & Year)"
                  value={dateOfBirth}
                  onChange={setDateOfBirth}
                  className="sm:col-span-2"
                />
                <div className="flex items-center pt-4">
                  <label className="flex items-center gap-2 text-xs font-medium text-brand-navy cursor-pointer">
                    <input
                      type="checkbox"
                      checked={birthdayVisibility}
                      onChange={(e) => setBirthdayVisibility(e.target.checked)}
                      className="w-4 h-4 accent-brand-navy"
                    />
                    <span>Show birthday publicly (month &amp; day only)</span>
                  </label>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-brand-navy">
                    Assigned Track Subjects ({studentTrack})
                  </span>
                  <span className="text-xs font-semibold text-brand-gold tabular-nums">
                    {selectedCourseIds.length} selected
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-2 p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10 max-h-48 overflow-y-auto">
                  {trackCourses.map((c) => {
                    const checked = selectedCourseIds.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-md border text-xs cursor-pointer ${
                          checked
                            ? 'bg-brand-navy text-white border-brand-navy'
                            : 'bg-white text-brand-navy border-brand-navy/15'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedCourseIds((prev) =>
                              prev.includes(c.id) ? prev.filter((id) => id !== c.id) : [...prev, c.id]
                            )
                          }
                          className="accent-brand-gold"
                        />
                        <span className="truncate">{c.subjectName || c.subject}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-brand-navy/10">
                <p className="text-[11px] text-brand-navy/60">
                  Registered: {formatGhanaDateTime(student.createdAt)} · Source:{' '}
                  {student.registrationSource === 'admin_manual' ? 'Direct Admin Enrollment' : 'Self-Registration'}
                </p>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold disabled:opacity-60 text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? 'Saving...' : 'Save Student Changes'}
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: Subject Access, Invitation & Account Status */}
          {activeTab === 'access' && (
            <div className="space-y-5">
              {/* Account Activation / Invitation */}
              <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-brand-navy">Student Password Setup &amp; Invitation</p>
                    <p className="text-[11px] text-brand-navy/65">
                      Status:{' '}
                      {student.requiresPasswordSetup
                        ? 'Awaiting initial password setup'
                        : student.invitationStatus === 'activated'
                          ? 'Activated by student'
                          : 'Active account'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === 'invite'}
                    onClick={handleIssueInvite}
                    className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-2 rounded-lg text-xs font-semibold disabled:opacity-60"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {busyAction === 'invite' ? 'Generating...' : 'Generate Invitation Link & Code'}
                  </button>
                </div>

                {latestInvite && (
                  <div className="p-3 rounded-lg bg-white border border-brand-gold/40 space-y-2 text-xs">
                    <div className="flex items-center gap-2">
                      <input
                        readOnly
                        value={latestInvite.inviteUrl}
                        className="flex-1 px-2.5 py-1.5 rounded border border-brand-navy/15 font-mono text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => handleCopy('drawer-link', latestInvite.inviteUrl)}
                        className="inline-flex items-center gap-1 bg-brand-navy text-white px-2.5 py-1.5 rounded text-[11px] font-semibold"
                      >
                        <Copy className="w-3 h-3" /> {copiedKey === 'drawer-link' ? 'Copied' : 'Copy Link'}
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold tracking-[0.2em] text-brand-navy">
                        Code: {latestInvite.activationCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy('drawer-code', latestInvite.activationCode)}
                        className="text-[11px] font-semibold text-brand-navy hover:text-brand-gold underline"
                      >
                        {copiedKey === 'drawer-code' ? 'Copied!' : 'Copy Code'}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Grant / Revoke Paid Subject Access */}
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-brand-navy">Subject Access Controls ({studentTrack})</h3>
                  <p className="text-xs text-brand-navy/65">
                    Grant or revoke paid access to subjects. Enter an optional payment reference and GHS amount to log
                    with each unlock.
                  </p>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={paymentRefInput}
                    onChange={(e) => setPaymentRefInput(e.target.value)}
                    placeholder="Payment reference (e.g. MOMO-88412)"
                    className="px-3 py-2 rounded-lg border border-brand-navy/20 text-xs"
                  />
                  <input
                    type="text"
                    value={paymentAmountInput}
                    onChange={(e) => setPaymentAmountInput(e.target.value)}
                    placeholder="Amount GHS (e.g. 500)"
                    className="px-3 py-2 rounded-lg border border-brand-navy/20 text-xs"
                  />
                </div>
                <div className="divide-y divide-brand-navy/10 border border-brand-navy/10 rounded-xl overflow-hidden">
                  {trackCourses.map((course) => {
                    const isGranted = grantedCourseIds.includes(course.id);
                    const rec = student.subjectAccess?.[course.id];
                    const busy = busyAction === `access:${course.id}`;
                    return (
                      <div key={course.id} className="px-4 py-3 flex items-center justify-between gap-3 bg-white">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-brand-navy truncate">{course.title}</p>
                          <p className="text-[11px] text-brand-navy/60">
                            {isGranted
                              ? `Unlocked${rec?.paymentReference ? ` · Ref: ${rec.paymentReference}` : ''}`
                              : rec?.status === 'pending'
                                ? 'Assigned / Pending Payment Verification'
                                : 'Locked'}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSubjectAccess(course.id, isGranted ? 'revoke' : 'grant')}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                            isGranted
                              ? 'border border-red-200 text-red-700 hover:bg-red-50'
                              : 'bg-brand-navy hover:bg-brand-gold text-white'
                          }`}
                        >
                          {isGranted ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          {busy ? 'Saving...' : isGranted ? 'Revoke' : 'Grant Access'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Suspend / Activate Account */}
              <div className="p-4 rounded-xl border border-brand-navy/15 bg-white space-y-3">
                <div className="flex items-center gap-2">
                  {student.isSuspended ? (
                    <ShieldAlert className="w-4 h-4 text-red-600" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  )}
                  <h3 className="text-xs font-bold text-brand-navy">
                    Account Status: {student.isSuspended ? 'Suspended' : 'Active'}
                  </h3>
                </div>
                {!student.isSuspended && (
                  <input
                    type="text"
                    value={suspendReason}
                    onChange={(e) => setSuspendReason(e.target.value)}
                    placeholder="Optional reason for suspending this student account"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-xs"
                  />
                )}
                <button
                  type="button"
                  disabled={busyAction === 'status'}
                  onClick={() => handleToggleSuspension(!student.isSuspended)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    student.isSuspended
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      : 'bg-red-600 hover:bg-red-700 text-white'
                  }`}
                >
                  {busyAction === 'status'
                    ? 'Updating...'
                    : student.isSuspended
                      ? 'Reactivate Student Account'
                      : 'Suspend Student Account'}
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: Documents & Enrollment / Payment History */}
          {activeTab === 'history' && (
            <div className="space-y-6">
              {/* Student Private Documents */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-brand-navy">Private Student Documents</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={docCategory}
                      onChange={(e) => setDocCategory(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-brand-navy/20 text-xs bg-white"
                    >
                      <option value="Student Admission Record">Admission Record</option>
                      <option value="Academic Transcript">Academic Transcript</option>
                      <option value="Payment Receipt">Payment Receipt</option>
                      <option value="Guardian Consent Form">Guardian Consent Form</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      {uploadingDoc ? 'Uploading...' : 'Attach PDF/Image'}
                      <input
                        type="file"
                        accept=".pdf,image/png,image/jpeg"
                        className="hidden"
                        disabled={uploadingDoc}
                        onChange={handleUploadDoc}
                      />
                    </label>
                  </div>
                </div>

                {studentDocs.length === 0 ? (
                  <p className="text-xs text-brand-navy/60 p-4 rounded-lg bg-brand-offwhite border border-brand-navy/10">
                    No private documents attached to this student yet.
                  </p>
                ) : (
                  <div className="divide-y divide-brand-navy/10 border border-brand-navy/10 rounded-xl">
                    {studentDocs.map((doc) => (
                      <div key={doc.id} className="px-4 py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-brand-navy truncate flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                            {doc.originalName}
                          </p>
                          <p className="text-[11px] text-brand-navy/60">
                            {doc.category || 'Document'} · {(Number.isFinite(Number(doc.sizeBytes)) ? Number(doc.sizeBytes) / 1024 : 0).toFixed(1)} KB · {formatGhanaDateTime(doc.uploadedAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onPreviewDocument(doc)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                          >
                            <Eye className="w-3.5 h-3.5" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => api.downloadProtectedDocument(doc.downloadPath, doc.originalName)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                          >
                            <Download className="w-3.5 h-3.5" /> Download
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tuition Package & Payment History */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-brand-navy">Tuition Package Requests &amp; Payments</h3>
                {studentPayments.length === 0 ? (
                  <p className="text-xs text-brand-navy/60">No tuition package payments submitted yet.</p>
                ) : (
                  <div className="space-y-2">
                    {studentPayments.map((pay) => (
                      <div
                        key={pay.id}
                        className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-brand-navy">
                            {pay.packageName} · GHS {pay.priceGhs}
                          </p>
                          <p className="text-brand-navy/65">
                            Ref: <span className="font-mono">{pay.transactionRef}</span> · {pay.paymentMethod} ·{' '}
                            {formatGhanaDateTime(pay.createdAt)}
                          </p>
                        </div>
                        <span className="font-semibold text-brand-navy capitalize">
                          {(pay.status || 'pending_verification').replace(/_/g, ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Active Course Enrollments */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-brand-navy">Course Enrollment History</h3>
                {studentEnrollments.length === 0 ? (
                  <p className="text-xs text-brand-navy/60">No course enrollments recorded yet.</p>
                ) : (
                  <div className="space-y-2">
                    {studentEnrollments.map((enr) => {
                      const course = safeCourses.find((c) => c.id === enr.courseId);
                      const completedCount = Array.isArray(enr.completedLessonIds) ? enr.completedLessonIds.length : 0;
                      return (
                        <div
                          key={enr.id}
                          className="p-3 rounded-lg border border-brand-navy/10 text-xs flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-semibold text-brand-navy">{course?.title || enr.courseId}</p>
                            <p className="text-brand-navy/60">
                              Enrolled {formatGhanaDateTime(enr.enrolledAt)} · {completedCount} lessons
                              completed
                            </p>
                          </div>
                          {enr.certificateId && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Certified
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Linked Admission Applications */}
              {studentAdmissions.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-brand-navy">Linked Admission Applications</h3>
                  <div className="space-y-2">
                    {studentAdmissions.map((adm) => (
                      <div
                        key={adm.id}
                        className="p-3 rounded-lg border border-brand-navy/10 bg-brand-offwhite text-xs space-y-1"
                      >
                        <p className="font-semibold text-brand-navy">
                          {adm.referenceCode || adm.id} · {(adm.type || 'admission').replace(/-/g, ' ').toUpperCase()} ·{' '}
                          <span className="capitalize">{(adm.status || 'pending_review').replace(/_/g, ' ')}</span>
                        </p>
                        <p className="text-brand-navy/65">
                          {adm.dateOfBirth ? `DOB: ${formatFullDateOfBirth(adm.dateOfBirth)} · ` : ''}
                          Subjects:{' '}
                          {Array.isArray(adm.subjects) && adm.subjects.length > 0
                            ? adm.subjects.join(', ')
                            : adm.subjectCount
                              ? `${adm.subjectCount} subject(s) requested`
                              : 'None specified'}{' '}
                          · Submitted {formatGhanaDateTime(adm.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

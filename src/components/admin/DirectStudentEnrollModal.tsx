import React, { useMemo, useState } from 'react';
import { CheckCircle2, Copy, KeyRound, ShieldCheck, UserPlus, X } from 'lucide-react';
import { api } from '../../lib/api';
import { resolveUserTrack, SHS_PROGRAMMES, TUITION_PACKAGES } from '../../lib/packages';
import type { Course, LevelTrack, PublicUser, ShsProgramme, StudentAdmissionStatus } from '../../types/lms';

interface DirectStudentEnrollModalProps {
  open: boolean;
  courses: Course[];
  onClose: () => void;
  onCreated: (student: PublicUser) => Promise<void> | void;
  onOpenStudentProfile: (studentId: string) => void;
}

const GRADE_OPTIONS_BY_CATEGORY: Record<LevelTrack, string[]> = {
  'Upper Primary': ['Upper Primary (Basic 4)', 'Upper Primary (Basic 5)', 'Upper Primary (Basic 6)'],
  'JHS / BECE': ['JHS 1', 'JHS 2', 'JHS 3 / BECE', 'BECE Private Candidate'],
  'SHS / WASSCE': ['SHS 1', 'SHS 2', 'SHS 3 / WASSCE', 'WASSCE Private Candidate'],
};

const CURRENT_YEAR = new Date().getFullYear();

export const DirectStudentEnrollModal: React.FC<DirectStudentEnrollModalProps> = ({
  open,
  courses,
  onClose,
  onCreated,
  onOpenStudentProfile,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [parentContact, setParentContact] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [academicCategory, setAcademicCategory] = useState<LevelTrack>('JHS / BECE');
  const [gradeLevel, setGradeLevel] = useState('JHS 3 / BECE');
  const [shsProgramme, setShsProgramme] = useState<ShsProgramme>('Science');
  const [academicYear, setAcademicYear] = useState(`${CURRENT_YEAR}/${CURRENT_YEAR + 1}`);
  const [academicTerm, setAcademicTerm] = useState('Term 1');
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [tuitionPackageId, setTuitionPackageId] = useState('');
  const [admissionStatus, setAdmissionStatus] = useState<StudentAdmissionStatus>('enrolled');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [createdResult, setCreatedResult] = useState<{
    student: PublicUser;
    studentCode: string;
    invitation: {
      inviteUrl: string;
      activationCode: string;
      expiresAt: string;
      emailSent: boolean;
    };
  } | null>(null);

  const trackCourses = useMemo(
    () => courses.filter((c) => c.level === resolveUserTrack(gradeLevel)),
    [courses, gradeLevel]
  );

  if (!open) return null;

  const resetForm = () => {
    setName('');
    setEmail('');
    setPhone('');
    setParentContact('');
    setDateOfBirth('');
    setAcademicCategory('JHS / BECE');
    setGradeLevel('JHS 3 / BECE');
    setShsProgramme('Science');
    setAcademicYear(`${CURRENT_YEAR}/${CURRENT_YEAR + 1}`);
    setAcademicTerm('Term 1');
    setSelectedCourseIds([]);
    setTuitionPackageId('');
    setAdmissionStatus('enrolled');
    setError('');
    setCreatedResult(null);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleCategoryChange = (nextCategory: LevelTrack) => {
    setAcademicCategory(nextCategory);
    const defaultGrade = GRADE_OPTIONS_BY_CATEGORY[nextCategory][0];
    setGradeLevel(defaultGrade);
    setSelectedCourseIds([]);
  };

  const toggleCourse = (courseId: string) => {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    );
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      setError('Unable to copy to clipboard in this browser.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.createAdminStudent({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim() || undefined,
        parentContact: parentContact.trim() || undefined,
        dateOfBirth: dateOfBirth.trim() || undefined,
        academicCategory,
        gradeLevel,
        shsProgramme: academicCategory === 'SHS / WASSCE' ? shsProgramme : undefined,
        academicYear: academicYear.trim(),
        academicTerm: academicTerm.trim(),
        selectedCourseIds,
        tuitionPackageId: tuitionPackageId || undefined,
        admissionStatus,
      });
      setCreatedResult(res);
      await onCreated(res.student);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create student account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-navy/60 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="direct-enroll-title"
    >
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-brand-navy/15 shadow-xl overflow-hidden my-8">
        <div className="px-6 py-4 border-b border-brand-navy/10 flex items-center justify-between gap-3 bg-brand-offwhite">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-gold">
              Administrator Direct Student Enrollment
            </p>
            <h2 id="direct-enroll-title" className="font-serif text-xl font-bold text-brand-navy">
              {createdResult ? 'Student Enrolled & Invitation Ready' : 'Add Student Manually'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-brand-navy/70 hover:text-brand-navy hover:bg-brand-navy/5"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[80vh] overflow-y-auto">
          {createdResult ? (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs text-emerald-950">
                  <p className="font-semibold text-sm">
                    {createdResult.student.name} has been added to the B.H.G Student Database.
                  </p>
                  <p>
                    Student ID: <span className="font-mono font-bold">{createdResult.studentCode}</span> · Email:{' '}
                    <span className="font-mono">{createdResult.student.email}</span> · Level:{' '}
                    {createdResult.student.gradeLevel}
                  </p>
                  <p className="text-emerald-800">
                    Payment &amp; subject-access controls remain protected: no paid subjects were automatically unlocked.
                    Share the secure password-setup link or 6-digit activation code below with the student.
                  </p>
                </div>
              </div>

              <div className="space-y-3 p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-brand-navy flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-brand-gold" /> Student Invitation Setup Link (Valid 7 Days)
                  </span>
                  <span className="text-[11px] font-medium text-brand-navy/65">
                    {createdResult.invitation.emailSent ? 'Emailed to student' : 'Share directly with student'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={createdResult.invitation.inviteUrl}
                    className="flex-1 px-3 py-2 rounded-lg border border-brand-navy/15 bg-white text-xs font-mono text-brand-navy"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopy('link', createdResult.invitation.inviteUrl)}
                    className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedKey === 'link' ? 'Copied' : 'Copy Link'}
                  </button>
                </div>

                <div className="pt-2 border-t border-brand-navy/10 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold text-brand-navy/65">6-Digit Activation Code</p>
                    <p className="font-mono text-lg font-bold tracking-[0.25em] text-brand-navy tabular-nums">
                      {createdResult.invitation.activationCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('code', createdResult.invitation.activationCode)}
                    className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-navy"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedKey === 'code' ? 'Copied Code' : 'Copy Code'}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => resetForm()}
                  className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-4 py-2.5 rounded-lg text-xs font-semibold text-brand-navy"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Enroll Another Student
                </button>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = createdResult.student.id;
                      handleClose();
                      onOpenStudentProfile(targetId);
                    }}
                    className="inline-flex items-center gap-1.5 bg-brand-gold hover:bg-brand-navy text-white px-4 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                  >
                    Open Student Profile &amp; Access
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="bg-brand-navy hover:bg-brand-navy/90 text-white px-4 py-2.5 rounded-lg text-xs font-semibold"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
              )}

              <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 flex items-start gap-2.5 text-xs text-brand-navy/75">
                <ShieldCheck className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                <p>
                  Creates a verified student record with a unique <span className="font-mono font-semibold">BHG-STU</span>{' '}
                  ID and a secure password-setup invitation link. Payment &amp; subject-access controls remain enforced
                  until payment is verified or subjects are explicitly granted.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Student Full Name *</span>
                  <input
                    required
                    minLength={2}
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Kwame Boateng"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Student Gmail / Email Address *</span>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@gmail.com"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Phone / WhatsApp Number</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. 024 000 0000"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Parent / Guardian Contact</span>
                  <input
                    type="text"
                    value={parentContact}
                    onChange={(e) => setParentContact(e.target.value)}
                    placeholder="Name & phone (e.g. Mrs. Boateng · 055 123 4567)"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Date of Birth (Optional)</span>
                  <input
                    type="date"
                    min="1920-01-01"
                    max={new Date().toISOString().slice(0, 10)}
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white tabular-nums"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Academic Category *</span>
                  <select
                    value={academicCategory}
                    onChange={(e) => handleCategoryChange(e.target.value as LevelTrack)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                  >
                    <option value="Upper Primary">Upper Primary (Basic 4–6)</option>
                    <option value="JHS / BECE">JHS / BECE</option>
                    <option value="SHS / WASSCE">SHS / WASSCE</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Class / Grade *</span>
                  <select
                    value={gradeLevel}
                    onChange={(e) => {
                      setGradeLevel(e.target.value);
                      setSelectedCourseIds([]);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                  >
                    {GRADE_OPTIONS_BY_CATEGORY[academicCategory].map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>

                {academicCategory === 'SHS / WASSCE' && (
                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-brand-navy">SHS Programme</span>
                    <select
                      value={shsProgramme}
                      onChange={(e) => setShsProgramme(e.target.value as ShsProgramme)}
                      className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                    >
                      {SHS_PROGRAMMES.map((prog) => (
                        <option key={prog} value={prog}>
                          {prog}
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
                    placeholder="2026/2027"
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Academic Term</span>
                  <select
                    value={academicTerm}
                    onChange={(e) => setAcademicTerm(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                  >
                    <option value="Term 1">Term 1</option>
                    <option value="Term 2">Term 2</option>
                    <option value="Term 3">Term 3</option>
                    <option value="Vacation Intensive">Vacation Intensive</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Tuition Package (Optional)</span>
                  <select
                    value={tuitionPackageId}
                    onChange={(e) => setTuitionPackageId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                  >
                    <option value="">No package assigned yet</option>
                    {TUITION_PACKAGES.map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.name} — GHS {pkg.priceGhs}/mo
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">Admission Status</span>
                  <select
                    value={admissionStatus}
                    onChange={(e) => setAdmissionStatus(e.target.value as StudentAdmissionStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                  >
                    <option value="enrolled">Enrolled</option>
                    <option value="approved">Approved</option>
                    <option value="pending_review">Pending Review</option>
                    <option value="waitlisted">Waitlisted</option>
                  </select>
                </label>
              </div>

              {/* Selected Subjects */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-brand-navy">
                    Selected Subjects ({academicCategory})
                  </span>
                  <span className="text-[11px] font-semibold text-brand-gold tabular-nums">
                    {selectedCourseIds.length} selected
                  </span>
                </div>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-brand-navy/15 bg-brand-offwhite p-3 grid sm:grid-cols-2 gap-2">
                  {trackCourses.length === 0 ? (
                    <p className="text-xs text-brand-navy/60 col-span-2">No courses loaded for this track yet.</p>
                  ) : (
                    trackCourses.map((course) => {
                      const checked = selectedCourseIds.includes(course.id);
                      return (
                        <label
                          key={course.id}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-md border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'bg-brand-navy text-white border-brand-navy'
                              : 'bg-white text-brand-navy border-brand-navy/15 hover:border-brand-gold'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCourse(course.id)}
                            className="accent-brand-gold"
                          />
                          <span className="truncate">{course.subjectName || course.subject}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-brand-navy/10">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2.5 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy hover:border-brand-navy"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold disabled:opacity-60 text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {submitting ? 'Enrolling Student...' : 'Enroll Student & Generate Invite'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

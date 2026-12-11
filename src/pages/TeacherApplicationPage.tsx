import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  GraduationCap,
  LogOut,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Video,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import {
  getAllCatalogSubjects,
  groupTeacherSubjectsByLevelAndCategory,
  makeTeacherSubjectKey,
} from '../lib/curriculumCatalog';
import type {
  Course,
  LevelTrack,
  TeacherApplication,
  TeacherAssignedSubject,
  TeacherVerificationStatus,
} from '../types/lms';

interface PendingUploadFile {
  originalName: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg';
  sizeBytes: number;
  base64Data: string;
}

const MAX_FILE_SIZE_BYTES = 3 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/jpg']);

function readFileAsBase64(file: File): Promise<PendingUploadFile> {
  return new Promise((resolve, reject) => {
    const lowerName = file.name.toLowerCase();
    let rawMime = file.type.toLowerCase();
    if (!rawMime) {
      if (lowerName.endsWith('.pdf')) rawMime = 'application/pdf';
      else if (lowerName.endsWith('.png')) rawMime = 'image/png';
      else if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) rawMime = 'image/jpeg';
    }
    if (!ALLOWED_MIME_TYPES.has(rawMime)) {
      reject(new Error(`"${file.name}" must be a PDF, PNG, or JPG file.`));
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      reject(new Error(`"${file.name}" exceeds the 3 MB limit per file.`));
      return;
    }
    const mimeType = (rawMime === 'image/jpg' ? 'image/jpeg' : rawMime) as
      | 'application/pdf'
      | 'image/png'
      | 'image/jpeg';

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error(`Unable to read "${file.name}".`));
        return;
      }
      resolve({
        originalName: file.name,
        mimeType,
        sizeBytes: file.size,
        base64Data: result.slice(commaIdx + 1),
      });
    };
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const TeacherApplicationPage: React.FC = () => {
  const { user, establishSession, refreshMe, logout } = useAuth();

  const [courses, setCourses] = useState<Course[]>([]);
  const [myApplication, setMyApplication] = useState<TeacherApplication | null>(null);
  const [loadingPortal, setLoadingPortal] = useState(false);

  // Applicant Form State
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('Prefer not to say');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [password, setPassword] = useState('');
  const [schoolOrInstitution, setSchoolOrInstitution] = useState('');
  const [educationalLevels, setEducationalLevels] = useState<LevelTrack[]>(['JHS / BECE']);
  const [selectedSubjects, setSelectedSubjects] = useState<TeacherAssignedSubject[]>([]);
  const [yearsExperience, setYearsExperience] = useState(3);
  const [experienceSummary, setExperienceSummary] = useState('');
  const [qualifications, setQualifications] = useState('');
  const [uploadFiles, setUploadFiles] = useState<PendingUploadFile[]>([]);

  // Additional Information Response State (for Pending applicants)
  const [infoReplyText, setInfoReplyText] = useState('');
  const [infoReplyFiles, setInfoReplyFiles] = useState<PendingUploadFile[]>([]);
  const [submittingReply, setSubmittingReply] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getCourses()
      .then((res) => setCourses(Array.isArray(res?.courses) ? res.courses : []))
      .catch(() => setCourses([]));
  }, []);

  const loadMyApplication = async () => {
    setLoadingPortal(true);
    try {
      const [meRes, appRes] = await Promise.all([refreshMe(), api.getMyTeacherApplication()]);
      if (appRes?.application) {
        setMyApplication(appRes.application);
      } else {
        setMyApplication(null);
      }
      if (!meRes && appRes?.user) {
        // user already in context
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your teacher application status.');
    } finally {
      setLoadingPortal(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'instructor') {
      loadMyApplication();
    } else {
      setMyApplication(null);
    }
  }, [user?.id, user?.role]);

  const allCatalogSubjects = getAllCatalogSubjects(courses);
  const groupedSubjects = groupTeacherSubjectsByLevelAndCategory(allCatalogSubjects);

  const toggleEducationalLevel = (level: LevelTrack) => {
    setEducationalLevels((prev) =>
      prev.includes(level) ? prev.filter((item) => item !== level) : [...prev, level]
    );
  };

  const toggleSubject = (subject: TeacherAssignedSubject) => {
    const targetKey = makeTeacherSubjectKey(subject);
    setSelectedSubjects((prev) => {
      const exists = prev.some((item) => makeTeacherSubjectKey(item) === targetKey);
      const next = exists ? prev.filter((item) => makeTeacherSubjectKey(item) !== targetKey) : [...prev, subject];
      if (!exists && !educationalLevels.includes(subject.level)) {
        setEducationalLevels((lvls) => [...lvls, subject.level]);
      }
      return next;
    });
  };

  const handleFileSelection = async (
    event: React.ChangeEvent<HTMLInputElement>,
    target: 'application' | 'reply'
  ) => {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;
    setError('');

    const files = Array.from(fileList);
    const currentCount = target === 'application' ? uploadFiles.length : infoReplyFiles.length;
    if (currentCount + files.length > 4) {
      setError('You can attach at most 4 supporting documents per submission.');
      event.target.value = '';
      return;
    }

    try {
      const encoded = await Promise.all(files.map(readFileAsBase64));
      if (target === 'application') {
        setUploadFiles((prev) => [...prev, ...encoded].slice(0, 4));
      } else {
        setInfoReplyFiles((prev) => [...prev, ...encoded].slice(0, 4));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach file.');
    } finally {
      event.target.value = '';
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (selectedSubjects.length === 0) {
      setError('Please select at least 1 teaching subject from the curriculum catalog.');
      return;
    }
    if (uploadFiles.length === 0) {
      setError('Please upload at least 1 supporting document (CV, degree certificate, or teaching license in PDF, PNG, or JPG).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.submitTeacherApplication({
        fullName,
        email,
        password,
        phone,
        location,
        gender,
        schoolOrInstitution,
        educationalLevels:
          educationalLevels.length > 0
            ? educationalLevels
            : Array.from(new Set(selectedSubjects.map((s) => s.level))),
        subjectsTaught: selectedSubjects,
        yearsExperience,
        experienceSummary,
        qualifications,
        documents: uploadFiles.map((f) => ({
          originalName: f.originalName,
          mimeType: f.mimeType,
          base64Data: f.base64Data,
        })),
      });

      await establishSession(res.token, res.user);
      setMyApplication(res.application);
      setNotice(
        `Application ${res.application.referenceCode} submitted. Your teacher account is now Pending Verification by B.H.G Administration.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit teacher application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReplyAdditionalInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmittingReply(true);
    try {
      const res = await api.respondTeacherApplicationInfo({
        applicantResponse: infoReplyText,
        documents: infoReplyFiles.map((f) => ({
          originalName: f.originalName,
          mimeType: f.mimeType,
          base64Data: f.base64Data,
        })),
      });
      setMyApplication(res.application);
      setInfoReplyText('');
      setInfoReplyFiles([]);
      setNotice('Your additional information and documents have been sent to B.H.G Administration.');
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit response.');
    } finally {
      setSubmittingReply(false);
    }
  };

  const handleDownloadDoc = async (appId: string, docId: string, originalName: string) => {
    setError('');
    setDownloadingDocId(docId);
    try {
      await api.downloadTeacherDocumentBlob(appId, docId, originalName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download document.');
    } finally {
      setDownloadingDocId(null);
    }
  };

  // Signed-in Teacher Application Status View
  if (user?.role === 'instructor') {
    const status: TeacherVerificationStatus =
      myApplication?.status || user.teacherStatus || 'Pending Verification';
    const isSuspended = Boolean(user.isSuspended);
    const isVerifiedActive = status === 'Verified' && !isSuspended;

    return (
      <div className="pt-28 pb-20 px-6 min-h-screen bg-brand-offwhite">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-brand-navy/10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold mb-1">
                B.H.G Faculty Verification Portal
              </p>
              <h1 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
                Teacher Application &amp; Account Status
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={loadMyApplication}
                className="min-h-11 px-4 py-2 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy transition-colors"
              >
                {loadingPortal ? 'Refreshing...' : 'Refresh Status'}
              </button>
              <button
                type="button"
                onClick={logout}
                className="min-h-11 inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy"
              >
                <LogOut className="w-3.5 h-3.5" /> Sign Out
              </button>
            </div>
          </div>

          {notice && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
              {notice}
            </div>
          )}
          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
          )}

          {/* Status Banner */}
          <div
            className={`rounded-2xl border p-6 sm:p-8 space-y-4 bg-white ${
              isSuspended || status === 'Rejected'
                ? 'border-red-300'
                : isVerifiedActive
                  ? 'border-emerald-300'
                  : 'border-brand-gold/50'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                {isSuspended ? (
                  <ShieldAlert className="w-7 h-7 text-red-700 shrink-0 mt-0.5" />
                ) : status === 'Verified' ? (
                  <ShieldCheck className="w-7 h-7 text-emerald-700 shrink-0 mt-0.5" />
                ) : status === 'Rejected' ? (
                  <XCircle className="w-7 h-7 text-red-700 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-7 h-7 text-brand-gold shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-brand-navy/60">
                    Current Account Status
                  </p>
                  <h2 className="font-serif text-2xl font-bold text-brand-navy">
                    {isSuspended ? 'Suspended by Administration' : status}
                  </h2>
                  <p className="text-sm text-brand-navy/75 leading-relaxed max-w-2xl">
                    {isSuspended
                      ? user.suspensionReason ||
                        'Your teaching privileges are currently suspended. Contact B.H.G Administration for reinstatement.'
                      : status === 'Verified'
                        ? 'Your faculty credentials have been verified by B.H.G Administration. You now have full access to publish lessons, schedule B.H.G Virtual Classrooms, upload teaching materials, and mark assignments for your assigned subjects.'
                        : status === 'Rejected'
                          ? 'Your teacher application was not approved by B.H.G Administration. Restricted BHG teaching tools remain disabled for this account.'
                          : 'Your application is currently under review by B.H.G Administration. Restricted BHG teaching features (lesson publishing, virtual classroom scheduling, material uploads, and class management) stay locked until your status changes to Verified.'}
                  </p>
                </div>
              </div>

              {myApplication && (
                <div className="text-left sm:text-right">
                  <p className="text-xs text-brand-navy/55">Reference Code</p>
                  <p className="font-mono font-bold text-sm text-brand-gold tabular-nums">
                    {myApplication.referenceCode}
                  </p>
                </div>
              )}
            </div>

            {isVerifiedActive && (
              <div className="pt-4 border-t border-brand-navy/10 flex flex-wrap gap-3">
                <Link
                  to="/teacher"
                  className="min-h-11 inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors"
                >
                  <BookOpen className="w-4 h-4" /> Open Teacher Studio
                </Link>
                <Link
                  to="/teacher/schedule"
                  className="min-h-11 inline-flex items-center gap-2 border border-brand-navy/25 hover:border-brand-navy text-brand-navy px-5 py-2.5 rounded-lg text-sm font-semibold transition-colors"
                >
                  <Video className="w-4 h-4 text-brand-gold" /> Schedule &amp; Reminders
                </Link>
              </div>
            )}
          </div>

          {/* Admin Note / Additional Information Request */}
          {myApplication && (myApplication.infoRequestedNote || myApplication.adminNote) && (
            <div className="bg-white rounded-2xl border border-brand-gold/40 p-6 space-y-4">
              {myApplication.infoRequestedNote && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> Administration Requested Additional Information
                  </p>
                  <p className="text-sm text-brand-navy leading-relaxed bg-brand-offwhite p-4 rounded-xl border border-brand-navy/10">
                    {myApplication.infoRequestedNote}
                  </p>
                </div>
              )}
              {myApplication.adminNote && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-brand-navy/70">Administration Review Note</p>
                  <p className="text-sm text-brand-navy/85">{myApplication.adminNote}</p>
                </div>
              )}

              {status === 'Pending Verification' && !isSuspended && (
                <form onSubmit={handleReplyAdditionalInfo} className="pt-4 border-t border-brand-navy/10 space-y-4">
                  <h3 className="font-serif text-lg font-bold text-brand-navy">
                    Submit Additional Information or Supporting Documents
                  </h3>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">Response to B.H.G Administration</span>
                    <textarea
                      rows={3}
                      value={infoReplyText}
                      onChange={(e) => setInfoReplyText(e.target.value)}
                      placeholder="Provide clarification about your qualifications, school details, or teaching subjects..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 text-sm"
                    />
                  </label>
                  <div className="space-y-2">
                    <label className="inline-flex items-center gap-2 min-h-11 px-4 py-2.5 rounded-lg border border-brand-navy/25 bg-brand-offwhite hover:border-brand-gold text-xs font-semibold text-brand-navy cursor-pointer">
                      <Upload className="w-4 h-4 text-brand-gold" />
                      <span>Attach Additional Document (PDF, PNG, JPG · Max 3 MB)</span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                        onChange={(e) => handleFileSelection(e, 'reply')}
                        className="sr-only"
                      />
                    </label>
                    {infoReplyFiles.length > 0 && (
                      <div className="space-y-1.5">
                        {infoReplyFiles.map((f, idx) => (
                          <div
                            key={`${f.originalName}-${idx}`}
                            className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-brand-offwhite border border-brand-navy/10 text-xs"
                          >
                            <span className="text-brand-navy font-medium truncate">
                              {f.originalName} · {formatFileSize(f.sizeBytes)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setInfoReplyFiles((prev) => prev.filter((_, i) => i !== idx))}
                              className="text-red-700 hover:text-red-900 font-semibold"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={submittingReply}
                    className="min-h-11 inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {submittingReply ? 'Sending Update...' : 'Send Additional Info to Administration'}
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Application Details Summary */}
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-6">
            <div className="border-b border-brand-navy/10 pb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-serif text-xl font-bold text-brand-navy">Submitted Faculty Profile</h3>
              {myApplication && (
                <span className="text-xs text-brand-navy/60 tabular-nums">
                  Submitted {new Date(myApplication.createdAt).toLocaleDateString()} · Documents:{' '}
                  {myApplication.documentsVerified ? 'Verified by Administration' : 'Awaiting Document Review'}
                </span>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-5 text-sm">
              <div>
                <p className="text-xs text-brand-navy/60 font-medium">Applicant Name</p>
                <p className="font-semibold text-brand-navy mt-0.5">{myApplication?.fullName || user.name}</p>
              </div>
              <div>
                <p className="text-xs text-brand-navy/60 font-medium">Contact Email &amp; Phone</p>
                <p className="font-semibold text-brand-navy mt-0.5">
                  {user.email}
                  {myApplication?.phone || user.phone ? ` · ${myApplication?.phone || user.phone}` : ''}
                </p>
              </div>
              <div>
                <p className="text-xs text-brand-navy/60 font-medium">School / Institution</p>
                <p className="font-semibold text-brand-navy mt-0.5">
                  {myApplication?.schoolOrInstitution || user.schoolOrInstitution || 'Pending profile detail'}
                </p>
              </div>
              <div>
                <p className="text-xs text-brand-navy/60 font-medium">Qualifications &amp; Experience</p>
                <p className="font-semibold text-brand-navy mt-0.5">
                  {myApplication?.qualifications || user.qualifications || 'Not specified'}
                  {myApplication ? ` · ${myApplication.yearsExperience} yr(s) experience` : ''}
                </p>
              </div>
            </div>

            {myApplication?.experienceSummary && (
              <div>
                <p className="text-xs text-brand-navy/60 font-medium mb-1">Teaching Experience Summary</p>
                <p className="text-sm text-brand-navy/85 leading-relaxed bg-brand-offwhite p-3.5 rounded-xl border border-brand-navy/10">
                  {myApplication.experienceSummary}
                </p>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs text-brand-navy/60 font-medium">
                {isVerifiedActive ? 'Approved Assigned Teaching Subjects' : 'Requested Teaching Subjects'}
              </p>
              <div className="flex flex-wrap gap-2">
                {(user.assignedSubjects || myApplication?.subjectsTaught || []).map((subj) => (
                  <span
                    key={makeTeacherSubjectKey(subj)}
                    className="px-3 py-1.5 rounded-md bg-brand-offwhite border border-brand-navy/15 text-xs font-medium text-brand-navy"
                  >
                    {subj.level} · {subj.subjectName}
                  </span>
                ))}
              </div>
            </div>

            {myApplication && myApplication.documents.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-brand-navy/10">
                <p className="text-xs text-brand-navy/60 font-medium">
                  Uploaded Supporting Documents ({myApplication.documents.length})
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  {myApplication.documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-brand-offwhite border border-brand-navy/10"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-brand-gold shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-brand-navy truncate">{doc.originalName}</p>
                          <p className="text-[11px] text-brand-navy/60 tabular-nums">
                            {formatFileSize(doc.sizeBytes)} · {doc.verified ? 'Verified' : 'Pending Review'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={downloadingDocId === doc.id}
                        onClick={() => handleDownloadDoc(myApplication.id, doc.id, doc.originalName)}
                        className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingDocId === doc.id ? 'Opening...' : 'Download'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-28 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-5xl mx-auto space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-brand-navy/10">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-brand-gold">
              B.H.G Faculty Recruitment &amp; Vetting
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-brand-navy">
              Become a Teacher on BHG
            </h1>
            <p className="text-sm text-brand-navy/75 leading-relaxed">
              Submit your teaching profile, academic qualifications, subject specialization, and supporting documents.
              B.H.G Administration reviews and verifies every applicant before granting faculty teaching access.
            </p>
          </div>
          <Link
            to="/login?tab=teacher"
            className="min-h-11 inline-flex items-center gap-2 border border-brand-navy/20 bg-white hover:border-brand-navy px-4 py-2.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
          >
            Already applied? Sign In to Check Status
          </Link>
        </div>

        {/* Verification Policy Banner */}
        <div className="bg-white rounded-2xl border border-brand-gold/40 p-6 grid sm:grid-cols-3 gap-5">
          {[
            {
              step: '01 · Pending Verification',
              desc: 'Submitting this form creates your teacher account with Pending Verification status so you can track progress.',
            },
            {
              step: '02 · Document Review',
              desc: 'B.H.G Administration inspects your certificates, school history, and NTC license or may request more details.',
            },
            {
              step: '03 · Verified Faculty Access',
              desc: 'Once approved, your account unlocks B.H.G Virtual Classroom scheduling, lesson publishing, and materials strictly for your assigned subjects.',
            },
          ].map((item) => (
            <div key={item.step} className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-brand-gold">{item.step}</p>
              <p className="text-xs text-brand-navy/75 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>

        {notice && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
            {notice}
          </div>
        )}
        {error && (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
        )}

        <form onSubmit={handleSubmitApplication} className="space-y-6">
          {/* 01. Personal & Contact Details */}
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-5">
            <div className="border-b border-brand-navy/10 pb-3">
              <p className="text-xs font-mono font-bold text-brand-gold">01.</p>
              <h2 className="font-serif text-2xl font-bold text-brand-navy">
                Personal &amp; Contact Information
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Full Name (with Title)</span>
                <input
                  required
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Mr. Kwame Mensah"
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Gender</span>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white focus:border-brand-navy outline-none text-sm"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Email Address</span>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teacher@example.com"
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Phone / WhatsApp Number</span>
                <input
                  required
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 0244 000 000"
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm tabular-nums"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">City &amp; Region (Nationwide)</span>
                <input
                  required
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Kumasi (Ashanti), Tamale (Northern), or Accra"
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">
                  Create Account Password (min 6 chars)
                </span>
                <input
                  required
                  minLength={6}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create password to check status later"
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                />
              </label>
            </div>
          </div>

          {/* 02. School, Qualifications & Experience */}
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-5">
            <div className="border-b border-brand-navy/10 pb-3">
              <p className="text-xs font-mono font-bold text-brand-gold">02.</p>
              <h2 className="font-serif text-2xl font-bold text-brand-navy">
                School / Institution, Qualifications &amp; Experience
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Current or Most Recent School / Institution</span>
                <input
                  required
                  type="text"
                  value={schoolOrInstitution}
                  onChange={(e) => setSchoolOrInstitution(e.target.value)}
                  placeholder="e.g. Presbyterian Boys' Secondary School / University of Ghana"
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Years of Teaching Experience</span>
                <input
                  required
                  type="number"
                  min={0}
                  max={60}
                  value={yearsExperience}
                  onChange={(e) => setYearsExperience(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm tabular-nums"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-brand-navy">
                Academic Qualifications &amp; Certifications
              </span>
              <input
                required
                type="text"
                value={qualifications}
                onChange={(e) => setQualifications(e.target.value)}
                placeholder="e.g. B.Ed. Mathematics (UEW), NTC Registered Teacher License"
                className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-brand-navy">Teaching Experience Summary</span>
              <textarea
                required
                rows={4}
                value={experienceSummary}
                onChange={(e) => setExperienceSummary(e.target.value)}
                placeholder="Describe classes taught (Upper Primary, JHS/BECE, SHS/WASSCE), WAEC marking or exam prep results, and online teaching readiness..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
              />
            </label>
          </div>

          {/* 03. Educational Levels & Subjects Taught */}
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-5">
            <div className="border-b border-brand-navy/10 pb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-mono font-bold text-brand-gold">03.</p>
                <h2 className="font-serif text-2xl font-bold text-brand-navy">
                  Educational Levels &amp; Subjects Taught
                </h2>
              </div>
              <span className="text-xs font-semibold text-brand-gold tabular-nums">
                {selectedSubjects.length} subject(s) selected
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-brand-navy">Educational Levels Covered</p>
              <div className="flex flex-wrap gap-2.5">
                {(['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'] as LevelTrack[]).map((lvl) => {
                  const active = educationalLevels.includes(lvl);
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => toggleEducationalLevel(lvl)}
                      className={`min-h-11 px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        active
                          ? 'bg-brand-navy border-brand-navy text-white'
                          : 'bg-brand-offwhite border-brand-navy/20 text-brand-navy hover:border-brand-gold'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <p className="text-xs font-semibold text-brand-navy">
                Select Subjects You Are Qualified to Teach (Organized by Educational Level &amp; Category)
              </p>
              <div className="rounded-xl border border-brand-navy/15 bg-brand-offwhite p-4 space-y-5">
                {groupedSubjects.length === 0 ? (
                  <p className="text-xs text-brand-navy/60">Loading curriculum catalog...</p>
                ) : (
                  groupedSubjects.map((lvlGroup) => (
                    <div key={lvlGroup.level} className="space-y-3">
                      <p className="text-xs font-bold uppercase tracking-wider text-brand-gold border-b border-brand-navy/10 pb-1.5">
                        {lvlGroup.sectionHeading}
                      </p>
                      <div className="space-y-3">
                        {lvlGroup.categories.map((cat) => (
                          <div key={cat.categoryLabel} className="space-y-2">
                            <p className="text-xs font-semibold text-brand-navy/80">{cat.categoryLabel}</p>
                            <div className="flex flex-wrap gap-2">
                              {cat.subjects.map((subj) => {
                                const sKey = makeTeacherSubjectKey(subj);
                                const checked = selectedSubjects.some(
                                  (item) => makeTeacherSubjectKey(item) === sKey
                                );
                                return (
                                  <button
                                    key={sKey}
                                    type="button"
                                    onClick={() => toggleSubject(subj)}
                                    className={`min-h-10 px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                                      checked
                                        ? 'bg-brand-navy border-brand-navy text-white'
                                        : 'bg-white border-brand-navy/20 text-brand-navy hover:border-brand-gold'
                                    }`}
                                  >
                                    {subj.subjectName}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* 04. Supporting Documents */}
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-5">
            <div className="border-b border-brand-navy/10 pb-3">
              <p className="text-xs font-mono font-bold text-brand-gold">04.</p>
              <h2 className="font-serif text-2xl font-bold text-brand-navy">
                Upload Relevant Supporting Documents
              </h2>
              <p className="text-xs text-brand-navy/65 mt-1">
                Upload your CV, academic degree/diploma certificate, or NTC teaching license (PDF, PNG, or JPG · up to
                4 files, max 3 MB each).
              </p>
            </div>

            <div className="space-y-3">
              <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-brand-navy/25 bg-brand-offwhite hover:border-brand-gold transition-colors cursor-pointer text-center">
                <Upload className="w-6 h-6 text-brand-gold" />
                <span className="text-sm font-semibold text-brand-navy">
                  Click to Select Supporting Documents ({uploadFiles.length} / 4 attached)
                </span>
                <span className="text-xs text-brand-navy/60">Accepted formats: PDF, PNG, JPG (max 3 MB each)</span>
                <input
                  type="file"
                  multiple
                  accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                  onChange={(e) => handleFileSelection(e, 'application')}
                  className="sr-only"
                />
              </label>

              {uploadFiles.length > 0 && (
                <div className="grid sm:grid-cols-2 gap-3">
                  {uploadFiles.map((file, idx) => (
                    <div
                      key={`${file.originalName}-${idx}`}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-brand-offwhite border border-brand-navy/15"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-brand-gold shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-brand-navy truncate">{file.originalName}</p>
                          <p className="text-[11px] text-brand-navy/60 tabular-nums">
                            {formatFileSize(file.sizeBytes)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setUploadFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-brand-navy/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-xs text-brand-navy/70 max-w-xl">
                By submitting this application, your account is created with status{' '}
                <strong className="text-brand-navy">Pending Verification</strong>. Restricted BHG teaching tools remain
                disabled until B.H.G Administration verifies your credentials.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-12 inline-flex items-center justify-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-7 py-3 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 shrink-0"
              >
                <GraduationCap className="w-4 h-4" />
                {submitting ? 'Submitting Application...' : 'Submit Teacher Application'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

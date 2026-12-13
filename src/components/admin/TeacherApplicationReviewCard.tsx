import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  FileText,
  Film,
  GraduationCap,
  MapPin,
  Mail,
  MessageSquare,
  Phone,
  SearchCheck,
  ShieldAlert,
  ShieldCheck,
  User,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  makeTeacherSubjectKey,
  type TeacherSubjectLevelGroup,
} from '../../lib/curriculumCatalog';
import {
  formatBytesCompact,
  resolveTeacherApplicationStatus,
} from '../../lib/teacherApplicationStatus';
import { formatGhanaDateTime } from '../../lib/time';
import { formatFullDateOfBirth } from '../DateOfBirthField';
import type {
  PublicUser,
  TeacherApplication,
  TeacherApplicationStatus,
  TeacherAssignedSubject,
} from '../../types/lms';

export type TeacherReviewAction =
  | 'verify_documents'
  | 'mark_under_review'
  | 'request_info'
  | 'approve'
  | 'reject'
  | 'mark_pending';

interface TeacherApplicationReviewCardProps {
  app: TeacherApplication;
  linkedTeacher?: PublicUser;
  groupedCatalog: TeacherSubjectLevelGroup[];
  defaultExpanded?: boolean;
  onUpdated: (res: { application: TeacherApplication; teacher: PublicUser }, noticeMessage: string) => void | Promise<void>;
  onSuspensionUpdated?: (teacher: PublicUser, noticeMessage: string) => void | Promise<void>;
  onError: (message: string) => void;
}

function getStatusPillStyle(status: TeacherApplicationStatus, isSuspended: boolean): string {
  if (isSuspended || status === 'Rejected') {
    return 'bg-red-50 text-red-800 border-red-200';
  }
  if (status === 'Approved') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (status === 'Additional Information Required') {
    return 'bg-amber-50 text-amber-900 border-amber-300';
  }
  if (status === 'Under Review') {
    return 'bg-sky-50 text-sky-900 border-sky-200';
  }
  return 'bg-brand-offwhite text-brand-navy border-brand-gold/50';
}

export const TeacherApplicationReviewCard: React.FC<TeacherApplicationReviewCardProps> = ({
  app,
  linkedTeacher,
  groupedCatalog,
  defaultExpanded = false,
  onUpdated,
  onSuspensionUpdated,
  onError,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [photoStreamUrl, setPhotoStreamUrl] = useState<string | null>(null);
  const [videoStreamUrl, setVideoStreamUrl] = useState<string | null>(null);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState('');
  const [cvStreamUrl, setCvStreamUrl] = useState<string | null>(null);
  const [showCvPreview, setShowCvPreview] = useState(false);
  const [loadingCvPreview, setLoadingCvPreview] = useState(false);

  const [adminNote, setAdminNote] = useState(app.adminNote || '');
  const [showInfoBox, setShowInfoBox] = useState(false);
  const [infoRequestText, setInfoRequestText] = useState('');
  const [suspensionReason, setSuspensionReason] = useState('');
  const [editingSubjects, setEditingSubjects] = useState(false);
  const [subjectList, setSubjectList] = useState<TeacherAssignedSubject[]>(
    Array.isArray(linkedTeacher?.assignedSubjects) && linkedTeacher.assignedSubjects.length > 0
      ? linkedTeacher.assignedSubjects
      : Array.isArray(app.subjectsTaught)
        ? app.subjectsTaught
        : []
  );

  const [busy, setBusy] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const appStatus = resolveTeacherApplicationStatus(app);
  const isSuspended = Boolean(linkedTeacher?.isSuspended);

  useEffect(() => {
    setAdminNote(app.adminNote || '');
  }, [app.adminNote]);

  useEffect(() => {
    setSubjectList(
      Array.isArray(linkedTeacher?.assignedSubjects) && linkedTeacher.assignedSubjects.length > 0
        ? linkedTeacher.assignedSubjects
        : Array.isArray(app.subjectsTaught)
          ? app.subjectsTaught
          : []
    );
  }, [app.id, app.subjectsTaught, linkedTeacher?.assignedSubjects]);

  // Load applicant photo thumbnail automatically via authenticated scoped token
  useEffect(() => {
    let active = true;
    setPhotoStreamUrl(null);
    if (!app.profilePhoto) return;

    api
      .getTeacherMediaAccess(app.id, app.profilePhoto.id)
      .then((res) => {
        if (active) setPhotoStreamUrl(res.streamUrl);
      })
      .catch(() => {
        // non-fatal thumbnail load error
      });

    return () => {
      active = false;
    };
  }, [app.id, app.profilePhoto?.id]);

  // Load introduction video stream URL when expanded
  useEffect(() => {
    let active = true;
    if (!expanded || !app.introVideo) return;
    if (videoStreamUrl) return;

    setVideoLoading(true);
    setVideoError('');
    api
      .getTeacherMediaAccess(app.id, app.introVideo.id)
      .then((res) => {
        if (active) setVideoStreamUrl(res.streamUrl);
      })
      .catch((err) => {
        if (active) {
          setVideoError(err instanceof Error ? err.message : 'Unable to load introduction video.');
        }
      })
      .finally(() => {
        if (active) setVideoLoading(false);
      });

    return () => {
      active = false;
    };
  }, [expanded, app.id, app.introVideo?.id, videoStreamUrl]);

  const handleToggleCvPreview = async () => {
    if (!app.cvDocument) return;
    if (showCvPreview) {
      setShowCvPreview(false);
      return;
    }
    setLoadingCvPreview(true);
    onError('');
    try {
      if (!cvStreamUrl) {
        const res = await api.getTeacherMediaAccess(app.id, app.cvDocument.id);
        setCvStreamUrl(res.streamUrl);
      }
      setShowCvPreview(true);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to preview CV.');
    } finally {
      setLoadingCvPreview(false);
    }
  };

  const handleDownloadAsset = async (mediaId: string, originalName: string) => {
    setDownloadingId(mediaId);
    onError('');
    try {
      await api.downloadTeacherMediaBlob(app.id, mediaId, originalName);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to download file.');
    } finally {
      setDownloadingId(null);
    }
  };

  const runAction = async (
    action: TeacherReviewAction,
    extra?: { documentsVerified?: boolean }
  ) => {
    setBusy(true);
    onError('');
    try {
      const res = await api.reviewTeacherApplication(app.id, {
        action,
        documentsVerified: extra?.documentsVerified,
        adminNote,
        infoRequestedNote: action === 'request_info' ? infoRequestText : undefined,
        assignedSubjects: action === 'approve' ? subjectList : undefined,
      });

      if (action === 'request_info') {
        setShowInfoBox(false);
        setInfoRequestText('');
      }
      if (action === 'approve') {
        setEditingSubjects(false);
      }

      const noticeMap: Record<TeacherReviewAction, string> = {
        approve: `Approved ${res.application.fullName} as a Verified B.H.G Teacher (${res.teacher.assignedSubjects?.length || 0} assigned subject(s)).`,
        mark_under_review: `Marked ${res.application.fullName}'s application as Under Review.`,
        request_info: `Requested additional information from ${res.application.fullName}.`,
        mark_pending: `Marked ${res.application.fullName}'s application as Pending Review.`,
        reject: `Rejected teacher application for ${res.application.fullName}.`,
        verify_documents: `Updated document verification for ${res.application.fullName} (${res.application.documentsVerified ? 'Verified' : 'Unverified'}).`,
      };
      await onUpdated(res, noticeMap[action]);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update teacher application.');
    } finally {
      setBusy(false);
    }
  };

  const handleSuspensionToggle = async (nextSuspended: boolean) => {
    setBusy(true);
    onError('');
    try {
      const res = await api.toggleTeacherSuspension(app.userId, {
        suspended: nextSuspended,
        reason: nextSuspended
          ? suspensionReason.trim() || 'Suspended by B.H.G Administration.'
          : undefined,
      });
      const msg = nextSuspended
        ? `Suspended verified teacher account for ${res.teacher.name}. Restricted teaching access is immediately revoked.`
        : `Reinstated verified teacher account for ${res.teacher.name}.`;
      if (onSuspensionUpdated) {
        await onSuspensionUpdated(res.teacher, msg);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update suspension status.');
    } finally {
      setBusy(false);
    }
  };

  const safeDocuments = Array.isArray(app.documents) ? app.documents : [];
  const safeLevels = Array.isArray(app.educationalLevels) ? app.educationalLevels : [];
  const safeClasses = Array.isArray(app.classesTaught) ? app.classesTaught : [];
  const safeGroupedCatalog = Array.isArray(groupedCatalog) ? groupedCatalog : [];

  const classesLabel =
    safeClasses.length > 0
      ? safeClasses.join(', ')
      : safeLevels.length > 0
        ? safeLevels.join(', ')
        : 'Not specified';

  return (
    <div className="rounded-xl border border-brand-navy/15 bg-white overflow-hidden shadow-xs">
      {/* Compact Header Row */}
      <div className="p-4 sm:p-5 bg-brand-offwhite/70 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          {photoStreamUrl ? (
            <img
              src={photoStreamUrl}
              alt={app.fullName}
              className="w-14 h-14 rounded-xl object-cover border border-brand-navy/15 bg-white shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-xl bg-white border border-brand-navy/15 flex items-center justify-center shrink-0">
              <User className="w-6 h-6 text-brand-navy/35" />
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono font-bold text-brand-gold tabular-nums">{app.referenceCode}</span>
              <span
                className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusPillStyle(
                  appStatus,
                  isSuspended
                )}`}
              >
                {isSuspended ? 'Suspended' : appStatus}
              </span>
              <span className="text-[11px] text-brand-navy/60 tabular-nums">
                Submitted {formatGhanaDateTime(app.createdAt)}
              </span>
            </div>

            <h3 className="font-serif text-lg sm:text-xl font-bold text-brand-navy truncate">{app.fullName}</h3>

            <p className="text-xs text-brand-navy/75 truncate">
              {app.email} · {app.phone} · {app.location}
            </p>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-brand-navy/65">
              <span>
                <strong className="text-brand-navy">Qualification:</strong>{' '}
                {app.highestQualification || app.qualifications}
              </span>
              <span>·</span>
              <span>
                <strong className="text-brand-navy">Experience:</strong> {app.yearsExperience} yr(s)
              </span>
              <span>·</span>
              <span className={app.cvDocument ? 'text-emerald-700 font-semibold' : 'text-brand-navy/55'}>
                {app.cvDocument ? 'CV Attached' : `${safeDocuments.length} Doc(s)`}
              </span>
              <span>·</span>
              <span className={app.introVideo ? 'text-emerald-700 font-semibold' : 'text-brand-navy/55'}>
                {app.introVideo ? 'Intro Video Attached' : 'No Video (Legacy)'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy transition-colors"
          >
            {expanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" /> Collapse Profile
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" /> Open Full Review
              </>
            )}
          </button>
          {!expanded && appStatus !== 'Approved' && (
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction('approve')}
              className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 rounded-lg text-xs font-semibold disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
            </button>
          )}
        </div>
      </div>

      {/* Expanded Comprehensive Applicant Profile */}
      {expanded && (
        <div className="p-5 sm:p-6 border-t border-brand-navy/10 space-y-6 text-xs">
          {/* Row 1: Prominent Photograph + Full Contact + Academic Profile */}
          <div className="grid lg:grid-cols-12 gap-5">
            {/* Prominent Applicant Photograph */}
            <div className="lg:col-span-3 rounded-xl border border-brand-navy/10 bg-brand-offwhite p-4 flex flex-col items-center text-center space-y-3">
              {photoStreamUrl ? (
                <a
                  href={photoStreamUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Open full-size photograph"
                  className="block w-36 h-36 rounded-xl overflow-hidden border-2 border-brand-gold/50 bg-white shadow-xs"
                >
                  <img
                    src={photoStreamUrl}
                    alt={`${app.fullName} professional photograph`}
                    className="w-full h-full object-cover"
                  />
                </a>
              ) : (
                <div className="w-36 h-36 rounded-xl bg-white border border-brand-navy/15 flex flex-col items-center justify-center text-brand-navy/40 gap-1">
                  <User className="w-10 h-10" />
                  <span className="text-[11px]">No Photograph</span>
                </div>
              )}

              <div className="space-y-1 w-full">
                <p className="font-serif text-base font-bold text-brand-navy">{app.fullName}</p>
                {app.gender && <p className="text-[11px] text-brand-navy/60">{app.gender}</p>}
                <div className="pt-2 border-t border-brand-navy/10 space-y-1 text-left text-[11px] text-brand-navy/80">
                  <p className="flex items-center gap-1.5 truncate">
                    <Mail className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                    <span className="truncate">{app.email}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                    <span className="tabular-nums">{app.phone}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                    <span>{app.location}</span>
                  </p>
                  {app.dateOfBirth && (
                    <p className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                      <span className="tabular-nums">DOB: {formatFullDateOfBirth(app.dateOfBirth)}</span>
                    </p>
                  )}
                </div>
              </div>

              {app.profilePhoto && (
                <button
                  type="button"
                  disabled={downloadingId === app.profilePhoto.id}
                  onClick={() => handleDownloadAsset(app.profilePhoto!.id, app.profilePhoto!.originalName)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-[11px] font-semibold text-brand-navy"
                >
                  <Download className="w-3 h-3" />
                  {downloadingId === app.profilePhoto.id ? 'Downloading...' : 'Download Photo'}
                </button>
              )}
            </div>

            {/* Academic Qualifications & Experience Details */}
            <div className="lg:col-span-9 space-y-4">
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5 bg-brand-offwhite p-4 rounded-xl border border-brand-navy/10">
                <div>
                  <p className="text-[11px] text-brand-navy/60 font-medium">Highest Qualification</p>
                  <p className="font-semibold text-brand-navy mt-0.5">
                    {app.highestQualification || app.qualifications}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-brand-navy/60 font-medium">Institution Attended</p>
                  <p className="font-semibold text-brand-navy mt-0.5">{app.schoolOrInstitution}</p>
                </div>
                <div>
                  <p className="text-[11px] text-brand-navy/60 font-medium">Course of Study</p>
                  <p className="font-semibold text-brand-navy mt-0.5">{app.courseOfStudy || 'Not specified'}</p>
                </div>
                <div>
                  <p className="text-[11px] text-brand-navy/60 font-medium">Years of Experience</p>
                  <p className="font-semibold text-brand-navy mt-0.5 tabular-nums">{app.yearsExperience} year(s)</p>
                </div>
                <div>
                  <p className="text-[11px] text-brand-navy/60 font-medium">Classes &amp; Levels</p>
                  <p className="font-semibold text-brand-navy mt-0.5">{classesLabel}</p>
                </div>
                <div>
                  <p className="text-[11px] text-brand-navy/60 font-medium">Document Verification</p>
                  <p
                    className={`font-semibold mt-0.5 ${
                      app.documentsVerified ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {app.documentsVerified ? 'Verified by Admin' : 'Awaiting Verification'}
                  </p>
                </div>
                {app.professionalCertificates && (
                  <div className="sm:col-span-2 lg:col-span-3 pt-2 border-t border-brand-navy/10">
                    <p className="text-[11px] text-brand-navy/60 font-medium">Professional Certificates</p>
                    <p className="font-semibold text-brand-navy mt-0.5">{app.professionalCertificates}</p>
                  </div>
                )}
              </div>

              {app.experienceSummary && (
                <div className="bg-brand-offwhite p-4 rounded-xl border border-brand-navy/10 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-brand-navy/60">
                    Teaching Experience Summary
                  </p>
                  <p className="text-brand-navy/85 leading-relaxed whitespace-pre-line">{app.experienceSummary}</p>
                </div>
              )}

              {/* Subjects Requested / Assigned + Inline Editor */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-brand-navy flex items-center gap-1.5">
                    <GraduationCap className="w-4 h-4 text-brand-gold" />
                    Teaching Subjects ({subjectList.length})
                  </p>
                  <button
                    type="button"
                    onClick={() => setEditingSubjects((prev) => !prev)}
                    className="px-2.5 py-1 rounded-md border border-brand-navy/20 bg-white hover:border-brand-navy text-[11px] font-semibold text-brand-navy"
                  >
                    {editingSubjects ? 'Close Subject Editor' : 'Assign / Edit Subjects'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {subjectList.map((subj) => (
                    <span
                      key={makeTeacherSubjectKey(subj)}
                      className="px-2.5 py-1 rounded-md bg-brand-offwhite border border-brand-navy/15 text-[11px] font-medium text-brand-navy"
                    >
                      {subj.level} · {subj.subjectName}
                    </span>
                  ))}
                </div>

                {editingSubjects && (
                  <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-gold/40 space-y-2.5">
                    <p className="text-[11px] font-semibold text-brand-navy">
                      Customize Assigned Subjects for {app.fullName} (applied upon Approval):
                    </p>
                    <div className="max-h-48 overflow-y-auto space-y-2.5 pr-1">
                      {safeGroupedCatalog.map((lvl) => (
                        <div key={lvl.level} className="space-y-1">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-brand-gold">
                            {lvl.sectionHeading}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {(Array.isArray(lvl.categories) ? lvl.categories : []).flatMap((cat) =>
                              (Array.isArray(cat.subjects) ? cat.subjects : []).map((subj) => {
                                const key = makeTeacherSubjectKey(subj);
                                const selected = subjectList.some((s) => makeTeacherSubjectKey(s) === key);
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    onClick={() => {
                                      setSubjectList((prev) => {
                                        const exists = prev.some((s) => makeTeacherSubjectKey(s) === key);
                                        return exists
                                          ? prev.filter((s) => makeTeacherSubjectKey(s) !== key)
                                          : [...prev, subj];
                                      });
                                    }}
                                    className={`px-2 py-1 rounded border text-[11px] font-medium transition-colors ${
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
                )}
              </div>
            </div>
          </div>

          {/* Row 2: CV, Supporting Documents & Introduction Video Player */}
          <div className="grid lg:grid-cols-2 gap-5 pt-2 border-t border-brand-navy/10">
            {/* Left: Submitted CV & Certificates */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-brand-navy flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-brand-gold" />
                  Curriculum Vitae (CV) &amp; Supporting Documents
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('verify_documents', { documentsVerified: !app.documentsVerified })}
                  className="text-[11px] font-semibold text-brand-navy hover:text-brand-gold underline disabled:opacity-50"
                >
                  {app.documentsVerified ? 'Mark Docs Unverified' : 'Mark Docs Verified'}
                </button>
              </div>

              {app.cvDocument ? (
                <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-gold/40 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-brand-navy text-white flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-brand-gold">
                          Curriculum Vitae (CV)
                        </p>
                        <p className="font-semibold text-brand-navy truncate">{app.cvDocument.originalName}</p>
                        <p className="text-[11px] text-brand-navy/60 tabular-nums">
                          {formatBytesCompact(app.cvDocument.sizeBytes)} · {app.cvDocument.mimeType}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {app.cvDocument.mimeType === 'application/pdf' && (
                        <button
                          type="button"
                          disabled={loadingCvPreview}
                          onClick={handleToggleCvPreview}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy font-semibold text-brand-navy"
                        >
                          <Eye className="w-3.5 h-3.5 text-brand-gold" />
                          {showCvPreview ? 'Hide' : loadingCvPreview ? '...' : 'Preview'}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={downloadingId === app.cvDocument.id}
                        onClick={() => handleDownloadAsset(app.cvDocument!.id, app.cvDocument!.originalName)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-navy hover:bg-brand-gold text-white font-semibold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingId === app.cvDocument.id ? '...' : 'Download CV'}
                      </button>
                    </div>
                  </div>
                  {showCvPreview && cvStreamUrl && (
                    <iframe
                      src={cvStreamUrl}
                      title={`${app.fullName} CV Preview`}
                      className="w-full h-80 rounded-lg border border-brand-navy/15 bg-white"
                    />
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-brand-navy/60 bg-brand-offwhite p-3 rounded-lg border border-brand-navy/10">
                  Legacy application (CV may be included in the supporting documents below).
                </p>
              )}

              {safeDocuments.length > 0 && (
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-brand-navy/70">
                    Additional Certificates &amp; Files ({safeDocuments.length})
                  </p>
                  {safeDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/10"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-brand-navy truncate">{doc.originalName}</p>
                        <p className="text-[11px] text-brand-navy/60 tabular-nums">
                          {formatBytesCompact(doc.sizeBytes)} · {doc.verified ? 'Verified' : 'Pending Review'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={downloadingId === doc.id}
                        onClick={() => handleDownloadAsset(doc.id, doc.originalName)}
                        className="inline-flex items-center gap-1 text-brand-navy hover:text-brand-gold font-semibold shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingId === doc.id ? 'Opening...' : 'Download'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Right: Integrated Introduction Video Player */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="font-bold text-brand-navy flex items-center gap-1.5">
                  <Film className="w-4 h-4 text-brand-gold" />
                  Teacher Introduction Video Presentation
                </p>
                {app.introVideo && (
                  <button
                    type="button"
                    disabled={downloadingId === app.introVideo.id}
                    onClick={() => handleDownloadAsset(app.introVideo!.id, app.introVideo!.originalName)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-navy hover:text-brand-gold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingId === app.introVideo.id ? 'Downloading...' : 'Download Video'}
                  </button>
                )}
              </div>

              {app.introVideo ? (
                <div className="rounded-xl bg-brand-offwhite border border-brand-navy/15 p-3 space-y-2.5">
                  {videoLoading ? (
                    <div className="h-52 rounded-lg bg-brand-navy/5 flex items-center justify-center text-xs text-brand-navy/65">
                      Preparing secure video stream...
                    </div>
                  ) : videoError ? (
                    <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                      {videoError}
                    </div>
                  ) : videoStreamUrl ? (
                    <video
                      controls
                      preload="metadata"
                      src={videoStreamUrl}
                      className="w-full max-h-72 rounded-lg bg-brand-navy border border-brand-navy/15"
                    />
                  ) : null}
                  <div className="flex items-center justify-between text-[11px] text-brand-navy/65">
                    <span className="truncate">{app.introVideo.originalName}</span>
                    <span className="tabular-nums shrink-0 ml-2">
                      {formatBytesCompact(app.introVideo.sizeBytes)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="p-5 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center text-brand-navy/60">
                  No introduction video attached (submitted prior to video presentation requirement).
                </div>
              )}
            </div>
          </div>

          {/* Requested Info & Applicant Reply History */}
          {(app.infoRequestedNote || app.applicantResponse) && (
            <div className="grid sm:grid-cols-2 gap-3 pt-2 border-t border-brand-navy/10">
              {app.infoRequestedNote && (
                <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 space-y-1">
                  <p className="font-semibold text-amber-900 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> Information Requested by Admin
                  </p>
                  <p className="text-brand-navy/85">{app.infoRequestedNote}</p>
                </div>
              )}
              {app.applicantResponse && (
                <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1">
                  <p className="font-semibold text-emerald-900">Applicant Response</p>
                  <p className="text-brand-navy/85">{app.applicantResponse}</p>
                </div>
              )}
            </div>
          )}

          {/* Administrative Review Note & Action Bar */}
          <div className="pt-4 border-t border-brand-navy/10 space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder="Optional administrator review note..."
                className="px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs"
              />
              {app.status === 'Verified' && (
                <input
                  type="text"
                  value={suspensionReason}
                  onChange={(e) => setSuspensionReason(e.target.value)}
                  placeholder="Suspension reason (if suspending verified teacher)..."
                  className="px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs"
                />
              )}
            </div>

            {showInfoBox && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2.5">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-brand-navy">
                    Specify Additional Information or Document Required
                  </span>
                  <textarea
                    rows={2}
                    value={infoRequestText}
                    onChange={(e) => setInfoRequestText(e.target.value)}
                    placeholder="e.g. Please upload a clearer scan of your NTC teaching license or clarify your WASSCE subjects..."
                    className="w-full px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction('request_info')}
                    className="px-4 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    Send Information Request
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInfoBox(false)}
                    className="px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {appStatus !== 'Approved' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('approve')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve Application
                </button>
              )}

              {appStatus !== 'Under Review' && appStatus !== 'Approved' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('mark_under_review')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-semibold disabled:opacity-50"
                >
                  <SearchCheck className="w-3.5 h-3.5" /> Mark Under Review
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => setShowInfoBox((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/25 bg-white hover:border-brand-gold text-brand-navy text-xs font-semibold disabled:opacity-50"
              >
                <MessageSquare className="w-3.5 h-3.5 text-brand-gold" /> Request Additional Info
              </button>

              {appStatus !== 'Pending Review' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('mark_pending')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 text-xs font-semibold disabled:opacity-50"
                >
                  <Clock className="w-3.5 h-3.5" /> Mark Pending Review
                </button>
              )}

              {appStatus !== 'Rejected' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction('reject')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold disabled:opacity-50"
                >
                  <XCircle className="w-3.5 h-3.5" /> Reject Application
                </button>
              )}

              {linkedTeacher && app.status === 'Verified' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSuspensionToggle(!isSuspended)}
                  className={`inline-flex items-center gap-1.5 ml-auto px-3.5 py-2 rounded-lg text-xs font-semibold disabled:opacity-50 ${
                    isSuspended
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      : 'bg-red-700 hover:bg-red-800 text-white'
                  }`}
                >
                  {isSuspended ? (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" /> Reinstate Verified Teacher
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="w-3.5 h-3.5" /> Suspend Verified Teacher
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

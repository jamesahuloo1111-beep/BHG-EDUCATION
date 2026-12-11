import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Film,
  GraduationCap,
  LogOut,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  User,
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
import {
  HIGHEST_QUALIFICATION_OPTIONS,
  TEACHER_CLASSES_BY_LEVEL,
  formatBytesCompact,
  resolveTeacherApplicationStatus,
} from '../lib/teacherApplicationStatus';
import type {
  Course,
  LevelTrack,
  TeacherApplication,
  TeacherApplicationStatus,
  TeacherAssignedSubject,
  TeacherVerificationStatus,
} from '../types/lms';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_CV_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
const MAX_CERT_BYTES = 5 * 1024 * 1024;

const PHOTO_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
const CV_EXTS = ['.pdf', '.doc', '.docx'];
const VIDEO_EXTS = ['.mp4', '.mov', '.webm'];
const CERT_EXTS = ['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg', '.webp'];

function hasAllowedExt(fileName: string, exts: string[]): boolean {
  const lower = fileName.trim().toLowerCase();
  return exts.some((ext) => lower.endsWith(ext));
}

function getFriendlyFormatLabel(file: File): string {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return 'PDF Document';
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return 'Word Document (DOCX)';
  if (name.endsWith('.doc') || file.type === 'application/msword') return 'Word Document (DOC)';
  if (name.endsWith('.png') || file.type === 'image/png') return 'PNG Image';
  if (name.endsWith('.webp') || file.type === 'image/webp') return 'WEBP Image';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg') || file.type === 'image/jpeg') return 'JPEG Image';
  if (name.endsWith('.mp4') || file.type === 'video/mp4') return 'MP4 Video';
  if (name.endsWith('.mov') || file.type === 'video/quicktime') return 'MOV Video';
  if (name.endsWith('.webm') || file.type === 'video/webm') return 'WEBM Video';
  return file.type || 'Document';
}

interface PendingReplyFile {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  base64Data: string;
}

function readReplyFileAsBase64(file: File): Promise<PendingReplyFile> {
  return new Promise((resolve, reject) => {
    if (!hasAllowedExt(file.name, CERT_EXTS)) {
      reject(new Error(`"${file.name}" must be PDF, DOC, DOCX, PNG, JPG, or WEBP.`));
      return;
    }
    if (file.size > MAX_CERT_BYTES) {
      reject(new Error(`"${file.name}" exceeds the 5 MB limit per file.`));
      return;
    }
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
        mimeType: file.type || '',
        sizeBytes: file.size,
        base64Data: result.slice(commaIdx + 1),
      });
    };
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function getStatusBadgeClasses(status: TeacherApplicationStatus, isSuspended: boolean): string {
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

export const TeacherApplicationPage: React.FC = () => {
  const { user, establishSession, refreshMe, logout } = useAuth();

  const [courses, setCourses] = useState<Course[]>([]);
  const [myApplication, setMyApplication] = useState<TeacherApplication | null>(null);
  const [loadingPortal, setLoadingPortal] = useState(false);

  // Secure preview URLs for the signed-in applicant's own submitted media
  const [myPhotoUrl, setMyPhotoUrl] = useState<string | null>(null);
  const [myVideoUrl, setMyVideoUrl] = useState<string | null>(null);
  const [myCvPreviewUrl, setMyCvPreviewUrl] = useState<string | null>(null);
  const [showMyCvPreview, setShowMyCvPreview] = useState(false);

  // Section 01: Personal Information + Photo
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState('Prefer not to say');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [location, setLocation] = useState('');
  const [password, setPassword] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);

  // Section 02: Academic & Professional Information
  const [highestQualificationChoice, setHighestQualificationChoice] = useState(HIGHEST_QUALIFICATION_OPTIONS[2]);
  const [customQualification, setCustomQualification] = useState('');
  const [schoolOrInstitution, setSchoolOrInstitution] = useState('');
  const [courseOfStudy, setCourseOfStudy] = useState('');
  const [yearsExperience, setYearsExperience] = useState(2);
  const [experienceSummary, setExperienceSummary] = useState('');
  const [professionalCertificates, setProfessionalCertificates] = useState('');
  const [certFiles, setCertFiles] = useState<File[]>([]);

  // Section 03: Subjects & Classes
  const [educationalLevels, setEducationalLevels] = useState<LevelTrack[]>(['JHS / BECE']);
  const [selectedClasses, setSelectedClasses] = useState<string[]>(['JHS 1', 'JHS 2', 'JHS 3 (BECE)']);
  const [selectedSubjects, setSelectedSubjects] = useState<TeacherAssignedSubject[]>([]);

  // Section 04: Compulsory CV Upload
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [cvPreviewUrl, setCvPreviewUrl] = useState<string | null>(null);
  const [showCvInlinePreview, setShowCvInlinePreview] = useState(false);

  // Section 05: Compulsory Introduction Video
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);

  // File input refs for clean "Replace" triggers
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const cvInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  // Additional Information Response State (for signed-in applicants)
  const [infoReplyText, setInfoReplyText] = useState('');
  const [infoReplyFiles, setInfoReplyFiles] = useState<PendingReplyFile[]>([]);
  const [submittingReply, setSubmittingReply] = useState(false);

  // Submission & Upload Progress State
  const [submitting, setSubmitting] = useState(false);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadPercent, setUploadPercent] = useState(0);
  const [downloadingMediaId, setDownloadingMediaId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getCourses()
      .then((res) => setCourses(Array.isArray(res?.courses) ? res.courses : []))
      .catch(() => setCourses([]));
  }, []);

  // Revoke object URLs cleanly on change/unmount
  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    return () => {
      if (cvPreviewUrl) URL.revokeObjectURL(cvPreviewUrl);
    };
  }, [cvPreviewUrl]);

  useEffect(() => {
    return () => {
      if (videoPreviewUrl) URL.revokeObjectURL(videoPreviewUrl);
    };
  }, [videoPreviewUrl]);

  const loadMyApplication = async () => {
    setLoadingPortal(true);
    try {
      const [, appRes] = await Promise.all([refreshMe(), api.getMyTeacherApplication()]);
      setMyApplication(appRes?.application || null);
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

  // Fetch scoped media stream URLs for the signed-in applicant's own submitted files
  useEffect(() => {
    let active = true;
    setMyPhotoUrl(null);
    setMyVideoUrl(null);
    setMyCvPreviewUrl(null);
    setShowMyCvPreview(false);

    if (!myApplication || user?.role !== 'instructor') return;

    if (myApplication.profilePhoto) {
      api
        .getTeacherMediaAccess(myApplication.id, myApplication.profilePhoto.id)
        .then((res) => {
          if (active) setMyPhotoUrl(res.streamUrl);
        })
        .catch(() => {});
    }
    if (myApplication.introVideo) {
      api
        .getTeacherMediaAccess(myApplication.id, myApplication.introVideo.id)
        .then((res) => {
          if (active) setMyVideoUrl(res.streamUrl);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [myApplication?.id, myApplication?.profilePhoto?.id, myApplication?.introVideo?.id, user?.role]);

  const allCatalogSubjects = useMemo(() => getAllCatalogSubjects(courses), [courses]);
  const groupedSubjects = useMemo(
    () => groupTeacherSubjectsByLevelAndCategory(allCatalogSubjects),
    [allCatalogSubjects]
  );

  const resolvedHighestQualification =
    highestQualificationChoice === 'Other Recognized Qualification'
      ? customQualification.trim()
      : highestQualificationChoice;

  // Live 5-section progress checklist
  const progressSections = useMemo(() => {
    const personalDone =
      fullName.trim().length >= 2 &&
      email.trim().includes('@') &&
      phone.trim().length >= 7 &&
      location.trim().length >= 2 &&
      password.length >= 6 &&
      Boolean(photoFile);
    const academicDone =
      resolvedHighestQualification.length >= 2 &&
      schoolOrInstitution.trim().length >= 2 &&
      courseOfStudy.trim().length >= 2 &&
      experienceSummary.trim().length >= 10;
    const subjectsDone =
      educationalLevels.length > 0 && selectedClasses.length > 0 && selectedSubjects.length > 0;
    const cvDone = Boolean(cvFile);
    const videoDone = Boolean(videoFile);

    return [
      { id: 'section-personal', num: '01', label: 'Personal & Photo', done: personalDone },
      { id: 'section-academic', num: '02', label: 'Academic Profile', done: academicDone },
      { id: 'section-subjects', num: '03', label: 'Subjects & Classes', done: subjectsDone },
      { id: 'section-cv', num: '04', label: 'CV Upload', done: cvDone },
      { id: 'section-video', num: '05', label: 'Intro Video', done: videoDone },
    ];
  }, [
    fullName,
    email,
    phone,
    location,
    password,
    photoFile,
    resolvedHighestQualification,
    schoolOrInstitution,
    courseOfStudy,
    experienceSummary,
    educationalLevels,
    selectedClasses,
    selectedSubjects,
    cvFile,
    videoFile,
  ]);

  const completedSectionCount = progressSections.filter((s) => s.done).length;
  const completionPct = Math.round((completedSectionCount / progressSections.length) * 100);

  const toggleEducationalLevel = (level: LevelTrack) => {
    setEducationalLevels((prev) =>
      prev.includes(level) ? prev.filter((item) => item !== level) : [...prev, level]
    );
  };

  const toggleClassItem = (className: string, level: LevelTrack) => {
    setSelectedClasses((prev) => {
      const exists = prev.includes(className);
      if (!exists && !educationalLevels.includes(level)) {
        setEducationalLevels((lvls) => [...lvls, level]);
      }
      return exists ? prev.filter((c) => c !== className) : [...prev, className];
    });
  };

  const toggleSubject = (subject: TeacherAssignedSubject) => {
    const targetKey = makeTeacherSubjectKey(subject);
    setSelectedSubjects((prev) => {
      const exists = prev.some((item) => makeTeacherSubjectKey(item) === targetKey);
      const next = exists
        ? prev.filter((item) => makeTeacherSubjectKey(item) !== targetKey)
        : [...prev, subject];
      if (!exists && !educationalLevels.includes(subject.level)) {
        setEducationalLevels((lvls) => [...lvls, subject.level]);
      }
      return next;
    });
  };

  const handlePhotoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (!hasAllowedExt(file.name, PHOTO_EXTS)) {
      setError(`"${file.name}" must be a JPG, JPEG, PNG, or WEBP image.`);
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError(`"${file.name}" exceeds the 5 MB photograph size limit.`);
      return;
    }
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
  };

  const handleCvChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (!hasAllowedExt(file.name, CV_EXTS)) {
      setError(`"${file.name}" must be a PDF, DOC, or DOCX file.`);
      return;
    }
    if (file.size > MAX_CV_BYTES) {
      setError(`"${file.name}" exceeds the 5 MB CV size limit.`);
      return;
    }
    setCvFile(file);
    setShowCvInlinePreview(false);
    if (file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf') {
      setCvPreviewUrl(URL.createObjectURL(file));
    } else {
      setCvPreviewUrl(null);
    }
  };

  const handleVideoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (!hasAllowedExt(file.name, VIDEO_EXTS)) {
      setError(`"${file.name}" must be an MP4, MOV, or WEBM video file.`);
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setError(`"${file.name}" exceeds the 25 MB maximum video size. Please trim or compress to 1–2 minutes.`);
      return;
    }
    setVideoFile(file);
    setVideoPreviewUrl(URL.createObjectURL(file));
  };

  const handleCertSelection = (event: React.ChangeEvent<HTMLInputElement>) => {
    const list = event.target.files;
    event.target.value = '';
    if (!list || list.length === 0) return;
    setError('');

    const incoming: File[] = Array.from(list);
    if (certFiles.length + incoming.length > 4) {
      setError('You can attach up to 4 additional supporting certificate files.');
      return;
    }
    for (const file of incoming) {
      if (!hasAllowedExt(file.name, CERT_EXTS)) {
        setError(`"${file.name}" must be PDF, DOC, DOCX, PNG, JPG, or WEBP.`);
        return;
      }
      if (file.size > MAX_CERT_BYTES) {
        setError(`"${file.name}" exceeds the 5 MB limit per file.`);
        return;
      }
    }
    setCertFiles((prev) => [...prev, ...incoming].slice(0, 4));
  };

  const handleReplyFileSelection = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const list = event.target.files;
    event.target.value = '';
    if (!list || list.length === 0) return;
    setError('');
    const files = Array.from(list);
    if (infoReplyFiles.length + files.length > 4) {
      setError('You can attach at most 4 supporting documents per response.');
      return;
    }
    try {
      const encoded = await Promise.all(files.map(readReplyFileAsBase64));
      setInfoReplyFiles((prev) => [...prev, ...encoded].slice(0, 4));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach file.');
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (!photoFile) {
      setError('Please upload a clear, recent professional photograph (JPG, JPEG, PNG, or WEBP).');
      return;
    }
    if (!resolvedHighestQualification || resolvedHighestQualification.length < 2) {
      setError('Please select or specify your highest educational qualification.');
      return;
    }
    if (courseOfStudy.trim().length < 2) {
      setError('Please enter your course of study.');
      return;
    }
    if (selectedClasses.length === 0) {
      setError('Please select at least 1 class or level you can teach.');
      return;
    }
    if (selectedSubjects.length === 0) {
      setError('Please select at least 1 teaching subject from the curriculum catalog.');
      return;
    }
    if (!cvFile) {
      setError('Please upload your Curriculum Vitae (CV) in PDF, DOC, or DOCX format.');
      return;
    }
    if (!videoFile) {
      setError('Please upload your 1–2 minute teacher introduction video (MP4, MOV, or WEBM).');
      return;
    }

    setSubmitting(true);
    setUploadStage('Initializing secure upload session...');
    setUploadPercent(5);

    try {
      const session = await api.initTeacherUploadSession(email.trim());

      setUploadStage('Uploading professional photograph...');
      setUploadPercent(12);
      const photoRes = await api.uploadTeacherFileChunked({
        uploadToken: session.uploadToken,
        slot: 'photo',
        file: photoFile,
        onProgress: (p) => setUploadPercent(12 + Math.round(p * 0.13)),
      });

      setUploadStage('Uploading Curriculum Vitae (CV)...');
      setUploadPercent(26);
      const cvRes = await api.uploadTeacherFileChunked({
        uploadToken: session.uploadToken,
        slot: 'cv',
        file: cvFile,
        onProgress: (p) => setUploadPercent(26 + Math.round(p * 0.14)),
      });

      setUploadStage('Uploading teacher introduction video (0%)...');
      setUploadPercent(42);
      const videoRes = await api.uploadTeacherFileChunked({
        uploadToken: session.uploadToken,
        slot: 'video',
        file: videoFile,
        onProgress: (p) => {
          setUploadStage(`Uploading teacher introduction video (${p}%)...`);
          setUploadPercent(42 + Math.round(p * 0.43));
        },
      });

      const certificateReceipts: string[] = [];
      for (let idx = 0; idx < certFiles.length; idx++) {
        const cert = certFiles[idx];
        setUploadStage(`Uploading supporting certificate ${idx + 1} of ${certFiles.length}...`);
        const certRes = await api.uploadTeacherFileChunked({
          uploadToken: session.uploadToken,
          slot: 'certificate',
          file: cert,
        });
        certificateReceipts.push(certRes.receiptToken);
      }

      setUploadStage('Submitting application to B.H.G Administration...');
      setUploadPercent(94);

      const combinedQualifications = [
        resolvedHighestQualification,
        courseOfStudy.trim() ? `in ${courseOfStudy.trim()}` : '',
        professionalCertificates.trim(),
      ]
        .filter(Boolean)
        .join(' · ');

      const res = await api.submitTeacherApplication({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
        phone: phone.trim(),
        location: location.trim(),
        gender: gender === 'Prefer not to say' ? undefined : gender,
        highestQualification: resolvedHighestQualification,
        schoolOrInstitution: schoolOrInstitution.trim(),
        courseOfStudy: courseOfStudy.trim(),
        professionalCertificates: professionalCertificates.trim() || undefined,
        qualifications: combinedQualifications,
        educationalLevels:
          educationalLevels.length > 0
            ? educationalLevels
            : Array.from(new Set(selectedSubjects.map((s) => s.level))),
        classesTaught: selectedClasses,
        subjectsTaught: selectedSubjects,
        yearsExperience,
        experienceSummary: experienceSummary.trim(),
        uploadToken: session.uploadToken,
        photoReceipt: photoRes.receiptToken,
        cvReceipt: cvRes.receiptToken,
        videoReceipt: videoRes.receiptToken,
        certificateReceipts,
      });

      setUploadPercent(100);
      await establishSession(res.token, res.user);
      setMyApplication(res.application);
      setNotice(
        `Application ${res.application.referenceCode} submitted successfully. Your application status is Pending Review by B.H.G Administration.`
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit teacher application.');
    } finally {
      setSubmitting(false);
      setUploadStage('');
      setUploadPercent(0);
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

  const handleDownloadMedia = async (appId: string, mediaId: string, originalName: string) => {
    setError('');
    setDownloadingMediaId(mediaId);
    try {
      await api.downloadTeacherMediaBlob(appId, mediaId, originalName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download file.');
    } finally {
      setDownloadingMediaId(null);
    }
  };

  const handleToggleMyCvPreview = async () => {
    if (!myApplication?.cvDocument) return;
    if (showMyCvPreview) {
      setShowMyCvPreview(false);
      return;
    }
    try {
      if (!myCvPreviewUrl) {
        const access = await api.getTeacherMediaAccess(myApplication.id, myApplication.cvDocument.id);
        setMyCvPreviewUrl(access.streamUrl);
      }
      setShowMyCvPreview(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open CV preview.');
    }
  };

  // =========================================================================
  // SIGNED-IN TEACHER APPLICATION & VERIFICATION STATUS PORTAL
  // =========================================================================
  if (user?.role === 'instructor') {
    const verificationStatus: TeacherVerificationStatus =
      myApplication?.status || user.teacherStatus || 'Pending Verification';
    const appStatus: TeacherApplicationStatus = resolveTeacherApplicationStatus(myApplication);
    const isSuspended = Boolean(user.isSuspended);
    const isVerifiedActive = verificationStatus === 'Verified' && !isSuspended;
    const canRespondToInfo =
      !isSuspended &&
      (appStatus === 'Additional Information Required' ||
        (verificationStatus === 'Pending Verification' && Boolean(myApplication?.infoRequestedNote)));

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
              isSuspended || appStatus === 'Rejected'
                ? 'border-red-300'
                : isVerifiedActive
                  ? 'border-emerald-300'
                  : appStatus === 'Additional Information Required'
                    ? 'border-amber-400'
                    : 'border-brand-gold/50'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                {isSuspended ? (
                  <ShieldAlert className="w-7 h-7 text-red-700 shrink-0 mt-0.5" />
                ) : isVerifiedActive ? (
                  <ShieldCheck className="w-7 h-7 text-emerald-700 shrink-0 mt-0.5" />
                ) : appStatus === 'Rejected' ? (
                  <XCircle className="w-7 h-7 text-red-700 shrink-0 mt-0.5" />
                ) : appStatus === 'Additional Information Required' ? (
                  <AlertTriangle className="w-7 h-7 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-7 h-7 text-brand-gold shrink-0 mt-0.5" />
                )}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-brand-navy/60">
                      Application Status
                    </p>
                    <span
                      className={`px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${getStatusBadgeClasses(
                        appStatus,
                        isSuspended
                      )}`}
                    >
                      {isSuspended ? 'Suspended' : appStatus}
                    </span>
                  </div>
                  <h2 className="font-serif text-2xl font-bold text-brand-navy">
                    {isSuspended ? 'Suspended by Administration' : appStatus}
                  </h2>
                  <p className="text-sm text-brand-navy/75 leading-relaxed max-w-2xl">
                    {isSuspended
                      ? user.suspensionReason ||
                        'Your teaching privileges are currently suspended. Contact B.H.G Administration for reinstatement.'
                      : isVerifiedActive
                        ? 'Your faculty credentials have been approved by B.H.G Administration. You now have full verified teacher access to publish lessons, schedule B.H.G Virtual Classrooms, upload teaching materials, and mark assignments for your assigned subjects.'
                        : appStatus === 'Rejected'
                          ? 'Your teacher application was not approved by B.H.G Administration. Restricted BHG teaching tools remain disabled for this account.'
                          : appStatus === 'Additional Information Required'
                            ? 'B.H.G Administration has requested additional information or documents before completing your review. Please review the note below and submit your response.'
                            : appStatus === 'Under Review'
                              ? 'Your application, CV, photograph, and introduction video are actively under review by B.H.G Administration. Restricted teaching features stay locked until approval.'
                              : 'Your application has been received and is Pending Review by B.H.G Administration. Restricted BHG teaching features (lesson publishing, virtual classroom scheduling, material uploads, and class management) stay locked until your application is Approved.'}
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

              {canRespondToInfo && (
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
                      <span>Attach Additional Document (PDF, DOC, DOCX, PNG, JPG · Max 5 MB)</span>
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp"
                        onChange={handleReplyFileSelection}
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
                              {f.originalName} · {formatBytesCompact(f.sizeBytes)}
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

          {/* Submitted Faculty Profile */}
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-6">
            <div className="border-b border-brand-navy/10 pb-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {myPhotoUrl ? (
                  <img
                    src={myPhotoUrl}
                    alt={myApplication?.fullName || user.name}
                    className="w-16 h-16 rounded-xl object-cover border border-brand-navy/15 bg-brand-offwhite shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-brand-offwhite border border-brand-navy/15 flex items-center justify-center shrink-0">
                    <User className="w-7 h-7 text-brand-navy/40" />
                  </div>
                )}
                <div>
                  <h3 className="font-serif text-xl font-bold text-brand-navy">
                    {myApplication?.fullName || user.name}
                  </h3>
                  <p className="text-xs text-brand-navy/65">
                    {user.email}
                    {myApplication?.phone || user.phone ? ` · ${myApplication?.phone || user.phone}` : ''}
                    {myApplication?.location ? ` · ${myApplication.location}` : ''}
                  </p>
                </div>
              </div>
              {myApplication && (
                <span className="text-xs text-brand-navy/60 tabular-nums">
                  Submitted {new Date(myApplication.createdAt).toLocaleDateString()} · Documents:{' '}
                  {myApplication.documentsVerified ? 'Verified by Administration' : 'Awaiting Review'}
                </span>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-5 text-sm">
              <div>
                <p className="text-xs text-brand-navy/60 font-medium">Highest Educational Qualification</p>
                <p className="font-semibold text-brand-navy mt-0.5">
                  {myApplication?.highestQualification || myApplication?.qualifications || user.qualifications || 'Not specified'}
                </p>
              </div>
              <div>
                <p className="text-xs text-brand-navy/60 font-medium">Institution Attended</p>
                <p className="font-semibold text-brand-navy mt-0.5">
                  {myApplication?.schoolOrInstitution || user.schoolOrInstitution || 'Not specified'}
                </p>
              </div>
              <div>
                <p className="text-xs text-brand-navy/60 font-medium">Course of Study</p>
                <p className="font-semibold text-brand-navy mt-0.5">
                  {myApplication?.courseOfStudy || 'Not specified'}
                </p>
              </div>
              <div>
                <p className="text-xs text-brand-navy/60 font-medium">Teaching Experience</p>
                <p className="font-semibold text-brand-navy mt-0.5 tabular-nums">
                  {myApplication ? `${myApplication.yearsExperience} year(s)` : 'Not specified'}
                  {myApplication?.classesTaught && myApplication.classesTaught.length > 0
                    ? ` · ${myApplication.classesTaught.join(', ')}`
                    : ''}
                </p>
              </div>
              {myApplication?.professionalCertificates && (
                <div className="sm:col-span-2">
                  <p className="text-xs text-brand-navy/60 font-medium">Professional Certificates</p>
                  <p className="font-semibold text-brand-navy mt-0.5">{myApplication.professionalCertificates}</p>
                </div>
              )}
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

            {/* Submitted CV & Video */}
            {myApplication && (myApplication.cvDocument || myApplication.introVideo) && (
              <div className="grid md:grid-cols-2 gap-4 pt-3 border-t border-brand-navy/10">
                {myApplication.cvDocument && (
                  <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-5 h-5 text-brand-gold shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold uppercase tracking-wider text-brand-navy/60">
                            Submitted CV
                          </p>
                          <p className="text-xs font-semibold text-brand-navy truncate">
                            {myApplication.cvDocument.originalName}
                          </p>
                          <p className="text-[11px] text-brand-navy/60 tabular-nums">
                            {formatBytesCompact(myApplication.cvDocument.sizeBytes)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {myApplication.cvDocument.mimeType === 'application/pdf' && (
                          <button
                            type="button"
                            onClick={handleToggleMyCvPreview}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                          >
                            <Eye className="w-3.5 h-3.5" /> {showMyCvPreview ? 'Hide' : 'Preview'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={downloadingMediaId === myApplication.cvDocument.id}
                          onClick={() =>
                            handleDownloadMedia(
                              myApplication.id,
                              myApplication.cvDocument!.id,
                              myApplication.cvDocument!.originalName
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                        >
                          <Download className="w-3.5 h-3.5" /> Download
                        </button>
                      </div>
                    </div>
                    {showMyCvPreview && myCvPreviewUrl && (
                      <iframe
                        src={myCvPreviewUrl}
                        title="Submitted CV Preview"
                        className="w-full h-64 rounded-lg border border-brand-navy/15 bg-white"
                      />
                    )}
                  </div>
                )}

                {myApplication.introVideo && (
                  <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Film className="w-5 h-5 text-brand-gold shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold uppercase tracking-wider text-brand-navy/60">
                            Introduction Video
                          </p>
                          <p className="text-xs font-semibold text-brand-navy truncate">
                            {myApplication.introVideo.originalName}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] text-brand-navy/60 tabular-nums shrink-0">
                        {formatBytesCompact(myApplication.introVideo.sizeBytes)}
                      </span>
                    </div>
                    {myVideoUrl && (
                      <video
                        controls
                        preload="metadata"
                        src={myVideoUrl}
                        className="w-full max-h-56 rounded-lg bg-brand-navy border border-brand-navy/15"
                      />
                    )}
                  </div>
                )}
              </div>
            )}

            {myApplication && myApplication.documents.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-brand-navy/10">
                <p className="text-xs text-brand-navy/60 font-medium">
                  Additional Supporting Documents ({myApplication.documents.length})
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
                            {formatBytesCompact(doc.sizeBytes)} · {doc.verified ? 'Verified' : 'Pending Review'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={downloadingMediaId === doc.id}
                        onClick={() => handleDownloadMedia(myApplication.id, doc.id, doc.originalName)}
                        className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {downloadingMediaId === doc.id ? 'Opening...' : 'Download'}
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

  // =========================================================================
  // PUBLIC TEACHER APPLICATION FORM
  // =========================================================================
  return (
    <div className="pt-28 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-brand-navy/10">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-brand-gold">
              B.H.G Faculty Recruitment &amp; Vetting
            </p>
            <h1 className="font-serif text-3xl sm:text-4xl font-bold text-brand-navy">
              Become a Teacher on BHG
            </h1>
            <p className="text-sm text-brand-navy/75 leading-relaxed">
              Complete all five application sections below — including your professional photograph, academic profile,
              Curriculum Vitae (CV), and a 1–2 minute introduction video. B.H.G Administration reviews every candidate
              before granting verified teacher access.
            </p>
          </div>
          <Link
            to="/login?tab=teacher"
            className="min-h-11 inline-flex items-center gap-2 border border-brand-navy/20 bg-white hover:border-brand-navy px-4 py-2.5 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
          >
            Already applied? Sign In to Check Status
          </Link>
        </div>

        {/* Sticky Application Progress Indicator */}
        <div className="sticky top-20 z-20 bg-white/95 backdrop-blur rounded-2xl border border-brand-navy/15 shadow-sm p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-brand-navy">
              Application Completion Progress{' '}
              <span className="text-brand-gold font-bold tabular-nums">
                ({completedSectionCount} of {progressSections.length} sections ready · {completionPct}%)
              </span>
            </p>
            <span className="text-[11px] text-brand-navy/60">All 5 sections are required before submission</span>
          </div>
          <div className="w-full h-2 bg-brand-offwhite rounded-full overflow-hidden border border-brand-navy/10">
            <div
              className="h-full bg-brand-navy transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {progressSections.map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                  sec.done
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-brand-offwhite border-brand-navy/10 text-brand-navy/75 hover:border-brand-gold'
                }`}
              >
                {sec.done ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <span className="font-mono text-[11px] text-brand-gold">{sec.num}</span>
                )}
                <span className="truncate">{sec.label}</span>
              </a>
            ))}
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

        <form onSubmit={handleSubmitApplication} className="space-y-6">
          {/* ============================================================== */}
          {/* 01. PERSONAL INFORMATION & PROFESSIONAL PHOTOGRAPH              */}
          {/* ============================================================== */}
          <section
            id="section-personal"
            className="scroll-mt-44 bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-6"
          >
            <div className="border-b border-brand-navy/10 pb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-mono font-bold text-brand-gold">SECTION 01</p>
                <h2 className="font-serif text-2xl font-bold text-brand-navy">
                  Personal Information &amp; Professional Photograph
                </h2>
              </div>
              <span className="text-xs text-brand-navy/60">Required</span>
            </div>

            <div className="grid lg:grid-cols-3 gap-6">
              {/* Personal Info Fields */}
              <div className="lg:col-span-2 grid sm:grid-cols-2 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-brand-navy">Full Name *</span>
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
                  <span className="text-xs font-semibold text-brand-navy">Email Address *</span>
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
                  <span className="text-xs font-semibold text-brand-navy">Phone / WhatsApp Number *</span>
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
                  <span className="text-xs font-semibold text-brand-navy">Residential Location *</span>
                  <input
                    required
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. East Legon, Accra or Kumasi, Ashanti"
                    className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-brand-navy">Gender (Optional)</span>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white focus:border-brand-navy outline-none text-sm"
                  >
                    <option value="Prefer not to say">Prefer not to say</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-brand-navy">
                    Create Account Password (min 6 chars) *
                  </span>
                  <input
                    required
                    minLength={6}
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Used to check application status & sign in"
                    className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>
              </div>

              {/* Compulsory Professional Photograph Upload */}
              <div className="rounded-xl border border-brand-navy/15 bg-brand-offwhite p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-brand-navy flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-brand-gold" />
                    Professional Photograph *
                  </p>
                  <p className="text-[11px] text-brand-navy/65 leading-relaxed">
                    Upload a clear, recent professional headshot. Displayed in B.H.G Administration review.
                  </p>
                </div>

                {photoPreviewUrl && photoFile ? (
                  <div className="space-y-3">
                    <div className="relative w-36 h-36 mx-auto rounded-xl overflow-hidden border-2 border-brand-gold/60 bg-white">
                      <img
                        src={photoPreviewUrl}
                        alt="Applicant photograph preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="text-center">
                      <p className="text-xs font-semibold text-brand-navy truncate">{photoFile.name}</p>
                      <p className="text-[11px] text-brand-navy/60 tabular-nums">
                        {formatBytesCompact(photoFile.size)} · {getFriendlyFormatLabel(photoFile)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="w-full min-h-10 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-brand-navy/25 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Change Photograph
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-2 py-8 px-4 rounded-xl border-2 border-dashed border-brand-navy/25 bg-white hover:border-brand-gold transition-colors text-center"
                  >
                    <Camera className="w-7 h-7 text-brand-gold" />
                    <span className="text-xs font-semibold text-brand-navy">Upload Profile Photograph</span>
                    <span className="text-[11px] text-brand-navy/60">JPG, JPEG, PNG, or WEBP · Max 5 MB</span>
                  </button>
                )}

                <input
                  ref={photoInputRef}
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={handlePhotoChange}
                  className="sr-only"
                />
              </div>
            </div>
          </section>

          {/* ============================================================== */}
          {/* 02. ACADEMIC AND PROFESSIONAL INFORMATION                       */}
          {/* ============================================================== */}
          <section
            id="section-academic"
            className="scroll-mt-44 bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-5"
          >
            <div className="border-b border-brand-navy/10 pb-3">
              <p className="text-xs font-mono font-bold text-brand-gold">SECTION 02</p>
              <h2 className="font-serif text-2xl font-bold text-brand-navy">
                Academic &amp; Professional Information
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Highest Educational Qualification *</span>
                <select
                  required
                  value={highestQualificationChoice}
                  onChange={(e) => setHighestQualificationChoice(e.target.value)}
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white focus:border-brand-navy outline-none text-sm"
                >
                  {HIGHEST_QUALIFICATION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              {highestQualificationChoice === 'Other Recognized Qualification' ? (
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-brand-navy">Specify Qualification *</span>
                  <input
                    required
                    type="text"
                    value={customQualification}
                    onChange={(e) => setCustomQualification(e.target.value)}
                    placeholder="Enter your highest educational qualification"
                    className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>
              ) : (
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-brand-navy">Course of Study *</span>
                  <input
                    required
                    type="text"
                    value={courseOfStudy}
                    onChange={(e) => setCourseOfStudy(e.target.value)}
                    placeholder="e.g. Mathematics Education, Biochemistry, Accounting"
                    className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>
              )}

              {highestQualificationChoice === 'Other Recognized Qualification' && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold text-brand-navy">Course of Study *</span>
                  <input
                    required
                    type="text"
                    value={courseOfStudy}
                    onChange={(e) => setCourseOfStudy(e.target.value)}
                    placeholder="e.g. Mathematics Education, Biochemistry, Accounting"
                    className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                  />
                </label>
              )}

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Institution Attended *</span>
                <input
                  required
                  type="text"
                  value={schoolOrInstitution}
                  onChange={(e) => setSchoolOrInstitution(e.target.value)}
                  placeholder="e.g. University of Education, Winneba (UEW) / KNUST / UCC"
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Years of Teaching Experience *</span>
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
                Relevant Professional Certificates (e.g. NTC License, WAEC Examiner, PGDE)
              </span>
              <input
                type="text"
                value={professionalCertificates}
                onChange={(e) => setProfessionalCertificates(e.target.value)}
                placeholder="e.g. NTC Registered Teacher License, WAEC Assistant Examiner Certificate"
                className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-brand-navy">Teaching Experience *</span>
              <textarea
                required
                rows={4}
                value={experienceSummary}
                onChange={(e) => setExperienceSummary(e.target.value)}
                placeholder="Describe schools taught at, BECE / WASSCE candidate preparation results, online teaching experience, and your teaching methodology..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
              />
            </label>

            {/* Optional Additional Supporting Certificates */}
            <div className="pt-2 border-t border-brand-navy/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-brand-navy">
                    Attach Supporting Academic / Professional Certificates (Optional · up to 4 files)
                  </p>
                  <p className="text-[11px] text-brand-navy/60">
                    Degree certificates, NTC teacher license, or transcripts (PDF, DOC, DOCX, PNG, JPG, WEBP · Max 5 MB each).
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/25 bg-brand-offwhite hover:border-brand-gold text-xs font-semibold text-brand-navy cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-brand-gold" />
                  <span>Add Certificate ({certFiles.length}/4)</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp"
                    onChange={handleCertSelection}
                    className="sr-only"
                  />
                </label>
              </div>
              {certFiles.length > 0 && (
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {certFiles.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      className="flex items-center justify-between gap-2.5 p-2.5 rounded-lg bg-brand-offwhite border border-brand-navy/15"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-brand-gold shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-brand-navy truncate">{file.name}</p>
                          <p className="text-[11px] text-brand-navy/60 tabular-nums">
                            {formatBytesCompact(file.size)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCertFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* ============================================================== */}
          {/* 03. CLASSES, LEVELS & SUBJECTS YOU CAN TEACH                    */}
          {/* ============================================================== */}
          <section
            id="section-subjects"
            className="scroll-mt-44 bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-5"
          >
            <div className="border-b border-brand-navy/10 pb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-mono font-bold text-brand-gold">SECTION 03</p>
                <h2 className="font-serif text-2xl font-bold text-brand-navy">
                  Classes, Levels &amp; Subjects You Can Teach
                </h2>
              </div>
              <span className="text-xs font-semibold text-brand-gold tabular-nums">
                {selectedClasses.length} class(es) · {selectedSubjects.length} subject(s) selected
              </span>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold text-brand-navy">Educational Levels Covered *</p>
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

            <div className="space-y-3">
              <p className="text-xs font-semibold text-brand-navy">Specific Classes You Can Teach *</p>
              <div className="grid sm:grid-cols-3 gap-3">
                {(['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'] as const).map((lvl) => (
                  <div
                    key={lvl}
                    className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-2"
                  >
                    <p className="text-[11px] font-bold uppercase tracking-wider text-brand-gold">{lvl}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {TEACHER_CLASSES_BY_LEVEL[lvl].map((cls) => {
                        const checked = selectedClasses.includes(cls);
                        return (
                          <button
                            key={cls}
                            type="button"
                            onClick={() => toggleClassItem(cls, lvl)}
                            className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                              checked
                                ? 'bg-brand-navy text-white border-brand-navy'
                                : 'bg-white text-brand-navy border-brand-navy/20 hover:border-brand-gold'
                            }`}
                          >
                            {cls}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold text-brand-navy">
                Select Subjects You Are Qualified to Teach *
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
          </section>

          {/* ============================================================== */}
          {/* 04. COMPULSORY CV UPLOAD                                        */}
          {/* ============================================================== */}
          <section
            id="section-cv"
            className="scroll-mt-44 bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-5"
          >
            <div className="border-b border-brand-navy/10 pb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-mono font-bold text-brand-gold">SECTION 04 · COMPULSORY</p>
                <h2 className="font-serif text-2xl font-bold text-brand-navy">
                  Upload Your Curriculum Vitae (CV)
                </h2>
                <p className="text-xs text-brand-navy/65 mt-1">
                  Accepted formats: PDF, DOC, or DOCX · Maximum file size: 5 MB. You can preview or replace your CV
                  before submitting.
                </p>
              </div>
              {cvFile && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" /> CV Attached
                </span>
              )}
            </div>

            <input
              ref={cvInputRef}
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleCvChange}
              className="sr-only"
            />

            {!cvFile ? (
              <button
                type="button"
                onClick={() => cvInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-2.5 p-8 rounded-xl border-2 border-dashed border-brand-navy/25 bg-brand-offwhite hover:border-brand-gold transition-colors text-center"
              >
                <FileText className="w-8 h-8 text-brand-gold" />
                <span className="text-sm font-semibold text-brand-navy">
                  Upload Your Curriculum Vitae (CV)
                </span>
                <span className="text-xs text-brand-navy/60">
                  Click to choose a PDF, DOC, or DOCX file (Max 5 MB)
                </span>
              </button>
            ) : (
              <div className="rounded-xl border border-brand-navy/15 bg-brand-offwhite p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-lg bg-brand-navy text-white flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-brand-navy truncate">{cvFile.name}</p>
                      <p className="text-xs text-brand-navy/65 tabular-nums">
                        {getFriendlyFormatLabel(cvFile)} · {formatBytesCompact(cvFile.size)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {cvPreviewUrl && (
                      <button
                        type="button"
                        onClick={() => setShowCvInlinePreview((prev) => !prev)}
                        className="min-h-10 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy"
                      >
                        <Eye className="w-3.5 h-3.5 text-brand-gold" />
                        {showCvInlinePreview ? 'Hide Preview' : 'Preview CV'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => cvInputRef.current?.click()}
                      className="min-h-10 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Replace CV
                    </button>
                  </div>
                </div>

                {!cvPreviewUrl && (
                  <p className="text-xs text-brand-navy/70 bg-white px-3.5 py-2.5 rounded-lg border border-brand-navy/10">
                    Word document ready for secure upload. Administrators will be able to download and inspect this CV
                    directly from the review dashboard.
                  </p>
                )}

                {showCvInlinePreview && cvPreviewUrl && (
                  <iframe
                    src={cvPreviewUrl}
                    title="Curriculum Vitae Preview"
                    className="w-full h-96 rounded-lg border border-brand-navy/15 bg-white"
                  />
                )}
              </div>
            )}
          </section>

          {/* ============================================================== */}
          {/* 05. COMPULSORY TEACHER INTRODUCTION VIDEO PRESENTATION          */}
          {/* ============================================================== */}
          <section
            id="section-video"
            className="scroll-mt-44 bg-white rounded-2xl border border-brand-navy/10 p-6 sm:p-8 space-y-5"
          >
            <div className="border-b border-brand-navy/10 pb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-mono font-bold text-brand-gold">SECTION 05 · COMPULSORY</p>
                <h2 className="font-serif text-2xl font-bold text-brand-navy">
                  Introduce Yourself – Teacher Video Presentation
                </h2>
              </div>
              {videoFile && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" /> Video Ready
                </span>
              )}
            </div>

            {/* Required Video Instructions & Professional Recording Note */}
            <div className="grid md:grid-cols-3 gap-4">
              <div className="md:col-span-2 rounded-xl bg-brand-offwhite border border-brand-navy/10 p-5 space-y-3">
                <p className="text-sm font-semibold text-brand-navy">
                  Record a short video of approximately 1–2 minutes introducing yourself. In your video, briefly:
                </p>
                <ol className="list-decimal list-inside space-y-1.5 text-sm text-brand-navy/85">
                  <li>State your full name</li>
                  <li>Tell us about your educational background</li>
                  <li>Mention your teaching experience, if any</li>
                  <li>Identify the subjects and classes you are capable of teaching</li>
                  <li>Explain why you would like to become a teacher on BHG</li>
                  <li>Briefly explain what makes you a good teacher</li>
                </ol>
              </div>
              <div className="rounded-xl bg-brand-navy text-white p-5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-brand-gold">
                    Recording Guidelines
                  </p>
                  <p className="text-xs text-white/90 leading-relaxed">
                    Please record your video in a quiet, well-lit environment where your face is clearly visible and
                    your voice is clear and audible.
                  </p>
                </div>
                <div className="pt-3 border-t border-white/15 space-y-1 text-[11px] text-white/80">
                  <p>
                    <strong className="text-white">Supported Formats:</strong> MP4, MOV, WEBM
                  </p>
                  <p>
                    <strong className="text-white">Maximum File Size:</strong> 25 MB
                  </p>
                  <p>
                    <strong className="text-white">Recommended Duration:</strong> 1–2 minutes
                  </p>
                </div>
              </div>
            </div>

            <input
              ref={videoInputRef}
              type="file"
              accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
              onChange={handleVideoChange}
              className="sr-only"
            />

            {!videoFile || !videoPreviewUrl ? (
              <button
                type="button"
                onClick={() => videoInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-2.5 p-8 rounded-xl border-2 border-dashed border-brand-navy/25 bg-brand-offwhite hover:border-brand-gold transition-colors text-center"
              >
                <Film className="w-8 h-8 text-brand-gold" />
                <span className="text-sm font-semibold text-brand-navy">
                  Upload Your Teacher Introduction Video
                </span>
                <span className="text-xs text-brand-navy/60">
                  Accepted formats: MP4, MOV, or WEBM · Maximum size: 25 MB
                </span>
              </button>
            ) : (
              <div className="rounded-xl border border-brand-navy/15 bg-brand-offwhite p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-lg bg-brand-navy text-white flex items-center justify-center shrink-0">
                      <Film className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-brand-navy truncate">{videoFile.name}</p>
                      <p className="text-xs text-brand-navy/65 tabular-nums">
                        {getFriendlyFormatLabel(videoFile)} · {formatBytesCompact(videoFile.size)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => videoInputRef.current?.click()}
                    className="min-h-10 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-brand-navy/20 bg-white hover:border-brand-navy text-xs font-semibold text-brand-navy"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Replace Video
                  </button>
                </div>

                <video
                  controls
                  preload="metadata"
                  src={videoPreviewUrl}
                  className="w-full max-h-96 rounded-xl bg-brand-navy border border-brand-navy/15"
                />
              </div>
            )}

            {/* Upload Progress Bar during submission */}
            {submitting && (
              <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-gold/40 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-brand-navy">
                  <span>{uploadStage || 'Uploading application materials...'}</span>
                  <span className="tabular-nums text-brand-gold">{uploadPercent}%</span>
                </div>
                <div className="w-full h-2.5 bg-white rounded-full overflow-hidden border border-brand-navy/10">
                  <div
                    className="h-full bg-brand-gold transition-all duration-200"
                    style={{ width: `${uploadPercent}%` }}
                  />
                </div>
              </div>
            )}

            {/* Submit Bar */}
            <div className="pt-4 border-t border-brand-navy/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-xs text-brand-navy/70 max-w-xl">
                By submitting this application, your account is created with status{' '}
                <strong className="text-brand-navy">Pending Review</strong>. Restricted BHG teaching tools remain
                disabled until B.H.G Administration reviews your profile, CV, and introduction video and approves your
                application.
              </p>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-12 inline-flex items-center justify-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-7 py-3 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60 shrink-0"
              >
                <GraduationCap className="w-4 h-4" />
                {submitting ? 'Uploading & Submitting...' : 'Submit Teacher Application'}
              </button>
            </div>
          </section>
        </form>
      </div>
    </div>
  );
};

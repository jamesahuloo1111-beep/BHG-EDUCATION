import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Mail,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiRequestError, api, type AdminStatusResponse } from '../lib/api';
import {
  getAllCatalogSubjects,
  groupTeacherSubjectsByLevelAndCategory,
  makeTeacherSubjectKey,
} from '../lib/curriculumCatalog';
import { resolveUserTrack, SHS_PROGRAMMES, TUITION_PACKAGES } from '../lib/packages';
import type { Course, ShsProgramme, TeacherAssignedSubject } from '../types/lms';
import { LogoIcon } from '../components/Layout';
import { DateOfBirthField } from '../components/DateOfBirthField';

type PortalSection = 'student' | 'teacher' | 'admin';

function resolveInitialSection(rawTab: string | null): PortalSection {
  if (rawTab === 'teacher' || rawTab === 'instructor') return 'teacher';
  if (rawTab === 'admin') return 'admin';
  return 'student';
}

export const LoginPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawRedirect = searchParams.get('redirect') || '';
  const redirect = rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') ? rawRedirect : '';
  const tabParam = searchParams.get('tab');
  const resetTokenParam = searchParams.get('resetToken') || '';
  const emailParam = searchParams.get('email') || '';
  const isInviteParam = searchParams.get('invite') === '1';

  const navigate = useNavigate();
  const { user, sessionExpiredNotice, login, register, adminLogin, claimAdmin } = useAuth();

  const [section, setSection] = useState<PortalSection>(() => resolveInitialSection(tabParam));
  const [studentMode, setStudentMode] = useState<'signin' | 'register'>('signin');
  const [teacherMode, setTeacherMode] = useState<'signin' | 'register'>('signin');

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);

  // Student Sign-In & Registration
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [studentName, setStudentName] = useState('');
  const [studentPhone, setStudentPhone] = useState('');
  const [studentDob, setStudentDob] = useState('');
  const [studentBirthdayVisibility, setStudentBirthdayVisibility] = useState(true);
  const [studentGrade, setStudentGrade] = useState('JHS 3 / BECE');
  const [studentShsProgramme, setStudentShsProgramme] = useState<ShsProgramme>('Science');
  const [studentPackageId, setStudentPackageId] = useState<string>(TUITION_PACKAGES[0]?.id || 'basic-core');
  const [studentSelectedSubjects, setStudentSelectedSubjects] = useState<string[]>([]);
  const [inviteDetails, setInviteDetails] = useState<{
    studentName: string;
    studentCode?: string;
    gradeLevel: string;
  } | null>(null);

  // Teacher Sign-In & Registration
  const [teacherEmail, setTeacherEmail] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [teacherName, setTeacherName] = useState('');
  const [teacherDob, setTeacherDob] = useState('');
  const [teacherBirthdayVisibility, setTeacherBirthdayVisibility] = useState(true);
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedTeacherSubjects, setSelectedTeacherSubjects] = useState<TeacherAssignedSubject[]>([]);

  // Password Recovery (Students & Teachers)
  const [recoveryRole, setRecoveryRole] = useState<'student' | 'instructor' | null>(() =>
    resetTokenParam ? (resolveInitialSection(tabParam) === 'teacher' ? 'instructor' : 'student') : null
  );
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'confirm'>(() =>
    resetTokenParam ? 'confirm' : 'request'
  );
  const [recoveryEmail, setRecoveryEmail] = useState(() => emailParam);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryToken, setRecoveryToken] = useState(() => resetTokenParam);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [recoveryLoading, setRecoveryLoading] = useState(false);

  // Administration
  const [adminStatus, setAdminStatus] = useState<AdminStatusResponse | null>(null);
  const [adminStatusLoading, setAdminStatusLoading] = useState(true);
  const [adminStatusError, setAdminStatusError] = useState('');
  const [adminStatusRetryKey, setAdminStatusRetryKey] = useState(0);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [confirmAdminPasscode, setConfirmAdminPasscode] = useState('');
  const [showAdminPasscode, setShowAdminPasscode] = useState(false);
  const [claimName, setClaimName] = useState('B.H.G Administrator');
  const [claimEmail, setClaimEmail] = useState('bhgeduconsult7@gmail.com');

  useEffect(() => {
    setSection(resolveInitialSection(tabParam));
    setError('');
    if (resetTokenParam) {
      setRecoveryRole(resolveInitialSection(tabParam) === 'teacher' ? 'instructor' : 'student');
      setRecoveryStep('confirm');
      setRecoveryToken(resetTokenParam);
      if (emailParam) setRecoveryEmail(emailParam);
    }
  }, [tabParam, resetTokenParam, emailParam]);

  useEffect(() => {
    if (!isInviteParam || !resetTokenParam || !emailParam) {
      setInviteDetails(null);
      return;
    }
    let active = true;
    api
      .getInviteInfo(emailParam, resetTokenParam)
      .then((res) => {
        if (active && res.valid) {
          setInviteDetails({
            studentName: res.studentName,
            studentCode: res.studentCode,
            gradeLevel: res.gradeLevel,
          });
        }
      })
      .catch((err) => {
        if (active) {
          setInviteDetails(null);
          setError(err instanceof Error ? err.message : 'Invitation link is invalid or expired.');
        }
      });
    return () => {
      active = false;
    };
  }, [isInviteParam, resetTokenParam, emailParam]);

  useEffect(() => {
    let active = true;
    setAdminStatusLoading(true);
    setAdminStatusError('');
    api
      .getAdminStatus()
      .then((status) => {
        if (active) {
          setAdminStatus(status);
          setAdminStatusError('');
        }
      })
      .catch((err) => {
        if (active) {
          setAdminStatus(null);
          setAdminStatusError(err instanceof Error ? err.message : 'Unable to check administrator setup status.');
        }
      })
      .finally(() => {
        if (active) {
          setAdminStatusLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [adminStatusRetryKey, section]);

  useEffect(() => {
    api
      .getCourses()
      .then((res) => setCourses(Array.isArray(res?.courses) ? res.courses : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) {
      if (user.role === 'instructor' && (user.teacherStatus !== 'Verified' || user.isSuspended)) {
        navigate('/become-a-teacher', { replace: true });
      } else if (redirect) {
        navigate(redirect, { replace: true });
      } else {
        navigate(
          user.role === 'admin' ? '/admin' : user.role === 'instructor' ? '/teacher' : '/portal',
          { replace: true }
        );
      }
    }
  }, [user, redirect, navigate]);

  const openRecovery = (role: 'student' | 'instructor') => {
    setRecoveryRole(role);
    setRecoveryStep('request');
    setRecoveryEmail(role === 'student' ? studentEmail : teacherEmail);
    setRecoveryCode('');
    setRecoveryToken('');
    setNewPassword('');
    setConfirmNewPassword('');
    setError('');
    setNotice('');
  };

  const closeRecovery = () => {
    setRecoveryRole(null);
    setRecoveryStep('request');
    setRecoveryCode('');
    setRecoveryToken('');
    setNewPassword('');
    setConfirmNewPassword('');
    setError('');
    if (resetTokenParam || isInviteParam) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('resetToken');
      nextParams.delete('email');
      nextParams.delete('invite');
      setSearchParams(nextParams, { replace: true });
    }
    setInviteDetails(null);
  };

  const handleRequestRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryRole) return;
    setError('');
    setNotice('');
    setRecoveryLoading(true);
    try {
      const res = await api.forgotPassword({
        email: recoveryEmail.trim(),
        role: recoveryRole,
      });
      setNotice(res.message);
      setRecoveryToken('');
      setRecoveryStep('confirm');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit password recovery request.');
    } finally {
      setRecoveryLoading(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (newPassword !== confirmNewPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    setRecoveryLoading(true);
    try {
      const res = await api.resetPassword({
        email: recoveryEmail.trim(),
        code: recoveryToken ? undefined : recoveryCode.trim(),
        token: recoveryToken || undefined,
        newPassword,
      });
      const resolvedEmail = recoveryEmail.trim();
      const targetRole = res.role;
      if (targetRole === 'instructor') {
        setSection('teacher');
        setTeacherMode('signin');
        setTeacherEmail(resolvedEmail);
        setTeacherPassword('');
      } else {
        setSection('student');
        setStudentMode('signin');
        setStudentEmail(resolvedEmail);
        setStudentPassword('');
      }
      closeRecovery();
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password.');
    } finally {
      setRecoveryLoading(false);
    }
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (studentMode === 'signin') {
        await login(studentEmail, studentPassword, 'student');
      } else {
        if (!studentDob) {
          setError('Please select your complete date of birth (Day, Month, and Year).');
          setLoading(false);
          return;
        }
        const track = resolveUserTrack(studentGrade);
        await register({
          name: studentName,
          email: studentEmail,
          password: studentPassword,
          gradeLevel: studentGrade,
          phone: studentPhone.trim() || undefined,
          dateOfBirth: studentDob.trim() || undefined,
          birthdayVisibility: studentBirthdayVisibility,
          shsProgramme: track === 'SHS / WASSCE' ? studentShsProgramme : undefined,
          tuitionPackageId: studentPackageId || undefined,
          selectedSubjects: studentSelectedSubjects.length > 0 ? studentSelectedSubjects : undefined,
          role: 'student',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to access Student Portal.');
    } finally {
      setLoading(false);
    }
  };

  const catalogSubjects = getAllCatalogSubjects(courses);
  const groupedCatalogSubjects = groupTeacherSubjectsByLevelAndCategory(catalogSubjects);

  const toggleTeacherSubject = (subjectItem: TeacherAssignedSubject) => {
    const targetKey = makeTeacherSubjectKey(subjectItem);
    setSelectedTeacherSubjects((prev) => {
      const exists = prev.some((item) => makeTeacherSubjectKey(item) === targetKey);
      return exists ? prev.filter((item) => makeTeacherSubjectKey(item) !== targetKey) : [...prev, subjectItem];
    });
  };

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (teacherMode === 'register' && !teacherDob) {
      setError('Please select your complete date of birth (Day, Month, and Year).');
      return;
    }
    if (teacherMode === 'register' && selectedTeacherSubjects.length === 0) {
      setError('Please select at least 1 assigned teaching subject (you may choose 1, 2, 3, 4 or more).');
      return;
    }
    setLoading(true);
    try {
      if (teacherMode === 'signin') {
        await login(teacherEmail, teacherPassword, 'instructor');
      } else {
        const specializationLabel = Array.from(
          new Set(selectedTeacherSubjects.map((s) => s.subjectName))
        ).join(', ');
        await register({
          name: teacherName,
          email: teacherEmail,
          password: teacherPassword,
          gradeLevel: 'Faculty Tutor',
          role: 'instructor',
          dateOfBirth: teacherDob.trim() || undefined,
          birthdayVisibility: teacherBirthdayVisibility,
          subjectSpecialization: specializationLabel,
          assignedSubjects: selectedTeacherSubjects,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to access Teachers Portal.');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    if (adminStatusLoading || !adminStatus) {
      setError('Still verifying administrator setup status. Please wait a moment and try again.');
      return;
    }

    const needsClaim = !adminStatus.configuredViaEnv && !adminStatus.claimed;
    if (needsClaim) {
      if (claimName.trim().length < 2) {
        setError('Please enter the primary administrator full name (at least 2 characters).');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claimEmail.trim())) {
        setError('Please enter a valid administrator email address.');
        return;
      }
      if (adminPasscode.trim().length < 8) {
        setError('Administrator passcode must be at least 8 characters.');
        return;
      }
      if (adminPasscode !== confirmAdminPasscode) {
        setError('Administrator passcodes do not match. Please re-enter to confirm.');
        return;
      }
    }

    setLoading(true);
    try {
      if (needsClaim) {
        await claimAdmin({
          name: claimName.trim(),
          email: claimEmail.trim().toLowerCase(),
          passcode: adminPasscode,
        });
      } else {
        await adminLogin(adminPasscode);
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'ADMIN_NOT_CLAIMED') {
        setAdminStatus({
          configuredViaEnv: false,
          claimed: false,
          claimedAt: null,
          storageDurable: adminStatus.storageDurable,
        });
        setConfirmAdminPasscode('');
        setNotice(
          'Primary administrator access has not been claimed yet. Complete the initial setup below to register your administrator credentials.'
        );
        setAdminStatusRetryKey((k) => k + 1);
      } else {
        setError(err instanceof Error ? err.message : 'Administrator verification failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const needsFirstRunClaim = Boolean(adminStatus && !adminStatus.configuredViaEnv && !adminStatus.claimed);

  const renderRecoveryPanel = (portalRole: 'student' | 'instructor') => {
    const portalLabel = portalRole === 'instructor' ? 'Teachers Portal' : 'Student Portal';
    const isInviteActivation = portalRole === 'student' && (isInviteParam || Boolean(inviteDetails));
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3 border-b border-brand-navy/10 pb-3">
          <div>
            <h2 className="font-serif text-xl font-bold text-brand-navy">
              {isInviteActivation ? 'Activate Your B.H.G Student Account' : `Reset ${portalLabel} Password`}
            </h2>
            <p className="text-xs text-brand-navy/60">
              {isInviteActivation
                ? 'Set your private password to sign in to the B.H.G Student Portal.'
                : 'Recover your account with your registered email address.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeRecovery}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Sign In
          </button>
        </div>

        {inviteDetails && (
          <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-gold/40 text-xs text-brand-navy space-y-1">
            <p className="font-semibold text-brand-navy">
              Welcome, {inviteDetails.studentName}
              {inviteDetails.studentCode ? ` · ${inviteDetails.studentCode}` : ''}
            </p>
            <p className="text-brand-navy/70">
              Enrolled Level: {inviteDetails.gradeLevel}. Create a secure password below to complete your account
              activation.
            </p>
          </div>
        )}

        {recoveryStep === 'request' ? (
          <form onSubmit={handleRequestRecovery} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 text-xs text-brand-navy/75 leading-relaxed">
              Enter the email address registered on your {portalLabel} account. We will send a 6-digit recovery code and direct reset link (valid for 15 minutes).
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-brand-navy">Registered Email Address</span>
              <input
                required
                type="email"
                value={recoveryEmail}
                onChange={(e) => setRecoveryEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                placeholder={portalRole === 'instructor' ? 'teacher@bhgeduconsult.com' : 'student@example.com'}
              />
            </label>

            <button
              type="submit"
              disabled={recoveryLoading}
              className="w-full min-h-[44px] bg-brand-navy hover:bg-brand-gold text-white py-3 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <Mail className="w-4 h-4" />
              {recoveryLoading ? 'Sending Recovery Code...' : 'Send Recovery Code'}
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setRecoveryStep('confirm');
                }}
                className="text-xs font-semibold text-brand-navy/75 hover:text-brand-gold underline"
              >
                I already have a 6-digit recovery or activation code
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleConfirmReset} className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-brand-navy">Registered Email Address</span>
              <input
                required
                type="email"
                value={recoveryEmail}
                onChange={(e) => setRecoveryEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                placeholder={portalRole === 'instructor' ? 'teacher@bhgeduconsult.com' : 'student@example.com'}
              />
            </label>

            {recoveryToken ? (
              <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3 text-xs text-emerald-900">
                <span className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  {isInviteActivation
                    ? 'Invitation link verified. Set your student password below.'
                    : 'Email reset link verified. Choose your new password below.'}
                </span>
                <button
                  type="button"
                  onClick={() => setRecoveryToken('')}
                  className="font-semibold underline whitespace-nowrap shrink-0"
                >
                  Use 6-digit code instead
                </button>
              </div>
            ) : (
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">
                  {isInviteActivation ? '6-Digit Activation Code' : '6-Digit Recovery Code'}
                </span>
                <input
                  required
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="\d{6}"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm font-mono tracking-[0.25em] tabular-nums"
                  placeholder="000000"
                />
              </label>
            )}

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-brand-navy">New Password (min 6 characters)</span>
              <input
                required
                minLength={6}
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                placeholder="Create a new password"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-brand-navy">Confirm New Password</span>
              <input
                required
                minLength={6}
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                placeholder="Re-enter your new password"
              />
            </label>

            <button
              type="submit"
              disabled={recoveryLoading}
              className="w-full min-h-[44px] bg-brand-navy hover:bg-brand-gold text-white py-3 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              {recoveryLoading
                ? 'Updating Password...'
                : isInviteActivation
                  ? 'Activate Account & Set Password'
                  : 'Reset Password'}
            </button>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setRecoveryToken('');
                  setRecoveryStep('request');
                }}
                className="text-xs font-semibold text-brand-navy/75 hover:text-brand-gold underline"
              >
                Request a new recovery code
              </button>
            </div>
          </form>
        )}
      </div>
    );
  };

  return (
    <div className="pt-28 pb-20 px-6 min-h-screen luxury-gradient flex items-center justify-center">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-brand-navy/10 gold-shadow overflow-hidden">
        <div className="p-5 sm:p-8 pb-5 sm:pb-6 border-b border-brand-navy/10 flex items-center gap-3 sm:gap-4">
          <LogoIcon className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl p-1 shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.18em] sm:tracking-[0.2em] text-brand-gold mb-1">
              B.H.G Education Consult
            </p>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy">Portal Access &amp; Sign In</h1>
            <p className="text-xs text-brand-navy/65 mt-1.5">
              Select your role below to sign in as a Student, Teacher, or Administrator.
            </p>
          </div>
        </div>

        {/* 3 Role Sections */}
        <div className="grid grid-cols-3 border-b border-brand-navy/10 bg-brand-offwhite">
          {(
            [
              { id: 'student', label: 'Students', icon: GraduationCap },
              { id: 'teacher', label: 'Teachers', icon: BookOpen },
              { id: 'admin', label: 'Administration', icon: ShieldCheck },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setRecoveryRole(null);
                setError('');
                setNotice('');
              }}
              className={`py-3 sm:py-3.5 px-1.5 sm:px-2 flex items-center justify-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
                section === item.id
                  ? 'border-brand-gold text-brand-navy bg-white'
                  : 'border-transparent text-brand-navy/60 hover:text-brand-navy'
              }`}
            >
              <item.icon className="w-3.5 h-3.5 text-brand-gold shrink-0" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="p-5 sm:p-8">
          {sessionExpiredNotice && !error && (
            <div className="mb-5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-sm leading-relaxed">
              {sessionExpiredNotice}
            </div>
          )}
          {notice && (
            <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm leading-relaxed">
              {notice}
            </div>
          )}
          {error && (
            <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
          )}

          {/* STUDENT SECTION */}
          {section === 'student' &&
            (recoveryRole === 'student' ? (
              renderRecoveryPanel('student')
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-brand-navy/10 pb-3">
                  <div>
                    <h2 className="font-serif text-xl font-bold text-brand-navy">Student Portal</h2>
                    <p className="text-xs text-brand-navy/60">
                      Access your unlocked subjects, graded quizzes, notes, and certificates.
                    </p>
                  </div>
                  <div className="inline-flex p-1 rounded-lg bg-brand-offwhite border border-brand-navy/10 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setStudentMode('signin');
                        setError('');
                        setNotice('');
                      }}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        studentMode === 'signin' ? 'bg-brand-navy text-white' : 'text-brand-navy/70'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentMode('register');
                        setError('');
                        setNotice('');
                      }}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        studentMode === 'register' ? 'bg-brand-navy text-white' : 'text-brand-navy/70'
                      }`}
                    >
                      Register
                    </button>
                  </div>
                </div>

                <form onSubmit={handleStudentSubmit} className="space-y-4">
                  {studentMode === 'register' && (
                    <>
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">Student Full Name</span>
                        <input
                          required
                          type="text"
                          value={studentName}
                          onChange={(e) => setStudentName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                          placeholder="e.g. Ama Mensah"
                        />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">Academic Level / Track</span>
                        <select
                          value={studentGrade}
                          onChange={(e) => setStudentGrade(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                        >
                          <option value="Upper Primary (Basic 4–6)">Upper Primary (Basic 4–6)</option>
                          <option value="JHS 1">JHS 1</option>
                          <option value="JHS 2">JHS 2</option>
                          <option value="JHS 3 / BECE">JHS 3 / BECE</option>
                          <option value="BECE Private Candidate">BECE Private Candidate</option>
                          <option value="SHS 1–3 / WAEC (WASSCE)">SHS 1–3 / WAEC (WASSCE)</option>
                        </select>
                      </label>

                      {resolveUserTrack(studentGrade) === 'SHS / WASSCE' && (
                        <label className="block space-y-1.5">
                          <span className="text-xs font-semibold text-brand-navy">SHS Programme (Core + Electives)</span>
                          <select
                            value={studentShsProgramme}
                            onChange={(e) => setStudentShsProgramme(e.target.value as ShsProgramme)}
                            className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                          >
                            {SHS_PROGRAMMES.map((prog) => (
                              <option key={prog} value={prog}>
                                {prog}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">Phone / WhatsApp Number (Optional)</span>
                        <input
                          type="tel"
                          value={studentPhone}
                          onChange={(e) => setStudentPhone(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                          placeholder="e.g. 024 000 0000"
                        />
                      </label>
                      {/* Preferred Learning Package */}
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">
                          Preferred Learning Package
                        </span>
                        <select
                          value={studentPackageId}
                          onChange={(e) => setStudentPackageId(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                        >
                          {TUITION_PACKAGES.map((pkg) => (
                            <option key={pkg.id} value={pkg.id}>
                              {pkg.name} — GHS {pkg.priceGhs} / {pkg.billingCycle}
                            </option>
                          ))}
                          <option value="">Undecided — Choose with Administration later</option>
                        </select>
                      </label>

                      {/* Preferred Subjects for Selected Level */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-brand-navy">
                            Preferred Subjects ({resolveUserTrack(studentGrade)})
                          </span>
                          <span className="text-xs font-semibold text-brand-gold tabular-nums">
                            {studentSelectedSubjects.length} selected
                          </span>
                        </div>
                        <div className="max-h-44 overflow-y-auto rounded-lg border border-brand-navy/20 bg-brand-offwhite p-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {Array.from(
                              new Set(
                                catalogSubjects
                                  .filter((s) => s.level === resolveUserTrack(studentGrade))
                                  .map((s) => s.subjectName)
                              )
                            ).map((subjectName) => {
                              const checked = studentSelectedSubjects.includes(subjectName);
                              return (
                                <button
                                  key={subjectName}
                                  type="button"
                                  onClick={() =>
                                    setStudentSelectedSubjects((prev) =>
                                      prev.includes(subjectName)
                                        ? prev.filter((item) => item !== subjectName)
                                        : [...prev, subjectName]
                                    )
                                  }
                                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                                    checked
                                      ? 'bg-brand-navy border-brand-navy text-white'
                                      : 'bg-white border-brand-navy/20 text-brand-navy hover:border-brand-gold'
                                  }`}
                                >
                                  {subjectName}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        <p className="text-[11px] text-brand-navy/60">
                          Your preferred subjects are saved with your application for B.H.G Administration review and allocation.
                        </p>
                      </div>

                      <div className="space-y-2">
                        <DateOfBirthField
                          required
                          label="Date of Birth (Day, Month & Year)"
                          value={studentDob}
                          onChange={setStudentDob}
                        />
                        {studentDob && (
                          <label className="flex items-start gap-2.5 text-xs text-brand-navy/75 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={studentBirthdayVisibility}
                              onChange={(e) => setStudentBirthdayVisibility(e.target.checked)}
                              className="mt-0.5 w-4 h-4 accent-brand-navy"
                            />
                            <span>
                              Celebrate my birthday on the B.H.G portal (only month &amp; day are ever shown; birth year stays private).
                            </span>
                          </label>
                        )}
                      </div>
                    </>
                  )}

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">Student Email Address</span>
                    <input
                      required
                      type="email"
                      value={studentEmail}
                      onChange={(e) => setStudentEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="student@example.com"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="student-password-input" className="text-xs font-semibold text-brand-navy">
                        {studentMode === 'register' ? 'Password (min 6 characters)' : 'Password'}
                      </label>
                      {studentMode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => openRecovery('student')}
                          className="text-xs font-semibold text-brand-gold hover:text-brand-navy underline whitespace-nowrap"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      id="student-password-input"
                      required
                      minLength={studentMode === 'register' ? 6 : 1}
                      type="password"
                      value={studentPassword}
                      onChange={(e) => setStudentPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder={studentMode === 'register' ? 'Create password' : 'Enter your password'}
                    />
                  </div>

                  <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 text-xs text-brand-navy/75 leading-relaxed">
                    {studentMode === 'register'
                      ? `New accounts start as Registered (Pending Administrator Approval · Payment Pending · Not Yet Activated). Learning materials, allocated subjects, and live classes unlock only after Approval, Payment Verification (online or manual MoMo/Bank), and Subject Allocation for ${resolveUserTrack(studentGrade)}.`
                      : 'Access to subjects, learning materials, and live classes unlocks once your account is Approved, Payment Verified, and Subjects Allocated by B.H.G Administration.'}
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] bg-brand-navy hover:bg-brand-gold text-white py-3 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <UserCheck className="w-4 h-4" />
                    {loading
                      ? 'Please wait...'
                      : studentMode === 'signin'
                        ? 'Sign In to Student Portal'
                        : 'Create Student Account'}
                  </button>
                </form>
              </div>
            ))}

          {/* TEACHER SECTION */}
          {section === 'teacher' &&
            (recoveryRole === 'instructor' ? (
              renderRecoveryPanel('instructor')
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-brand-navy/10 pb-3">
                  <div>
                    <h2 className="font-serif text-xl font-bold text-brand-navy">Teachers Portal</h2>
                    <p className="text-xs text-brand-navy/60">
                      Publish subject lessons, host live classes, and mark student assignments.
                    </p>
                  </div>
                  <div className="inline-flex p-1 rounded-lg bg-brand-offwhite border border-brand-navy/10 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTeacherMode('signin');
                        setError('');
                        setNotice('');
                      }}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        teacherMode === 'signin' ? 'bg-brand-navy text-white' : 'text-brand-navy/70'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('/become-a-teacher')}
                      className="px-3 py-1.5 rounded-md text-xs font-semibold transition-colors text-brand-navy hover:bg-brand-gold hover:text-white whitespace-nowrap"
                    >
                      Become a Teacher
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 text-xs text-brand-navy/75 leading-relaxed">
                  New teachers must apply through{' '}
                  <button
                    type="button"
                    onClick={() => navigate('/become-a-teacher')}
                    className="font-semibold text-brand-navy underline hover:text-brand-gold"
                  >
                    Become a Teacher on BHG
                  </button>{' '}
                  with supporting documents. Only Verified teachers may access teaching tools.
                </div>

                <form onSubmit={handleTeacherSubmit} className="space-y-4">
                  {teacherMode === 'register' && (
                    <>
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">Teacher Full Name</span>
                        <input
                          required
                          type="text"
                          value={teacherName}
                          onChange={(e) => setTeacherName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                          placeholder="e.g. Mr. Daniel Owusu"
                        />
                      </label>
                      <div className="space-y-2">
                        <DateOfBirthField
                          required
                          label="Date of Birth (Day, Month & Year)"
                          value={teacherDob}
                          onChange={setTeacherDob}
                        />
                        {teacherDob && (
                          <label className="flex items-start gap-2.5 text-xs text-brand-navy/75 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={teacherBirthdayVisibility}
                              onChange={(e) => setTeacherBirthdayVisibility(e.target.checked)}
                              className="mt-0.5 w-4 h-4 accent-brand-navy"
                            />
                            <span>
                              Celebrate my birthday on the B.H.G portal (only month &amp; day are ever shown; birth year stays private).
                            </span>
                          </label>
                        )}
                      </div>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-brand-navy">
                            Assigned Teaching Subjects (Select 1, 2, 3, 4 or more)
                          </span>
                          <span className="text-xs font-semibold text-brand-gold tabular-nums">
                            {selectedTeacherSubjects.length} selected
                          </span>
                        </div>
                        <div className="max-h-60 overflow-y-auto rounded-lg border border-brand-navy/20 bg-brand-offwhite p-3 space-y-4">
                          {groupedCatalogSubjects.length === 0 ? (
                            <p className="text-xs text-brand-navy/60">Loading curriculum subjects...</p>
                          ) : (
                            groupedCatalogSubjects.map((lvlGroup) => (
                              <div key={lvlGroup.level} className="space-y-2">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-gold">
                                  {lvlGroup.sectionHeading}
                                </p>
                                {lvlGroup.categories.map((cat) => (
                                  <div key={cat.categoryLabel} className="space-y-1.5 pl-1">
                                    <p className="text-[11px] font-semibold text-brand-navy/75">{cat.categoryLabel}</p>
                                    <div className="flex flex-wrap gap-1.5">
                                      {cat.subjects.map((subj) => {
                                        const sKey = makeTeacherSubjectKey(subj);
                                        const checked = selectedTeacherSubjects.some(
                                          (sel) => makeTeacherSubjectKey(sel) === sKey
                                        );
                                        return (
                                          <button
                                            key={sKey}
                                            type="button"
                                            onClick={() => toggleTeacherSubject(subj)}
                                            className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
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
                            ))
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">Faculty Email Address</span>
                    <input
                      required
                      type="email"
                      value={teacherEmail}
                      onChange={(e) => setTeacherEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="teacher@bhgeduconsult.com"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="teacher-password-input" className="text-xs font-semibold text-brand-navy">
                        {teacherMode === 'register' ? 'Password (min 6 characters)' : 'Password'}
                      </label>
                      {teacherMode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => openRecovery('instructor')}
                          className="text-xs font-semibold text-brand-gold hover:text-brand-navy underline whitespace-nowrap"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      id="teacher-password-input"
                      required
                      minLength={teacherMode === 'register' ? 6 : 1}
                      type="password"
                      value={teacherPassword}
                      onChange={(e) => setTeacherPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder={teacherMode === 'register' ? 'Create faculty password' : 'Enter faculty password'}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] bg-brand-navy hover:bg-brand-gold text-white py-3 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <BookOpen className="w-4 h-4" />
                    {loading
                      ? 'Please wait...'
                      : teacherMode === 'signin'
                        ? 'Sign In to Teachers Portal'
                        : 'Create Teacher Account'}
                  </button>
                </form>
              </div>
            ))}

          {/* ADMINISTRATION SECTION */}
          {section === 'admin' && (
            <div className="space-y-5">
              <div className="border-b border-brand-navy/10 pb-3">
                <h2 className="font-serif text-xl font-bold text-brand-navy">Administration Console</h2>
                <p className="text-xs text-brand-navy/60">
                  Manage student paid-subject access, admissions approvals, exam dates, and faculty oversight.
                </p>
              </div>

              {adminStatusLoading ? (
                <div className="py-10 flex flex-col items-center justify-center gap-3 text-center">
                  <div className="w-7 h-7 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-navy/60">
                    Checking Administrator Setup Status...
                  </p>
                </div>
              ) : adminStatusError || !adminStatus ? (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 space-y-3 text-xs text-red-800">
                  <p className="font-semibold">Unable to verify administrator initialization status.</p>
                  <p>{adminStatusError || 'The authentication server did not return setup status.'}</p>
                  <button
                    type="button"
                    onClick={() => setAdminStatusRetryKey((k) => k + 1)}
                    className="inline-flex items-center justify-center bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
                  >
                    Retry Status Check
                  </button>
                </div>
              ) : (
                <form onSubmit={handleAdminSubmit} className="space-y-5">
                  <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-gold/30 flex gap-3 items-start text-xs text-brand-navy/80">
                    <ShieldCheck className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-semibold text-brand-navy">
                        {needsFirstRunClaim
                          ? 'Initial Administrator Setup Required'
                          : adminStatus.configuredViaEnv
                            ? 'Protected by Server Environment Passcode'
                            : 'Primary Administrator Claimed & Active'}
                      </p>
                      <p>
                        {needsFirstRunClaim
                          ? 'Register the primary B.H.G administrator below with a strong passcode (minimum 8 characters). Once claimed, this setup locks automatically and only your passcode will unlock the console.'
                          : 'Enter the administrator passcode to grant or revoke student subject access, review admissions, and oversee the platform.'}
                      </p>
                    </div>
                  </div>

                  {needsFirstRunClaim && adminStatus.storageDurable === false && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                      <strong>Hosting note:</strong> Ephemeral serverless storage is currently active. After claiming
                      access, set <code className="font-mono font-semibold">ADMIN_PASSCODE</code> or connect Upstash
                      Redis in your deployment environment variables so administrator credentials remain permanent
                      across serverless restarts.
                    </div>
                  )}

                  {needsFirstRunClaim && (
                    <>
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">Primary Administrator Full Name</span>
                        <input
                          required
                          minLength={2}
                          type="text"
                          value={claimName}
                          onChange={(e) => setClaimName(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                          placeholder="e.g. James Nii Trebi Ahuloo"
                        />
                      </label>
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">Primary Administrator Email</span>
                        <input
                          required
                          type="email"
                          value={claimEmail}
                          onChange={(e) => setClaimEmail(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                          placeholder="bhgeduconsult7@gmail.com"
                        />
                      </label>
                    </>
                  )}

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">
                      {needsFirstRunClaim ? 'Create Administrator Passcode (min 8 chars)' : 'Administrator Passcode'}
                    </span>
                    <div className="relative">
                      <input
                        required
                        minLength={needsFirstRunClaim ? 8 : 1}
                        type={showAdminPasscode ? 'text' : 'password'}
                        value={adminPasscode}
                        onChange={(e) => setAdminPasscode(e.target.value)}
                        autoComplete={needsFirstRunClaim ? 'new-password' : 'current-password'}
                        className="w-full pl-3.5 pr-11 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder={
                          needsFirstRunClaim
                            ? 'Choose a secure administrator passcode'
                            : 'Enter administrator passcode'
                        }
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPasscode((prev) => !prev)}
                        aria-label={showAdminPasscode ? 'Hide passcode' : 'Show passcode'}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-brand-navy/50 hover:text-brand-navy"
                      >
                        {showAdminPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </label>

                  {needsFirstRunClaim && (
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Confirm Administrator Passcode</span>
                      <input
                        required
                        minLength={8}
                        type={showAdminPasscode ? 'text' : 'password'}
                        value={confirmAdminPasscode}
                        onChange={(e) => setConfirmAdminPasscode(e.target.value)}
                        autoComplete="new-password"
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder="Re-enter administrator passcode"
                      />
                    </label>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[44px] bg-brand-navy hover:bg-brand-gold text-white py-3 rounded-lg text-sm font-semibold transition-colors disabled:opacity-60"
                  >
                    {loading
                      ? needsFirstRunClaim
                        ? 'Claiming Administrator Access...'
                        : 'Verifying...'
                      : needsFirstRunClaim
                        ? 'Claim Administrator Access'
                        : 'Unlock Administration Console'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};


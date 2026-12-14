import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, CreditCard, Lock, PhoneCall, Smartphone, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import {
  getCourseCategory,
  getElectivesForTrack,
  resolveUserTrack,
  SHS_PROGRAMMES,
  TRACK_CURRICULUM,
  TUITION_PACKAGES,
  type TuitionPackage,
} from '../lib/packages';
import type { Course, LevelTrack, PaymentMethod, PaymentTransaction, ShsProgramme } from '../types/lms';

const PAYMENT_METHODS: PaymentMethod[] = [
  'MTN Mobile Money',
  'Telecel Cash',
  'AT Money',
  'Card / Bank Transfer',
];

const TRACK_TABS: LevelTrack[] = ['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'];

interface TuitionPackagesPanelProps {
  courses: Course[];
  defaultCourseId?: string;
  onPaymentComplete?: (payment: PaymentTransaction) => void;
}

export const TuitionPackagesPanel: React.FC<TuitionPackagesPanelProps> = ({
  courses,
  defaultCourseId,
  onPaymentComplete,
}) => {
  const { user, refreshMe } = useAuth();
  const isStudent = user?.role === 'student';
  const isApprovedStudent =
    !isStudent ||
    (!user?.isSuspended &&
      user?.admissionStatus !== 'pending_review' &&
      user?.admissionStatus !== 'waitlisted' &&
      user?.admissionStatus !== 'rejected' &&
      user?.admissionStatus !== 'suspended');
  const lockedStudentTrack = isStudent ? resolveUserTrack(user.gradeLevel) : null;

  const [viewTrack, setViewTrack] = useState<LevelTrack>(lockedStudentTrack || 'JHS / BECE');
  const [shsProgrammeFilter, setShsProgrammeFilter] = useState<ShsProgramme | 'All'>(
    user?.shsProgramme || 'All'
  );

  const [selectedPkg, setSelectedPkg] = useState<TuitionPackage | null>(null);
  const [step, setStep] = useState<'configure' | 'prompt_sent' | 'confirmed'>('configure');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('MTN Mobile Money');
  const [payerPhone, setPayerPhone] = useState('');
  const [customRef, setCustomRef] = useState('');
  const [selectedElectives, setSelectedElectives] = useState<string[]>([]);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [completedPayment, setCompletedPayment] = useState<PaymentTransaction | null>(null);
  const [generatedPromptCode, setGeneratedPromptCode] = useState('');

  useEffect(() => {
    if (lockedStudentTrack) {
      setViewTrack(lockedStudentTrack);
    }
    if (user?.shsProgramme) {
      setShsProgrammeFilter(user.shsProgramme);
    }
    if (user?.phone) {
      setPayerPhone((prev) => prev || user.phone || '');
    }
  }, [lockedStudentTrack, user?.shsProgramme, user?.phone]);

  const activeTrack = lockedStudentTrack || viewTrack;
  const trackCourses = useMemo(
    () => courses.filter((c) => c.level === activeTrack),
    [courses, activeTrack]
  );

  const availableElectives = useMemo(
    () => getElectivesForTrack(activeTrack, activeTrack === 'SHS / WASSCE' ? shsProgrammeFilter : undefined),
    [activeTrack, shsProgrammeFilter]
  );

  useEffect(() => {
    if (!selectedPkg) return;
    setError('');
    setStep('configure');
    setCompletedPayment(null);
    setCustomRef('');
    setGeneratedPromptCode(`BHG-PAY-${Math.floor(100000 + Math.random() * 900000)}`);

    const validElectives = getElectivesForTrack(
      activeTrack,
      activeTrack === 'SHS / WASSCE' ? shsProgrammeFilter : undefined
    );
    if (selectedPkg.electivesCount > 0) {
      setSelectedElectives(validElectives.slice(0, Math.min(selectedPkg.electivesCount, validElectives.length)));
    } else {
      setSelectedElectives([]);
    }

    const preselected = new Set<string>();
    const defaultCourse = defaultCourseId ? trackCourses.find((c) => c.id === defaultCourseId) : undefined;
    if (defaultCourse && (getCourseCategory(defaultCourse) === 'core' || selectedPkg.electivesCount > 0)) {
      preselected.add(defaultCourse.id);
    }
    trackCourses.forEach((c) => {
      if (getCourseCategory(c) === 'core') {
        preselected.add(c.id);
      } else if (
        selectedPkg.electivesCount >= 5 &&
        (activeTrack !== 'SHS / WASSCE' ||
          shsProgrammeFilter === 'All' ||
          !c.shsProgramme ||
          c.shsProgramme === shsProgrammeFilter)
      ) {
        preselected.add(c.id);
      } else if (validElectives.slice(0, selectedPkg.electivesCount).some((el) => el.toLowerCase() === c.subject.toLowerCase())) {
        preselected.add(c.id);
      }
    });
    setSelectedCourseIds(Array.from(preselected));
  }, [selectedPkg?.id, defaultCourseId, activeTrack, shsProgrammeFilter, trackCourses.length]);

  const syncCoursesForElectives = (electivesList: string[]) => {
    const nextIds = new Set<string>();
    const defaultCourse = defaultCourseId ? trackCourses.find((c) => c.id === defaultCourseId) : undefined;
    if (
      defaultCourse &&
      (getCourseCategory(defaultCourse) === 'core' ||
        (selectedPkg && selectedPkg.electivesCount >= 5) ||
        electivesList.some((el) => el.toLowerCase() === defaultCourse.subject.toLowerCase()))
    ) {
      nextIds.add(defaultCourse.id);
    }
    trackCourses.forEach((c) => {
      if (getCourseCategory(c) === 'core') {
        nextIds.add(c.id);
      } else if (
        electivesList.some((el) => el.toLowerCase() === c.subject.toLowerCase()) ||
        (selectedPkg && selectedPkg.electivesCount >= 5)
      ) {
        nextIds.add(c.id);
      }
    });
    setSelectedCourseIds(Array.from(nextIds));
  };

  const handleElectiveFilterChange = (nextProg: ShsProgramme | 'All') => {
    setShsProgrammeFilter(nextProg);
    if (selectedPkg && selectedPkg.electivesCount > 0) {
      const nextList = getElectivesForTrack('SHS / WASSCE', nextProg);
      const nextSelected = nextList.slice(0, Math.min(selectedPkg.electivesCount, nextList.length));
      setSelectedElectives(nextSelected);
      syncCoursesForElectives(nextSelected);
    }
  };

  const toggleElective = (subject: string) => {
    if (!selectedPkg || selectedPkg.electivesCount === 0) return;
    setError('');
    setSelectedElectives((prev) => {
      let next: string[];
      if (prev.includes(subject)) {
        next = prev.filter((s) => s !== subject);
      } else if (prev.length >= selectedPkg.electivesCount) {
        next = [...prev.slice(1), subject];
      } else {
        next = [...prev, subject];
      }
      syncCoursesForElectives(next);
      return next;
    });
  };

  const toggleCourse = (courseId: string) => {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    );
  };

  const handleSendPrompt = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPkg) return;
    setError('');

    const requiredElectives = Math.min(selectedPkg.electivesCount, availableElectives.length);
    if (requiredElectives > 0 && selectedElectives.length !== requiredElectives) {
      setError(
        `Please choose ${requiredElectives} elective ${
          requiredElectives === 1 ? 'subject' : 'subjects'
        } for this package.`
      );
      return;
    }

    if (payerPhone.trim().length < 7) {
      setError('Please enter a valid mobile money number or payer reference.');
      return;
    }

    setStep('prompt_sent');
  };

  const handleConfirmAuthorized = async () => {
    if (!selectedPkg) return;
    setError('');
    setSubmitting(true);
    try {
      const res = await api.checkoutPackagePayment({
        packageId: selectedPkg.id,
        paymentMethod,
        payerPhone: payerPhone.trim(),
        selectedElectives,
        courseIds: selectedCourseIds,
        transactionRef: customRef.trim() || generatedPromptCode,
      });
      setCompletedPayment(res.payment);
      setStep('confirmed');
      await refreshMe();
      onPaymentComplete?.(res.payment);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record payment authorization.');
    } finally {
      setSubmitting(false);
    }
  };

  const trackMeta = TRACK_CURRICULUM[activeTrack];

  return (
    <>
      {isStudent && !isApprovedStudent && (
        <div className="mb-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950 flex items-start gap-3">
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Student Approval Required Before Package Registration</p>
            <p className="mt-0.5 text-amber-900">
              Your account status is currently{' '}
              <strong>
                {user?.isSuspended || user?.admissionStatus === 'suspended'
                  ? 'Suspended'
                  : user?.admissionStatus === 'rejected'
                    ? 'Rejected'
                    : 'Pending Approval'}
              </strong>
              . Once B.H.G Administration approves your application, you will be eligible to register for a learning package and access your allocated subjects.
            </p>
          </div>
        </div>
      )}
      {/* Track & Core / Elective Breakdown */}
      <div className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5 mb-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-navy/10 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
              {lockedStudentTrack ? `Locked Student Track · ${lockedStudentTrack}` : 'Academic Level & Subject Guide'}
            </p>
            <h3 className="font-serif text-xl font-bold text-brand-navy mt-0.5">{trackMeta.label}</h3>
            <p className="text-xs text-brand-navy/65 mt-0.5">{trackMeta.shortDescription}</p>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-brand-offwhite border border-brand-navy/10 rounded-lg">
            {TRACK_TABS.map((t) => {
              const lockedOut = Boolean(lockedStudentTrack && lockedStudentTrack !== t);
              return (
                <button
                  key={t}
                  type="button"
                  disabled={lockedOut}
                  onClick={() => setViewTrack(t)}
                  title={lockedOut ? `Your account is registered strictly for ${lockedStudentTrack}` : undefined}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    activeTrack === t
                      ? 'bg-brand-navy text-white'
                      : lockedOut
                        ? 'text-brand-navy/35 cursor-not-allowed'
                        : 'text-brand-navy/70 hover:text-brand-navy'
                  }`}
                >
                  {lockedOut && <Lock className="w-3 h-3" />}
                  {t}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid md:grid-cols-12 gap-6 text-xs">
          <div className={activeTrack === 'SHS / WASSCE' ? 'md:col-span-4' : 'md:col-span-5'}>
            <p className="font-semibold uppercase tracking-wider text-brand-navy mb-2">
              Core Subjects (Included in All Packages)
            </p>
            <ul className="space-y-1.5 text-brand-navy/80">
              {trackMeta.core.map((subj) => (
                <li key={subj} className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                  <span>{subj}</span>
                </li>
              ))}
            </ul>
          </div>

          {activeTrack === 'SHS / WASSCE' && trackMeta.shsProgrammes ? (
            <div className="md:col-span-8 grid sm:grid-cols-3 gap-4 pt-3 md:pt-0 md:border-l md:border-brand-navy/10 md:pl-6">
              {SHS_PROGRAMMES.map((prog) => (
                <div key={prog} className="space-y-2">
                  <p className="font-semibold uppercase tracking-wider text-brand-gold">
                    {prog} Electives
                  </p>
                  <ul className="space-y-1 text-brand-navy/80">
                    {trackMeta.shsProgrammes![prog].map((subj) => (
                      <li key={subj}>· {subj}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <div className="md:col-span-7 pt-3 md:pt-0 md:border-l md:border-brand-navy/10 md:pl-6">
              <p className="font-semibold uppercase tracking-wider text-brand-gold mb-2">
                {activeTrack} Elective Subjects
              </p>
              <div className="grid sm:grid-cols-2 gap-1.5 text-brand-navy/80">
                {trackMeta.electives.map((subj) => (
                  <p key={subj}>· {subj}</p>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 6 Monthly Tuition Packages */}
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {TUITION_PACKAGES.map((pkg, idx) => (
          <div
            key={pkg.id}
            className={`rounded-xl border p-6 flex flex-col justify-between transition-colors ${
              idx === 5
                ? 'bg-brand-navy text-white border-brand-gold gold-shadow'
                : 'bg-white text-brand-navy border-brand-navy/15 hover:border-brand-gold'
            }`}
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-xs font-semibold uppercase tracking-wider ${
                    idx === 5 ? 'text-brand-gold-light' : 'text-brand-gold'
                  }`}
                >
                  {pkg.electivesCount === 0
                    ? 'Core Package'
                    : pkg.electivesCount === 5
                      ? 'Complete Access'
                      : `Core + ${pkg.electivesCount} Elective${pkg.electivesCount > 1 ? 's' : ''}`}
                </span>
                <CreditCard className={`w-4 h-4 ${idx === 5 ? 'text-brand-gold' : 'text-brand-navy/45'}`} />
              </div>

              <div>
                <h3 className={`font-serif text-xl font-bold ${idx === 5 ? 'text-white' : 'text-brand-navy'}`}>
                  {pkg.name}
                </h3>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="font-serif text-3xl font-bold tabular-nums">GHS {pkg.priceGhs}</span>
                  <span className={`text-xs ${idx === 5 ? 'text-white/75' : 'text-brand-navy/60'}`}>
                    / {pkg.billingCycle}
                  </span>
                </div>
              </div>

              <p className={`text-sm leading-relaxed ${idx === 5 ? 'text-white/80' : 'text-brand-navy/70'}`}>
                {pkg.summary}
              </p>

              <ul
                className={`space-y-2 pt-3 border-t text-xs ${
                  idx === 5 ? 'border-white/15 text-white/85' : 'border-brand-navy/10 text-brand-navy/80'
                }`}
              >
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                  <span>Full {activeTrack} Core Subjects included</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                  <span>
                    {pkg.electivesCount === 0
                      ? 'No elective subjects added'
                      : pkg.electivesCount === 5
                        ? `All ${activeTrack} Elective subjects included`
                        : `Choose ${pkg.electivesCount} ${activeTrack} Elective ${
                            pkg.electivesCount === 1 ? 'subject' : 'subjects'
                          }`}
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-gold shrink-0" />
                  <span>Full B.H.G LMS Portal, quizzes &amp; weekly routine</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              disabled={!isApprovedStudent}
              onClick={() => isApprovedStudent && setSelectedPkg(pkg)}
              className={`mt-6 w-full py-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                idx === 5
                  ? 'bg-brand-gold hover:bg-white hover:text-brand-navy text-white'
                  : 'bg-brand-navy hover:bg-brand-gold text-white'
              }`}
            >
              {isApprovedStudent ? `Pay GHS ${pkg.priceGhs} / month` : 'Awaiting Student Approval'}
            </button>
          </div>
        ))}
      </div>

      {/* Click-to-Pay Interactive Prompt Modal */}
      {selectedPkg && (
        <div
          className="fixed inset-0 z-50 bg-brand-navy/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="payment-modal-title"
        >
          <div className="bg-white rounded-2xl border border-brand-navy/15 max-w-xl w-full overflow-hidden gold-shadow my-8">
            <div className="px-6 py-5 bg-brand-navy text-white flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-brand-gold-light">
                  B.H.G Tuition Payment Prompt · {activeTrack}
                </p>
                <h2 id="payment-modal-title" className="font-serif text-2xl font-bold mt-0.5">
                  {selectedPkg.name} · <span className="tabular-nums">GHS {selectedPkg.priceGhs}/mo</span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPkg(null)}
                aria-label="Close payment prompt"
                className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 max-h-[78vh] overflow-y-auto space-y-5">
              {!user ? (
                <div className="text-center py-6 space-y-4">
                  <Lock className="w-8 h-8 text-brand-gold mx-auto" />
                  <h3 className="font-serif text-xl font-bold text-brand-navy">Student Sign In Required</h3>
                  <p className="text-sm text-brand-navy/70 max-w-md mx-auto">
                    Sign in or create your B.H.G Student account first so your payment prompt and unlocked{' '}
                    {activeTrack} subjects link directly to your learning portal.
                  </p>
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <Link
                      to={`/login?tab=student&redirect=${encodeURIComponent(window.location.pathname)}`}
                      onClick={() => setSelectedPkg(null)}
                      className="bg-brand-navy hover:bg-brand-gold text-white px-6 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                    >
                      Sign In as Student
                    </Link>
                    <button
                      type="button"
                      onClick={() => setSelectedPkg(null)}
                      className="border border-brand-navy/20 text-brand-navy px-4 py-2.5 rounded-lg text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : user.role !== 'student' ? (
                <div className="text-center py-6 space-y-3">
                  <p className="text-sm text-brand-navy/75">
                    You are currently signed in as <strong>{user.role}</strong>. Please sign in with a Student account
                    to make student package payments.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSelectedPkg(null)}
                    className="bg-brand-navy text-white px-5 py-2.5 rounded-lg text-xs font-semibold"
                  >
                    Close
                  </button>
                </div>
              ) : (
                <>
                  {error && (
                    <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
                  )}

                  {step === 'configure' && (
                    <form onSubmit={handleSendPrompt} className="space-y-5">
                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">Selected Package</span>
                        <select
                          value={selectedPkg.id}
                          onChange={(e) => {
                            const next = TUITION_PACKAGES.find((p) => p.id === e.target.value);
                            if (next) setSelectedPkg(next);
                          }}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 text-sm bg-white font-medium text-brand-navy"
                        >
                          {TUITION_PACKAGES.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} — GHS {p.priceGhs} / month
                            </option>
                          ))}
                        </select>
                      </label>

                      {selectedPkg.electivesCount > 0 && (
                        <div className="space-y-3">
                          {activeTrack === 'SHS / WASSCE' && (
                            <div className="space-y-1.5">
                              <span className="block text-xs font-semibold text-brand-navy">SHS Programme Filter</span>
                              <div className="flex flex-wrap gap-1.5">
                                {(['All', ...SHS_PROGRAMMES] as const).map((prog) => (
                                  <button
                                    key={prog}
                                    type="button"
                                    onClick={() => handleElectiveFilterChange(prog)}
                                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                                      shsProgrammeFilter === prog
                                        ? 'bg-brand-navy text-white border-brand-navy'
                                        : 'bg-brand-offwhite text-brand-navy/75 border-brand-navy/15 hover:text-brand-navy'
                                    }`}
                                  >
                                    {prog === 'All' ? 'All Programmes' : prog}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-brand-navy">
                              Choose {selectedPkg.electivesCount} {activeTrack} Elective Subject
                              {selectedPkg.electivesCount > 1 ? 's' : ''}
                            </span>
                            <span className="text-brand-gold font-semibold tabular-nums">
                              {selectedElectives.length} / {selectedPkg.electivesCount} selected
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {availableElectives.map((subj) => {
                              const checked = selectedElectives.includes(subj);
                              return (
                                <button
                                  key={subj}
                                  type="button"
                                  onClick={() => toggleElective(subj)}
                                  className={`px-3 py-2 rounded-lg border text-left text-xs font-medium transition-colors ${
                                    checked
                                      ? 'bg-brand-navy text-white border-brand-navy'
                                      : 'bg-brand-offwhite text-brand-navy border-brand-navy/15 hover:border-brand-navy/40'
                                  }`}
                                >
                                  {subj}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {trackCourses.length > 0 && (
                        <div className="space-y-2">
                          <span className="block text-xs font-semibold text-brand-navy">
                            {activeTrack} Courses to Unlock Under This Package
                          </span>
                          <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                            {trackCourses.map((c) => {
                              const active = selectedCourseIds.includes(c.id);
                              const cat = getCourseCategory(c);
                              return (
                                <label
                                  key={c.id}
                                  className="flex items-center gap-2.5 p-2 rounded-lg border border-brand-navy/10 bg-brand-offwhite text-xs cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={active}
                                    onChange={() => toggleCourse(c.id)}
                                    className="w-4 h-4 accent-brand-navy"
                                  />
                                  <span className="font-medium text-brand-navy truncate">{c.title}</span>
                                  <span className="text-brand-navy/55 ml-auto shrink-0">
                                    {cat === 'core' ? 'Core' : c.shsProgramme ? `${c.shsProgramme} Elective` : 'Elective'}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div className="space-y-2">
                        <span className="block text-xs font-semibold text-brand-navy">Payment Network / Channel</span>
                        <div className="grid grid-cols-2 gap-2">
                          {PAYMENT_METHODS.map((method) => (
                            <button
                              key={method}
                              type="button"
                              onClick={() => setPaymentMethod(method)}
                              className={`px-3 py-2.5 rounded-lg border text-xs font-semibold transition-colors ${
                                paymentMethod === method
                                  ? 'border-brand-gold bg-brand-offwhite text-brand-navy'
                                  : 'border-brand-navy/15 text-brand-navy/70 hover:text-brand-navy'
                              }`}
                            >
                              {method}
                            </button>
                          ))}
                        </div>
                      </div>

                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">
                          {paymentMethod === 'Card / Bank Transfer'
                            ? 'Payer Phone / Transfer Reference'
                            : `${paymentMethod} Wallet Number (Prompt will be sent here)`}
                        </span>
                        <input
                          required
                          type="tel"
                          value={payerPhone}
                          onChange={(e) => setPayerPhone(e.target.value)}
                          placeholder="e.g. 055 123 4567"
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm tabular-nums"
                        />
                      </label>

                      <button
                        type="submit"
                        className="w-full bg-brand-navy hover:bg-brand-gold text-white py-3 rounded-lg text-sm font-semibold transition-colors flex items-center justify-center gap-2"
                      >
                        <Smartphone className="w-4 h-4" />
                        Send Payment Prompt · GHS {selectedPkg.priceGhs}
                      </button>
                    </form>
                  )}

                  {step === 'prompt_sent' && (
                    <div className="space-y-5">
                      <div className="p-5 rounded-xl bg-brand-offwhite border border-brand-gold/50 space-y-3">
                        <div className="flex items-start gap-3">
                          <PhoneCall className="w-5 h-5 text-brand-gold shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <p className="text-xs font-bold uppercase tracking-wider text-brand-gold">
                              Payment Prompt Sent
                            </p>
                            <h3 className="font-serif text-lg font-bold text-brand-navy">
                              Check {payerPhone} ({paymentMethod})
                            </h3>
                          </div>
                        </div>
                        <p className="text-xs text-brand-navy/80 leading-relaxed">
                          A payment authorization prompt for{' '}
                          <strong className="tabular-nums">GHS {selectedPkg.priceGhs}.00</strong> ({selectedPkg.name} ·{' '}
                          {activeTrack}) has been initiated for <strong>By His Grace (B.H.G) Education Consult</strong>{' '}
                          (Official Merchant Lines:{' '}
                          <span className="font-semibold tabular-nums">0205103678 / 0555284520</span>). Approve the prompt
                          on your handset using your PIN, then click confirm below.
                        </p>
                        <div className="pt-2 border-t border-brand-navy/10 text-xs font-mono text-brand-navy/75 tabular-nums">
                          Prompt Reference: {generatedPromptCode}
                        </div>
                      </div>

                      <label className="block space-y-1.5">
                        <span className="text-xs font-semibold text-brand-navy">
                          SMS Transaction ID (Optional — if paying directly via 0205103678 / 0555284520)
                        </span>
                        <input
                          type="text"
                          value={customRef}
                          onChange={(e) => setCustomRef(e.target.value)}
                          placeholder={`Leave blank to use ${generatedPromptCode}`}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 text-sm"
                        />
                      </label>

                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={handleConfirmAuthorized}
                          disabled={submitting}
                          className="flex-1 bg-brand-navy hover:bg-brand-gold text-white py-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                        >
                          {submitting ? 'Confirming Payment...' : 'Confirm Payment Authorized'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setStep('configure')}
                          disabled={submitting}
                          className="px-4 py-3 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy"
                        >
                          Edit Number
                        </button>
                      </div>
                    </div>
                  )}

                  {step === 'confirmed' && completedPayment && (
                    <div className="space-y-5 text-center py-3">
                      <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                      <div className="space-y-1">
                        <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
                          Payment Recorded
                        </p>
                        <h3 className="font-serif text-2xl font-bold text-brand-navy">
                          GHS {completedPayment.priceGhs} / month Submitted
                        </h3>
                      </div>

                      <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-left text-xs space-y-2">
                        <div className="flex justify-between">
                          <span className="text-brand-navy/60">Transaction Reference</span>
                          <span className="font-mono font-semibold text-brand-navy tabular-nums">
                            {completedPayment.transactionRef}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-brand-navy/60">Package</span>
                          <span className="font-semibold text-brand-navy">{completedPayment.packageName}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-brand-navy/60">Channel</span>
                          <span className="font-semibold text-brand-navy">
                            {completedPayment.paymentMethod} ({completedPayment.payerPhone})
                          </span>
                        </div>
                        {completedPayment.selectedElectives.length > 0 && (
                          <div className="pt-1 border-t border-brand-navy/10">
                            <span className="text-brand-navy/60 block mb-0.5">Selected Electives:</span>
                            <span className="font-medium text-brand-navy">
                              {completedPayment.selectedElectives.join(', ')}
                            </span>
                          </div>
                        )}
                      </div>

                      <p className="text-xs text-brand-navy/70 leading-relaxed">
                        Your payment prompt confirmation has been sent to B.H.G Administration. Your selected{' '}
                        {activeTrack} subjects will unlock automatically as soon as Administration approves the payment.
                      </p>

                      <div className="flex flex-wrap justify-center gap-3">
                        <Link
                          to="/portal"
                          onClick={() => setSelectedPkg(null)}
                          className="bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
                        >
                          Open Student Portal
                        </Link>
                        <button
                          type="button"
                          onClick={() => setSelectedPkg(null)}
                          className="border border-brand-navy/20 text-brand-navy px-5 py-2.5 rounded-lg text-xs font-semibold"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

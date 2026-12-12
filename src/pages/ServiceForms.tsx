import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, CheckCircle2, ChevronRight, Clock, GraduationCap, ShieldCheck, Video } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { AdmissionRequest } from '../types/lms';
import { LogoIcon } from '../components/Layout';
import { DateOfBirthField } from '../components/DateOfBirthField';

const SubmissionSuccess: React.FC<{ admission: AdmissionRequest }> = ({ admission }) => (
  <div className="text-center py-12 px-8 bg-white rounded-2xl border border-brand-gold/40 gold-shadow max-w-2xl mx-auto">
    <div className="flex items-center justify-center gap-3 mb-6">
      <LogoIcon className="w-16 h-16 rounded-xl p-1" />
      <div className="w-12 h-12 bg-brand-gold text-white rounded-full flex items-center justify-center">
        <CheckCircle2 className="w-6 h-6" />
      </div>
    </div>
    <p className="text-xs font-mono font-semibold text-brand-gold mb-2 tabular-nums">
      Reference: {admission.referenceCode}
    </p>
    <h3 className="font-serif text-3xl font-bold text-brand-navy mb-4">Application Received</h3>
    <p className="text-brand-navy/75 text-base leading-relaxed max-w-lg mx-auto">
      Thank you, <span className="font-semibold text-brand-navy">{admission.applicantName}</span>. Your application has
      been recorded in our admissions queue and is currently under review by B.H.G Education Consult.
    </p>
    <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
      <Link
        to="/portal"
        className="bg-brand-navy text-white px-6 py-3 rounded-lg font-semibold text-sm hover:bg-brand-gold transition-colors"
      >
        Track in Student Portal
      </Link>
      <Link
        to="/courses"
        className="border border-brand-navy/25 text-brand-navy px-6 py-3 rounded-lg font-semibold text-sm hover:border-brand-navy transition-colors"
      >
        Browse Online Courses
      </Link>
    </div>
  </div>
);

export const BECERegistrationPage: React.FC = () => {
  const { user } = useAuth();
  const [submitted, setSubmitted] = useState<AdmissionRequest | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [applicantName, setApplicantName] = useState(user?.name || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [dateOfBirth, setDateOfBirth] = useState(user?.dateOfBirth || '');
  const [gender, setGender] = useState('');

  useEffect(() => {
    if (!user) return;
    setApplicantName((prev) => prev || user.name || '');
    setContactEmail((prev) => prev || user.email || '');
    if (user.phone) setContactPhone((prev) => prev || user.phone || '');
    if (user.dateOfBirth) setDateOfBirth((prev) => prev || user.dateOfBirth || '');
  }, [user?.id, user?.name, user?.email, user?.phone, user?.dateOfBirth]);
  const [schoolName, setSchoolName] = useState('');
  const [gradeLevel, setGradeLevel] = useState('Candidate / Private');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([
    'English Language',
    'Mathematics',
    'Integrated Science',
    'Social Studies',
  ]);

  const subjects = [
    'English Language',
    'Mathematics',
    'Integrated Science',
    'Social Studies',
    'RME (Religious and Moral Education)',
    'French',
    'Ga',
    'Asante Twi',
    'Career Technology',
    'Creative Arts and Design',
    'Computing',
    'Arabic',
  ];

  const toggleSubject = (sub: string) => {
    setSelectedSubjects((prev) => (prev.includes(sub) ? prev.filter((s) => s !== sub) : [...prev, sub]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!dateOfBirth) {
      setError('Please select your complete date of birth (Day, Month, and Year).');
      return;
    }
    if (selectedSubjects.length === 0) {
      setError('Please select at least one examination subject.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.submitAdmission({
        type: 'bece',
        applicantName,
        contactEmail,
        contactPhone,
        dateOfBirth,
        gender,
        schoolName,
        gradeLevel,
        subjects: selectedSubjects,
      });
      setSubmitted(res.admission);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pt-28 pb-20 px-6 min-h-screen luxury-gradient">
      <div className="max-w-5xl mx-auto">
        {submitted ? (
          <SubmissionSuccess admission={submitted} />
        ) : (
          <div className="grid lg:grid-cols-12 gap-12">
            <div className="lg:col-span-4 space-y-6">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-brand-gold hover:text-brand-navy transition-colors font-semibold text-xs"
              >
                <ChevronRight className="w-4 h-4 rotate-180" /> Back to Home
              </Link>
              <div className="flex items-center gap-3.5 pt-1">
                <LogoIcon className="w-14 h-14 rounded-xl p-1" />
                <h1 className="font-serif text-4xl font-bold text-brand-navy leading-tight">
                  BECE Private Registration
                </h1>
              </div>
              <div className="bg-brand-navy p-6 rounded-xl text-white space-y-3">
                <h4 className="font-semibold text-brand-gold text-sm">Candidate Verification Notice</h4>
                <p className="text-white/75 text-sm leading-relaxed">
                  Ensure all personal details, contact information, and subject selections match your official birth
                  record before submitting.
                </p>
              </div>
            </div>

            <div className="lg:col-span-8">
              <div className="bg-white p-8 md:p-10 rounded-2xl border border-brand-navy/10 gold-shadow">
                <form onSubmit={handleSubmit} className="space-y-6">
                  {error && (
                    <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
                  )}

                  <div className="grid md:grid-cols-2 gap-6">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Candidate Full Name</span>
                      <input
                        required
                        type="text"
                        value={applicantName}
                        onChange={(e) => setApplicantName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder="Enter Full Name"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Gender</span>
                      <select
                        required
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                      >
                        <option value="">Select Gender</option>
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                      </select>
                    </label>
                  </div>

                  <DateOfBirthField
                    required
                    label="Candidate Date of Birth (Day, Month & Year)"
                    value={dateOfBirth}
                    onChange={setDateOfBirth}
                    helperText="Must match the candidate's official birth certificate (Day, Month, and Year)."
                  />

                  <div className="grid md:grid-cols-2 gap-6">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Contact Email</span>
                      <input
                        required
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder="candidate@example.com"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Phone / WhatsApp Number</span>
                      <input
                        required
                        type="tel"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder="e.g. 0205103678"
                      />
                    </label>
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Previous / Current School</span>
                      <input
                        required
                        type="text"
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder="School Name"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Candidate Level</span>
                      <select
                        required
                        value={gradeLevel}
                        onChange={(e) => setGradeLevel(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                      >
                        <option value="Candidate / Private">Candidate / Private</option>
                        <option value="JHS 3">JHS 3</option>
                        <option value="JHS 2">JHS 2</option>
                      </select>
                    </label>
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-brand-navy">Subject Selection Checklist</span>
                      <span className="text-xs text-brand-gold font-medium tabular-nums">
                        {selectedSubjects.length} selected
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {subjects.map((sub) => (
                        <label
                          key={sub}
                          className="flex items-center gap-3 p-3 rounded-lg border border-brand-navy/10 hover:border-brand-gold/50 cursor-pointer text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={selectedSubjects.includes(sub)}
                            onChange={() => toggleSubject(sub)}
                            className="w-4 h-4 accent-brand-gold"
                          />
                          <span className="text-brand-navy/85">{sub}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-brand-navy hover:bg-brand-gold text-white py-3.5 rounded-lg font-semibold text-sm transition-colors disabled:opacity-60"
                  >
                    {submitting ? 'Submitting Application...' : 'Submit BECE Application'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const GHANA_REGIONS = [
  'Greater Accra Region',
  'Ashanti Region',
  'Central Region',
  'Eastern Region',
  'Western Region',
  'Western North Region',
  'Volta Region',
  'Oti Region',
  'Northern Region',
  'Savannah Region',
  'North East Region',
  'Upper East Region',
  'Upper West Region',
  'Bono Region',
  'Bono East Region',
  'Ahafo Region',
] as const;

export const HomeTuitionPage: React.FC = () => {
  const { user } = useAuth();
  const [submitted, setSubmitted] = useState<AdmissionRequest | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [applicantName, setApplicantName] = useState(user?.name || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [dateOfBirth, setDateOfBirth] = useState(user?.dateOfBirth || '');
  const [gender, setGender] = useState('male');

  useEffect(() => {
    if (!user) return;
    setApplicantName((prev) => prev || user.name || '');
    setContactEmail((prev) => prev || user.email || '');
    if (user.phone) setContactPhone((prev) => prev || user.phone || '');
    if (user.dateOfBirth) setDateOfBirth((prev) => prev || user.dateOfBirth || '');
  }, [user?.id, user?.name, user?.email, user?.phone, user?.dateOfBirth]);
  const [teacherGenderPreference, setTeacherGenderPreference] = useState('none');
  const [region, setRegion] = useState<string>(GHANA_REGIONS[0]);
  const [location, setLocation] = useState('');
  const [subjectCount, setSubjectCount] = useState(2);
  const [notes, setNotes] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!dateOfBirth) {
      setError("Please select the student's complete date of birth (Day, Month, and Year).");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.submitAdmission({
        type: 'home-tuition',
        applicantName,
        contactEmail,
        contactPhone,
        dateOfBirth,
        gender,
        teacherGenderPreference,
        location: `${location.trim()}, ${region}`,
        subjectCount,
        notes,
      });
      setSubmitted(res.admission);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pt-28 pb-20 px-6 min-h-screen luxury-gradient">
      <div className="max-w-5xl mx-auto">
        {submitted ? (
          <SubmissionSuccess admission={submitted} />
        ) : (
          <div className="grid lg:grid-cols-12 gap-12">
            <div className="lg:col-span-4 space-y-6">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-brand-gold hover:text-brand-navy transition-colors font-semibold text-xs"
              >
                <ChevronRight className="w-4 h-4 rotate-180" /> Back to Home
              </Link>
              <div className="flex items-center gap-3.5 pt-1">
                <LogoIcon className="w-14 h-14 rounded-xl p-1" />
                <h1 className="font-serif text-4xl font-bold text-brand-navy leading-tight">
                  Personalized Home Tuition
                </h1>
              </div>
              <div className="space-y-5 pt-2">
                {[
                  {
                    icon: ShieldCheck,
                    title: 'Rigorous Vetting',
                    desc: 'Every tutor undergoes background checks and academic quality audits.',
                  },
                  {
                    icon: Award,
                    title: 'Personalized Match',
                    desc: 'We match tutors based on subject specialization and student pace.',
                  },
                  {
                    icon: GraduationCap,
                    title: 'Weekly Progress Audits',
                    desc: 'Combine in-person guidance with our online quiz and portal tracking.',
                  },
                ].map((item) => (
                  <div key={item.title} className="flex gap-3.5 items-start">
                    <item.icon className="w-5 h-5 text-brand-gold shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-semibold text-brand-navy text-sm">{item.title}</h4>
                      <p className="text-sm text-brand-navy/65">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-8">
              <div className="bg-white p-8 md:p-10 rounded-2xl border border-brand-navy/10 gold-shadow">
                <form onSubmit={handleSubmit} className="space-y-6">
                  {error && (
                    <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
                  )}

                  <div className="grid md:grid-cols-2 gap-6">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Student’s Full Name</span>
                      <input
                        required
                        type="text"
                        value={applicantName}
                        onChange={(e) => setApplicantName(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder="Student's Full Name"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Parent / Guardian Phone</span>
                      <input
                        required
                        type="tel"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder="e.g. 0555284520"
                      />
                    </label>
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Parent Email</span>
                      <input
                        required
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder="parent@example.com"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Student’s Gender</span>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                      >
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                      </select>
                    </label>
                  </div>

                  <DateOfBirthField
                    required
                    label="Student’s Date of Birth (Day, Month & Year)"
                    value={dateOfBirth}
                    onChange={setDateOfBirth}
                  />

                  <div className="grid md:grid-cols-2 gap-6">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Region (Nationwide — Ghana)</span>
                      <select
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                      >
                        {GHANA_REGIONS.map((reg) => (
                          <option key={reg} value={reg}>
                            {reg}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">City / Town / Area</span>
                      <input
                        required
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                        placeholder="e.g. Kumasi, Tamale, Takoradi, Cape Coast, Accra"
                      />
                    </label>
                  </div>

                  <div className="grid md:grid-cols-2 gap-6">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Tutor Preference</span>
                      <select
                        value={teacherGenderPreference}
                        onChange={(e) => setTeacherGenderPreference(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                      >
                        <option value="none">No Preference</option>
                        <option value="male">Male Teacher</option>
                        <option value="female">Female Teacher</option>
                      </select>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-semibold text-brand-navy">Number of Subjects</span>
                      <input
                        required
                        type="number"
                        min={1}
                        max={10}
                        value={subjectCount}
                        onChange={(e) => setSubjectCount(Number(e.target.value))}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm tabular-nums"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">Subjects & Learning Goals</span>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm resize-none"
                      placeholder="Specify subjects (e.g. Mathematics, Integrated Science), class level, and preferred days."
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-brand-navy hover:bg-brand-gold text-white py-3.5 rounded-lg font-semibold text-sm transition-colors disabled:opacity-60"
                  >
                    {submitting ? 'Submitting Request...' : 'Submit Home Tuition Request'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const OnlineTuitionPage: React.FC = () => {
  const { user } = useAuth();
  const [submitted, setSubmitted] = useState<AdmissionRequest | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [applicantName, setApplicantName] = useState(user?.name || '');
  const [contactEmail, setContactEmail] = useState(user?.email || '');
  const [contactPhone, setContactPhone] = useState(user?.phone || '');
  const [dateOfBirth, setDateOfBirth] = useState(user?.dateOfBirth || '');
  const [gender, setGender] = useState('');
  const [gradeLevel, setGradeLevel] = useState('');
  const [schoolName, setSchoolName] = useState('');

  useEffect(() => {
    if (!user) return;
    setApplicantName((prev) => prev || user.name || '');
    setContactEmail((prev) => prev || user.email || '');
    if (user.phone) setContactPhone((prev) => prev || user.phone || '');
    if (user.dateOfBirth) setDateOfBirth((prev) => prev || user.dateOfBirth || '');
  }, [user?.id, user?.name, user?.email, user?.phone, user?.dateOfBirth]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!dateOfBirth) {
      setError("Please select the student's complete date of birth (Day, Month, and Year).");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.submitAdmission({
        type: 'online-tuition',
        applicantName,
        contactEmail,
        contactPhone,
        dateOfBirth,
        gender,
        gradeLevel,
        schoolName,
      });
      setSubmitted(res.admission);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit online admission.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pt-28 pb-20 px-6 min-h-screen luxury-gradient">
      <div className="max-w-6xl mx-auto">
        <div className="max-w-3xl mb-14 space-y-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-brand-gold hover:text-brand-navy transition-colors font-semibold text-xs"
          >
            <ChevronRight className="w-4 h-4 rotate-180" /> Back to Home
          </Link>
          <div className="flex items-center gap-4 pt-1">
            <LogoIcon className="w-16 h-16 rounded-xl p-1" />
            <h1 className="font-serif text-4xl md:text-5xl font-bold text-brand-navy">
              Online Virtual Academy Admission
            </h1>
          </div>
          <p className="text-brand-navy/70 text-base">
            Join live interactive whiteboard sessions or start immediately inside our self-paced online courses.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-14">
          {[
            {
              icon: Video,
              title: 'Interactive Whiteboard',
              desc: 'Live drawing, diagrams, and real-time tutor Q&A.',
            },
            {
              icon: GraduationCap,
              title: 'Primary, JHS & SHS',
              desc: 'Comprehensive GES, BECE, and WASSCE tracks.',
            },
            {
              icon: Clock,
              title: 'Flexible Schedule',
              desc: 'Evening and weekend cohorts fit around school hours.',
            },
            {
              icon: CheckCircle2,
              title: 'Replays & Quizzes',
              desc: 'Rewatch recorded clinics and verify mastery with tests.',
            },
          ].map((feature) => (
            <div key={feature.title} className="p-6 bg-white rounded-xl border border-brand-navy/10">
              <feature.icon className="w-5 h-5 text-brand-gold mb-3" />
              <h4 className="font-serif font-bold text-lg text-brand-navy mb-1.5">{feature.title}</h4>
              <p className="text-brand-navy/65 text-sm leading-relaxed">{feature.desc}</p>
            </div>
          ))}
        </div>

        <div className="max-w-3xl mx-auto">
          {submitted ? (
            <SubmissionSuccess admission={submitted} />
          ) : (
            <div className="bg-white p-8 md:p-10 rounded-2xl border border-brand-navy/10 gold-shadow">
              <div className="mb-8">
                <h3 className="font-serif text-2xl font-bold text-brand-navy mb-1">Online Tuition Application</h3>
                <p className="text-sm text-brand-navy/65">
                  Apply for cohort placement or head straight to our{' '}
                  <Link to="/courses" className="text-brand-gold font-semibold hover:underline">
                    Course Catalog
                  </Link>
                  .
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                {error && (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">{error}</div>
                )}

                <div className="grid md:grid-cols-2 gap-6">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">Student Full Name</span>
                    <input
                      required
                      type="text"
                      value={applicantName}
                      onChange={(e) => setApplicantName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="Student's Name"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">Email Address</span>
                    <input
                      required
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="student@example.com"
                    />
                  </label>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">Gender</span>
                    <select
                      required
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white"
                    >
                      <option value="">Select Gender</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">Current Class / Grade Level</span>
                    <input
                      required
                      type="text"
                      value={gradeLevel}
                      onChange={(e) => setGradeLevel(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="e.g. JHS 2, SHS 1"
                    />
                  </label>
                </div>

                <DateOfBirthField
                  required
                  label="Student Date of Birth (Day, Month & Year)"
                  value={dateOfBirth}
                  onChange={setDateOfBirth}
                />

                <div className="grid md:grid-cols-2 gap-6">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">Current School</span>
                    <input
                      required
                      type="text"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="School Name"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs font-semibold text-brand-navy">WhatsApp Number</span>
                    <input
                      required
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="Contact number"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-brand-navy hover:bg-brand-gold text-white py-3.5 rounded-lg font-semibold text-sm transition-colors disabled:opacity-60"
                >
                  {submitting ? 'Submitting Application...' : 'Submit Online Admission Application'}
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

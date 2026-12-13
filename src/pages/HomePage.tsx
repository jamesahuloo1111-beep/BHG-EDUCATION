import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Award, BookOpen, ChevronRight, GraduationCap, Home as HomeIcon, Mail, Phone, ShieldCheck, Video } from 'lucide-react';
import { api } from '../lib/api';
import { MEDIA_ASSETS } from '../lib/media';
import type { BirthdayFeedPayload, Course } from '../types/lms';
import { CourseCoverVisual } from '../components/CourseCoverVisual';
import { LogoIcon } from '../components/Layout';
import { BirthdayCelebrationBanner } from '../components/birthdays/BirthdayCelebrationBanner';
import { UpcomingBirthdaysSection } from '../components/birthdays/UpcomingBirthdaysSection';
import { SectionErrorBoundary } from '../components/ErrorBoundary';

export const HomePage: React.FC = () => {
  const [featuredCourses, setFeaturedCourses] = useState<Course[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [coursesError, setCoursesError] = useState('');
  const [coursesReloadKey, setCoursesReloadKey] = useState(0);
  const [birthdayFeed, setBirthdayFeed] = useState<BirthdayFeedPayload | null>(null);

  const loadBirthdayFeed = async () => {
    try {
      const feed = await api.getBirthdayFeed();
      setBirthdayFeed(feed);
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    void loadBirthdayFeed();
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingCourses(true);
    setCoursesError('');
    api
      .getCourses()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.courses) ? res.courses : [];
        const filtered = list.filter(
          (c) =>
            c.id !== 'bece-integrated-science' &&
            !(c.title || '').toLowerCase().includes('integrated science & lab foundations') &&
            !(c.title || '').toLowerCase().includes('integrated science and lab foundations')
        );
        const beceMath = filtered.find((c) => c.id === 'bece-core-math');
        const others = filtered.filter((c) => c.id !== 'bece-core-math');
        const ordered = beceMath ? [beceMath, ...others] : filtered;
        setFeaturedCourses(ordered.slice(0, 3));
      })
      .catch((err) => {
        if (active) {
          setFeaturedCourses([]);
          setCoursesError(err instanceof Error ? err.message : 'Unable to load courses right now.');
        }
      })
      .finally(() => {
        if (active) setLoadingCourses(false);
      });
    return () => {
      active = false;
    };
  }, [coursesReloadKey]);

  return (
    <div className="pt-18">
      {/* Automatic Birthday Celebration Banner (shown only on active birthdays) */}
      {birthdayFeed?.settings?.enabled && Array.isArray(birthdayFeed?.celebrantsToday) && birthdayFeed.celebrantsToday.length > 0 && (
        <div className="bg-brand-offwhite pt-6 px-6">
          <div className="max-w-7xl mx-auto">
            <SectionErrorBoundary sectionName="Birthday Celebration Banner" silent>
              <BirthdayCelebrationBanner feed={birthdayFeed} onRefreshFeed={loadBirthdayFeed} />
            </SectionErrorBoundary>
          </div>
        </div>
      )}

      {/* Split Hero Section */}
      <section className="luxury-gradient border-b border-brand-navy/10">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-24">
          <div className="grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-8">
              <div className="flex items-center gap-4">
                <LogoIcon className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl p-1 shadow-sm" />
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-brand-gold">
                  By His Grace Education Consult · Nationwide Across Ghana
                </p>
              </div>

              <h1
                className="font-serif font-bold text-brand-navy leading-[1.1] tracking-tight"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)' }}
              >
                Student Enrollment &amp; Structured Academic Tuition
              </h1>

              <p className="text-base md:text-lg text-brand-navy/75 leading-relaxed max-w-xl">
                Enroll scholars nationwide across Upper Primary (Basic 4–6), JHS / BECE, and SHS / WASSCE—combining
                BECE private registration, vetted one-on-one home tutors across all 16 regions of Ghana, and live
                interactive online tuition.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <a
                  href="#services"
                  className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-7 py-3.5 rounded-lg font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  Apply for Enrollment <ChevronRight className="w-4 h-4" />
                </a>
                <Link
                  to="/login?tab=student"
                  className="inline-flex items-center gap-2 border border-brand-navy/25 hover:border-brand-navy text-brand-navy px-6 py-3.5 rounded-lg font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  Student &amp; Teacher Portal
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-72 sm:h-96 lg:h-full min-h-[340px] rounded-2xl overflow-hidden border border-brand-gold/30 gold-shadow bg-brand-navy/10">
                <img
                  src={MEDIA_ASSETS.heroCampus}
                  alt="B.H.G Education Consult quiet study hall with sunlit windows and navy bookshelves"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-brand-navy/70 via-brand-navy/10 to-transparent" />
                <div className="absolute bottom-6 left-6 right-6 text-white">
                  <p className="text-xs text-brand-gold-light font-medium">
                    Upper Primary · JHS / BECE · SHS / WASSCE
                  </p>
                  <p className="font-serif text-xl font-semibold mt-1">
                    Admissions open for online classes, home tuition, and BECE preparation
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column General Information Strip */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mt-14 pt-10 border-t border-brand-navy/10">
            {[
              {
                title: 'Three Academic Tracks',
                desc: 'GES & WAEC-aligned tuition for Upper Primary (Basic 4–6), JHS / BECE, and SHS / WASSCE programmes.',
              },
              {
                title: 'Flexible Enrollment Options',
                desc: 'Apply nationwide across Ghana for BECE Private Registration, one-on-one home tuition, or live virtual admission.',
              },
              {
                title: 'Online Monthly Tuition Plans',
                desc: 'Clear GHS 400–GHS 700 monthly packages covering Core and Elective subjects via Mobile Money.',
              },
              {
                title: 'Portal-Gated Class Routines',
                desc: 'Full weekly study timetables, Virtual Classroom schedules, and lesson materials unlock once you sign into your portal.',
              },
            ].map((item) => (
              <div key={item.title} className="space-y-1.5">
                <h3 className="text-sm font-semibold text-brand-navy">{item.title}</h3>
                <p className="text-sm text-brand-navy/65 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Core Enrollment & Admissions Services */}
      <section id="services" className="py-20 px-6 bg-white border-b border-brand-navy/10">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
                Admissions &amp; Enrollment
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
                Enroll with B.H.G Education Consult
              </h2>
              <p className="text-brand-navy/70 text-sm md:text-base">
                Choose the programme that fits your child’s academic needs and submit an enrollment application directly online.
              </p>
            </div>
            <Link
              to="/packages"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-navy hover:text-brand-gold transition-colors whitespace-nowrap shrink-0"
            >
              View Tuition Packages <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                num: '01.',
                path: '/service/bece',
                icon: BookOpen,
                title: 'BECE Private Registration',
                desc: 'Seamless candidate registration, subject verification, and intensive exam preparation for private and school candidates.',
                cta: 'Begin BECE Application',
              },
              {
                num: '02.',
                path: '/service/home-tuition',
                icon: HomeIcon,
                title: 'Personalized Home Tuition',
                desc: 'Carefully matched one-on-one private tutors nationwide across all 16 regions of Ghana, tailored to your child’s academic goals and pace.',
                cta: 'Request a Home Tutor',
              },
              {
                num: '03.',
                path: '/service/online-tuition',
                icon: Video,
                title: 'Online Virtual Admission',
                desc: 'Enroll in interactive curriculum modules, live virtual whiteboard classes, and recorded revision sessions from home.',
                cta: 'Apply for Online Classes',
              },
            ].map((service) => (
              <Link
                key={service.path}
                to={service.path}
                className="group bg-brand-offwhite rounded-xl p-8 border border-brand-navy/10 hover:border-brand-gold transition-colors flex flex-col"
              >
                <div className="flex items-center justify-between mb-6">
                  <span className="font-mono text-sm font-semibold text-brand-gold tabular-nums">
                    {service.num}
                  </span>
                  <service.icon className="w-5 h-5 text-brand-navy/70 group-hover:text-brand-gold transition-colors" />
                </div>
                <h3 className="font-serif text-2xl font-bold text-brand-navy mb-3">{service.title}</h3>
                <p className="text-sm text-brand-navy/70 leading-relaxed flex-grow mb-8">{service.desc}</p>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-navy group-hover:text-brand-gold transition-colors">
                  {service.cta} <ChevronRight className="w-4 h-4" />
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Online Courses */}
      <section className="py-20 px-6 bg-brand-offwhite border-b border-brand-navy/10">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
                Academic Curriculum Overview
              </p>
              <h2 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
                Featured Curriculum Courses
              </h2>
              <p className="text-brand-navy/70 text-sm md:text-base">
                Preview key syllabus tracks before registering. Complete weekly class schedules and subject lessons unlock inside your portal after sign-in.
              </p>
            </div>
            <Link
              to="/courses"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-navy hover:text-brand-gold transition-colors whitespace-nowrap shrink-0"
            >
              View All Courses <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {loadingCourses ? (
            <div className="grid md:grid-cols-3 gap-8">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="rounded-xl border border-brand-navy/10 bg-white overflow-hidden animate-pulse">
                  <div className="aspect-[4/3] bg-brand-navy/10" />
                  <div className="p-6 space-y-3">
                    <div className="h-4 w-1/3 bg-brand-navy/10 rounded" />
                    <div className="h-6 w-4/5 bg-brand-navy/10 rounded" />
                    <div className="h-4 w-full bg-brand-navy/10 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : coursesError ? (
            <div className="rounded-xl border border-red-200 bg-white p-8 text-center space-y-3">
              <p className="font-serif text-lg font-bold text-brand-navy">Could not load featured courses</p>
              <p className="text-sm text-brand-navy/70">{coursesError}</p>
              <button
                type="button"
                onClick={() => setCoursesReloadKey((k) => k + 1)}
                className="inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
              >
                Retry Loading Courses
              </button>
            </div>
          ) : featuredCourses.length === 0 ? (
            <div className="rounded-xl border border-brand-navy/10 bg-white p-8 text-center space-y-2">
              <p className="font-serif text-lg font-bold text-brand-navy">Curriculum courses will appear here</p>
              <p className="text-sm text-brand-navy/65">Visit the Courses page to explore all available B.H.G tracks.</p>
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-8">
              {featuredCourses.map((course) => {
                const lessonCount = (course.modules || []).reduce((acc, m) => acc + (m.lessons || []).length, 0);
                return (
                  <Link
                    key={course.id}
                    to={`/courses/${course.id}`}
                    className="group bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold transition-colors overflow-hidden flex flex-col"
                  >
                    <CourseCoverVisual course={course} className="aspect-[4/3]" />
                    <div className="p-6 flex flex-col flex-grow">
                      <div className="flex items-center gap-2 text-xs text-brand-navy/60 mb-2 tabular-nums">
                        <span>{course.level}</span>
                        <span aria-hidden="true">·</span>
                        <span>{course.subject}</span>
                        <span aria-hidden="true">·</span>
                        <span>{lessonCount} Lessons</span>
                      </div>
                      <h3 className="font-serif text-xl font-bold text-brand-navy group-hover:text-brand-gold transition-colors mb-2">
                        {course.title}
                      </h3>
                      <p className="text-sm text-brand-navy/70 leading-relaxed flex-grow mb-5">
                        {course.subtitle}
                      </p>
                      <div className="pt-4 border-t border-brand-navy/10 flex items-center justify-between text-xs font-semibold text-brand-navy">
                        <span>{course.instructorName}</span>
                        <span className="inline-flex items-center gap-1 text-brand-gold">
                          View Syllabus <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          <div className="mt-10 bg-white rounded-xl border border-brand-gold/40 p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
                Online Monthly Tuition Plans · GHS 400 – GHS 700 / month
              </p>
              <p className="font-serif text-xl font-bold text-brand-navy">
                Pay for Core Subjects or Core + 1 to 5 Electives via Mobile Money Prompt
              </p>
            </div>
            <Link
              to="/packages"
              className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              View Packages &amp; Pay <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* About & General Information Section */}
      <section id="about" className="py-20 px-6 bg-white border-b border-brand-navy/10">
        <div className="max-w-7xl mx-auto grid lg:grid-cols-12 gap-14 items-center">
          <div className="lg:col-span-5">
            <div className="relative aspect-[3/4] rounded-2xl overflow-hidden border border-brand-gold/30 bg-brand-navy/5">
              <img
                src={MEDIA_ASSETS.studentPortrait}
                alt="B.H.G scholar in tailored navy academic blazer holding textbooks"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
                General Information &amp; Academic Standards
              </p>
              <h2 className="font-serif text-3xl md:text-5xl font-bold text-brand-navy leading-tight">
                Structured Academic Support Built for Measurable Results
              </h2>
            </div>

            <div className="space-y-4 text-brand-navy/75 text-base leading-relaxed">
              <p>
                By His Grace (B.H.G) Education Consult unites Ghana’s finest subject specialists with a disciplined
                learning environment. Enrolled scholars work through structured modules, submit written problems to
                real tutors, and verify mastery on timed assessments.
              </p>
              <p>
                Whether preparing for BECE Private Registration, requesting a vetted home tutor anywhere in Ghana, or
                joining live classes nationwide, every scholar receives attentive, high-standard mentorship.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-8 pt-4 border-t border-brand-navy/10">
              <div className="flex gap-4 items-start">
                <Award className="w-5 h-5 text-brand-gold shrink-0 mt-1" />
                <div>
                  <h4 className="font-semibold text-brand-navy text-sm">Examiner-Aligned Marking</h4>
                  <p className="text-sm text-brand-navy/65 mt-1">
                    Quizzes and written assignments follow strict WAEC and GES marking schemes.
                  </p>
                </div>
              </div>
              <div className="flex gap-4 items-start">
                <ShieldCheck className="w-5 h-5 text-brand-gold shrink-0 mt-1" />
                <div>
                  <h4 className="font-semibold text-brand-navy text-sm">Vetted Faculty Mentors</h4>
                  <p className="text-sm text-brand-navy/65 mt-1">
                    Every online and home instructor is vetted for subject mastery and pastoral care.
                  </p>
                </div>
              </div>
            </div>

            <div
              itemScope
              itemType="https://schema.org/Person"
              className="bg-brand-offwhite rounded-xl border border-brand-gold/35 p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-gold">
                  Executive Leadership
                </p>
                <p itemProp="name" className="font-serif text-xl font-bold text-brand-navy mt-0.5">
                  James Nii Trebi Ahuloo
                </p>
                <p className="text-xs text-brand-navy/65">
                  <span itemProp="jobTitle">Chief Executive Officer (CEO)</span> ·{' '}
                  <span
                    itemProp="worksFor"
                    itemScope
                    itemType="https://schema.org/EducationalOrganization"
                  >
                    <span itemProp="name">By His Grace (B.H.G) Education Consult</span>
                  </span>
                </p>
              </div>
              <Link
                to="/leadership"
                className="min-h-10 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-navy hover:text-brand-gold transition-colors whitespace-nowrap"
              >
                CEO &amp; Leadership Profile <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Role Portals */}
      <section className="py-20 px-6 bg-brand-offwhite border-b border-brand-navy/10">
        <div className="max-w-7xl mx-auto">
          <div className="max-w-2xl mb-12 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
              Dedicated Platform Access
            </p>
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">
              Portals for Students, Teachers &amp; Administration
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                role: 'Students',
                title: 'Student Learning Portal',
                desc: 'Sign in or register to view your track’s Weekly Academic Routine, live Virtual Classroom sessions, tuition packages, unlocked lessons, and certificates.',
                cta: 'Student Login',
                to: '/login?tab=student',
                icon: GraduationCap,
              },
              {
                role: 'Teachers',
                title: 'Teachers & Faculty Studio',
                desc: 'Dedicated sign-in for verified subject specialists to view their teaching schedule, host live classes, generate questions, and mark assignments.',
                cta: 'Teacher Login',
                to: '/login?tab=teacher',
                icon: BookOpen,
              },
              {
                role: 'Administration',
                title: 'Administration Console',
                desc: 'Verify monthly package payments, unlock student courses within their registered track, configure exam countdowns, and review admissions.',
                cta: 'Administration Login',
                to: '/login?tab=admin',
                icon: ShieldCheck,
              },
            ].map((portal) => (
              <Link
                key={portal.role}
                to={portal.to}
                className="group bg-white rounded-xl p-8 border border-brand-navy/10 hover:border-brand-gold transition-colors flex flex-col"
              >
                <div className="flex items-center justify-between mb-6">
                  <span className="text-xs font-semibold uppercase tracking-widest text-brand-gold">
                    {portal.role}
                  </span>
                  <portal.icon className="w-5 h-5 text-brand-navy/70 group-hover:text-brand-gold transition-colors" />
                </div>
                <h3 className="font-serif text-2xl font-bold text-brand-navy mb-3">{portal.title}</h3>
                <p className="text-sm text-brand-navy/70 leading-relaxed flex-grow mb-8">{portal.desc}</p>
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-navy group-hover:text-brand-gold transition-colors">
                  {portal.cta} <ChevronRight className="w-4 h-4" />
                </span>
              </Link>
            ))}
          </div>

          <div className="mt-10 bg-white rounded-xl border border-brand-gold/40 p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
                Faculty Recruitment &amp; Verification
              </p>
              <h3 className="font-serif text-xl font-bold text-brand-navy">Become a Teacher on BHG</h3>
              <p className="text-xs sm:text-sm text-brand-navy/70">
                Qualified educators can submit credentials, subject specializations, and supporting documents for
                verification by B.H.G Administration.
              </p>
            </div>
            <Link
              to="/become-a-teacher"
              className="min-h-11 inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-6 py-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Apply as a Teacher <ChevronRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Upcoming Community Birthdays */}
      {birthdayFeed?.settings?.enabled && (
        <section className="py-14 px-6 bg-brand-offwhite border-b border-brand-navy/10">
          <div className="max-w-7xl mx-auto">
            <SectionErrorBoundary sectionName="Upcoming Birthdays" silent>
              <UpcomingBirthdaysSection feed={birthdayFeed} />
            </SectionErrorBoundary>
          </div>
        </section>
      )}

      {/* Contact Administration */}
      <section id="contact" className="py-20 px-6 bg-white">
        <div className="max-w-7xl mx-auto">
          <div className="mb-12 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">Connect With Us</p>
            <h2 className="font-serif text-3xl md:text-4xl font-bold text-brand-navy">Contact Administration</h2>
          </div>
          <div className="grid md:grid-cols-2 gap-8">
            <div className="bg-white p-8 rounded-xl border border-brand-navy/10 flex items-center gap-6">
              <div className="w-12 h-12 rounded-lg bg-brand-offwhite border border-brand-gold/30 flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5 text-brand-gold" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-navy/60 mb-1">
                  Call Our Records Office
                </p>
                <p className="text-lg font-serif font-bold text-brand-navy tabular-nums">
                  0205103678 / 0555284520
                </p>
              </div>
            </div>
            <div className="bg-white p-8 rounded-xl border border-brand-navy/10 flex items-center gap-6">
              <div className="w-12 h-12 rounded-lg bg-brand-offwhite border border-brand-gold/30 flex items-center justify-center shrink-0">
                <Mail className="w-5 h-5 text-brand-gold" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-brand-navy/60 mb-1">
                  Official Admissions Email
                </p>
                <p className="text-lg font-serif font-bold text-brand-navy break-all">
                  bhgeduconsult7@gmail.com
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};


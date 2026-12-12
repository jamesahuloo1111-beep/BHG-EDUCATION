import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ChevronRight, Lock, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { getCourseCategory, resolveUserTrack, SHS_PROGRAMMES } from '../lib/packages';
import type { Course, ShsProgramme } from '../types/lms';
import { CourseCoverVisual } from '../components/CourseCoverVisual';

const LEVEL_FILTERS = ['All', 'Upper Primary', 'JHS / BECE', 'SHS / WASSCE'] as const;
const CATEGORY_FILTERS = [
  { id: 'All', label: 'All Subjects' },
  { id: 'core', label: 'Core Subjects' },
  { id: 'elective', label: 'Electives' },
] as const;

export const CoursesPage: React.FC = () => {
  const { user, enrollments } = useAuth();
  const isStudent = user?.role === 'student';
  const lockedTrack = isStudent ? resolveUserTrack(user.gradeLevel) : null;

  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedLevel, setSelectedLevel] = useState<string>(lockedTrack || 'All');
  const [selectedCategory, setSelectedCategory] = useState<'All' | 'core' | 'elective'>('All');
  const [selectedProgramme, setSelectedProgramme] = useState<'All' | ShsProgramme>('All');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (lockedTrack) {
      setSelectedLevel(lockedTrack);
    }
  }, [lockedTrack]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    const effectiveLevel = lockedTrack || selectedLevel;
    api
      .getCourses({
        level: effectiveLevel,
        category: selectedCategory,
        programme:
          effectiveLevel === 'SHS / WASSCE' && selectedCategory !== 'core' ? selectedProgramme : 'All',
        q: searchQuery.trim(),
      })
      .then((res) => {
        if (active) setCourses(Array.isArray(res?.courses) ? res.courses : []);
      })
      .catch((err) => {
        if (active) {
          setCourses([]);
          setLoadError(err instanceof Error ? err.message : 'Unable to load courses right now.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lockedTrack, selectedLevel, selectedCategory, selectedProgramme, searchQuery, user?.id, reloadKey]);

  const enrolledIds = new Set(enrollments.map((e) => e.courseId));
  const activeLevel = lockedTrack || selectedLevel;
  const showShsProgrammes = activeLevel === 'SHS / WASSCE' && selectedCategory !== 'core';

  return (
    <div className="pt-28 pb-20 px-6 min-h-screen bg-brand-offwhite">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 pb-10 border-b border-brand-navy/10">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
              {lockedTrack ? `${lockedTrack} Curriculum · Track Locked` : 'B.H.G Online Curriculum'}
            </p>
            <h1 className="font-serif text-4xl md:text-5xl font-bold text-brand-navy">
              Courses & Exam Tracks
            </h1>
            <p className="text-brand-navy/70 text-base">
              {lockedTrack
                ? `Showing Core and Elective subjects exclusively for your registered ${lockedTrack} track (${user?.gradeLevel}${user?.shsProgramme ? ` · ${user.shsProgramme}` : ''}).`
                : 'Explore Upper Primary, JHS / BECE, and SHS / WAEC (Science, Business & General Arts) Core and Elective courses.'}
            </p>
          </div>

          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-brand-navy/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search subject or topic..."
              aria-label="Search courses"
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-brand-navy/15 rounded-lg text-sm focus:border-brand-navy outline-none"
            />
          </div>
        </div>

        {/* Interactive Level, Core/Elective & SHS Programme Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 py-6">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-brand-navy/10 rounded-lg">
              {LEVEL_FILTERS.map((level) => {
                const isDisabledForStudent = Boolean(lockedTrack && level !== lockedTrack);
                return (
                  <button
                    key={level}
                    type="button"
                    disabled={isDisabledForStudent}
                    onClick={() => {
                      setSelectedLevel(level);
                      if (level !== 'SHS / WASSCE') setSelectedProgramme('All');
                    }}
                    title={
                      isDisabledForStudent
                        ? `Your account is restricted to ${lockedTrack} subjects`
                        : undefined
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      activeLevel === level
                        ? 'bg-brand-navy text-white'
                        : isDisabledForStudent
                          ? 'text-brand-navy/35 cursor-not-allowed'
                          : 'text-brand-navy/70 hover:text-brand-navy hover:bg-brand-offwhite'
                    }`}
                  >
                    {isDisabledForStudent && level !== 'All' && <Lock className="w-3 h-3" />}
                    {level}
                  </button>
                );
              })}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-white border border-brand-navy/10 rounded-lg">
              {CATEGORY_FILTERS.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === cat.id
                      ? 'bg-brand-gold text-white'
                      : 'text-brand-navy/70 hover:text-brand-navy hover:bg-brand-offwhite'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {showShsProgrammes && (
              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-brand-navy/10 rounded-lg">
                {(['All', ...SHS_PROGRAMMES] as const).map((prog) => (
                  <button
                    key={prog}
                    type="button"
                    onClick={() => setSelectedProgramme(prog)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      selectedProgramme === prog
                        ? 'bg-brand-navy text-white'
                        : 'text-brand-navy/70 hover:text-brand-navy hover:bg-brand-offwhite'
                    }`}
                  >
                    {prog === 'All' ? 'All SHS Programmes' : prog}
                  </button>
                ))}
              </div>
            )}
          </div>

          <span className="text-xs text-brand-navy/60 tabular-nums">
            Showing {courses.length} {courses.length === 1 ? 'course' : 'courses'}
          </span>
        </div>

        <div className="mb-8 bg-white rounded-xl border border-brand-gold/40 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-gold">
              Online Monthly Tuition Plans · GHS 400 – GHS 700 / month
            </p>
            <p className="text-sm text-brand-navy/80">
              Choose Core Only or Core + 1 to 5 Electives and send an instant Mobile Money payment prompt to your phone.
            </p>
          </div>
          <Link
            to="/packages"
            className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            Choose Online Plan &amp; Pay <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {loading ? (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 pt-2">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="bg-white rounded-xl border border-brand-navy/10 overflow-hidden animate-pulse">
                <div className="aspect-[4/3] bg-brand-navy/10" />
                <div className="p-6 space-y-3">
                  <div className="h-4 w-1/3 bg-brand-navy/10 rounded" />
                  <div className="h-6 w-3/4 bg-brand-navy/10 rounded" />
                  <div className="h-4 w-full bg-brand-navy/10 rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : loadError ? (
          <div className="bg-white rounded-2xl border border-red-200 p-12 text-center max-w-xl mx-auto mt-6">
            <BookOpen className="w-8 h-8 text-red-500 mx-auto mb-3" />
            <h3 className="font-serif text-2xl font-bold text-brand-navy mb-2">Unable to load courses</h3>
            <p className="text-sm text-brand-navy/70 mb-6">{loadError}</p>
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              className="bg-brand-navy text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-brand-gold transition-colors"
            >
              Try Again
            </button>
          </div>
        ) : courses.length === 0 ? (
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-12 text-center max-w-xl mx-auto mt-6">
            <BookOpen className="w-8 h-8 text-brand-gold mx-auto mb-3" />
            <h3 className="font-serif text-2xl font-bold text-brand-navy mb-2">No matching courses found</h3>
            <p className="text-sm text-brand-navy/65 mb-6">
              Try clearing your search or category filter to see all available subjects.
            </p>
            <button
              type="button"
              onClick={() => {
                if (!lockedTrack) setSelectedLevel('All');
                setSelectedCategory('All');
                setSelectedProgramme('All');
                setSearchQuery('');
              }}
              className="bg-brand-navy text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-brand-gold transition-colors"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8 pt-2">
            {courses.map((course) => {
              const lessonCount = course.modules.reduce((acc, m) => acc + m.lessons.length, 0);
              const enrollment = enrollments.find((e) => e.courseId === course.id);
              const isEnrolled = enrolledIds.has(course.id);
              const category = getCourseCategory(course);
              const progressPct =
                isEnrolled && lessonCount > 0
                  ? Math.round((enrollment!.completedLessonIds.length / lessonCount) * 100)
                  : 0;

              return (
                <div
                  key={course.id}
                  className="group bg-white rounded-xl border border-brand-navy/10 hover:border-brand-gold transition-colors overflow-hidden flex flex-col"
                >
                  <CourseCoverVisual course={course} className="aspect-[4/3]" />
                  <div className="p-6 flex flex-col flex-grow">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-brand-navy/60 mb-2 tabular-nums">
                      <span>{course.level}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-brand-gold">
                        {category === 'core'
                          ? 'Core Subject'
                          : course.shsProgramme
                            ? `Elective (${course.shsProgramme})`
                            : 'Elective'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{course.durationWeeks} Weeks</span>
                    </div>

                    <h2 className="font-serif text-xl font-bold text-brand-navy mb-2">{course.title}</h2>
                    <p className="text-sm text-brand-navy/70 leading-relaxed flex-grow mb-5">{course.subtitle}</p>

                    {isEnrolled && (
                      <div className="mb-4 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-semibold text-brand-navy tabular-nums">
                          <span>Enrolled Progress</span>
                          <span className="text-brand-gold">{progressPct}%</span>
                        </div>
                        <div className="h-1.5 bg-brand-navy/10 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-brand-gold transition-all duration-300"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="pt-4 border-t border-brand-navy/10 flex items-center justify-between gap-4">
                      <span className="text-xs text-brand-navy/65 truncate">{course.instructorName}</span>
                      <Link
                        to={isEnrolled ? `/learn/${course.id}` : `/courses/${course.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy hover:text-brand-gold transition-colors whitespace-nowrap shrink-0"
                      >
                        {isEnrolled ? 'Continue Learning' : 'View Syllabus'} <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

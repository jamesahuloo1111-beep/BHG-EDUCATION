import React, { useState } from 'react';
import { BookOpen, Code2, Compass, FlaskConical, GraduationCap, MonitorPlay } from 'lucide-react';
import { getCourseCoverSrc } from '../lib/media';
import type { Course } from '../types/lms';

interface Props {
  course: Pick<Course, 'title' | 'subject' | 'level' | 'coverKey'>;
  className?: string;
}

export const CourseCoverVisual: React.FC<Props> = ({ course, className = 'aspect-[4/3]' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const src = getCourseCoverSrc(course.coverKey);

  if (src && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-brand-navy/5 ${className}`}>
        <img
          src={src}
          alt={`${course.title} curriculum visual`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-navy/45 via-transparent to-transparent pointer-events-none" />
      </div>
    );
  }

  const Icon =
    course.coverKey === 'math'
      ? Compass
      : course.coverKey === 'science'
        ? FlaskConical
        : course.coverKey === 'computing'
          ? Code2
          : course.coverKey === 'virtual'
            ? MonitorPlay
            : course.coverKey === 'english'
              ? BookOpen
              : GraduationCap;

  const isNavySurface = course.coverKey === 'computing' || course.coverKey === 'virtual';

  return (
    <div
      className={`relative overflow-hidden flex flex-col justify-between p-6 ${
        isNavySurface
          ? 'bg-brand-navy text-white'
          : 'bg-gradient-to-br from-[#F7F3EA] to-[#EAE1CF] text-brand-navy'
      } ${className}`}
    >
      <svg
        aria-hidden="true"
        className="absolute right-0 top-0 h-full w-1/2 opacity-15 pointer-events-none"
        viewBox="0 0 200 200"
        fill="none"
      >
        <circle cx="140" cy="60" r="78" stroke="currentColor" strokeWidth="1" />
        <circle cx="140" cy="60" r="46" stroke="currentColor" strokeWidth="1" strokeDasharray="4 4" />
        <path d="M40 160 L180 20" stroke="currentColor" strokeWidth="1" />
      </svg>

      <div className="relative z-10 flex items-center justify-between">
        <span
          className={`text-xs font-medium tracking-wide ${
            isNavySurface ? 'text-brand-gold-light' : 'text-brand-navy/70'
          }`}
        >
          {course.subject}
        </span>
        <Icon className="w-5 h-5 text-brand-gold shrink-0" />
      </div>

      <div className="relative z-10 pt-6">
        <p
          className={`font-serif text-xl font-semibold leading-snug line-clamp-2 ${
            isNavySurface ? 'text-white' : 'text-brand-navy'
          }`}
        >
          {course.title}
        </p>
        <p className={`mt-1 text-xs ${isNavySurface ? 'text-white/70' : 'text-brand-navy/60'}`}>
          {course.level}
        </p>
      </div>
    </div>
  );
};

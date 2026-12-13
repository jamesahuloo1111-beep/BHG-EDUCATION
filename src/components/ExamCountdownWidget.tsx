import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { ExamDate, LevelTrack } from '../types/lms';

interface Props {
  trackFilter?: LevelTrack;
  compact?: boolean;
}

interface CountdownParts {
  isPast: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

function computeRemaining(targetIso: string, nowMs: number): CountdownParts {
  const targetMs = new Date(targetIso).getTime();
  const diff = targetMs - nowMs;
  if (Number.isNaN(targetMs) || diff <= 0) {
    return { isPast: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { isPast: false, days, hours, minutes, seconds };
}

export const ExamCountdownWidget: React.FC<Props> = ({ trackFilter, compact = false }) => {
  const { user } = useAuth();
  const [examDates, setExamDates] = useState<ExamDate[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getExamDates(trackFilter)
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.examDates) ? res.examDates : [];
        setExamDates(list);
        const nextUpcoming = list.find((e) => new Date(e.examDate).getTime() > Date.now());
        setSelectedId(nextUpcoming?.id || list[0]?.id || '');
      })
      .catch(() => {
        if (active) setExamDates([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [trackFilter]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-brand-navy/10 p-6 animate-pulse space-y-4">
        <div className="h-4 w-32 bg-brand-navy/10 rounded" />
        <div className="h-7 w-2/3 bg-brand-navy/10 rounded" />
        <div className="grid grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 bg-brand-navy/10 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (examDates.length === 0) {
    return null;
  }

  const activeExam = examDates.find((e) => e.id === selectedId) || examDates[0];
  const remaining = computeRemaining(activeExam.examDate, nowMs);
  const isStaff = user?.role === 'admin' || user?.role === 'instructor';
  const formattedDate = new Date(activeExam.examDate).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
  const formattedTime = new Date(activeExam.examDate).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <section
      aria-label="Exam Countdown"
      className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-5 no-print"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-gold flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" /> Exam Countdown
          </p>
          <h3 className={`font-serif font-bold text-brand-navy ${compact ? 'text-xl' : 'text-2xl'}`}>
            {activeExam.title}
          </h3>
          <p className="text-xs text-brand-navy/65 tabular-nums">
            {activeExam.track} · {formattedDate} · {formattedTime}
          </p>
        </div>

        {isStaff && (
          <Link
            to="/admin"
            className="text-xs font-semibold text-brand-navy hover:text-brand-gold transition-colors whitespace-nowrap shrink-0"
          >
            Manage Dates
          </Link>
        )}
      </div>

      {examDates.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {examDates.map((exam) => (
            <button
              key={exam.id}
              type="button"
              onClick={() => setSelectedId(exam.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                exam.id === activeExam.id
                  ? 'bg-brand-navy text-white'
                  : 'bg-brand-offwhite text-brand-navy/70 hover:text-brand-navy'
              }`}
            >
              {exam.track === 'All Tracks' ? exam.title : exam.track}
            </button>
          ))}
        </div>
      )}

      {remaining.isPast ? (
        <div className="p-4 rounded-lg bg-brand-offwhite border border-brand-gold/30 flex items-center gap-3 text-sm text-brand-navy">
          <Clock className="w-4 h-4 text-brand-gold shrink-0" />
          <span>This examination window has commenced. Stay focused and review your study notes.</span>
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: 'Days', value: String(remaining.days) },
            { label: 'Hours', value: String(remaining.hours).padStart(2, '0') },
            { label: 'Mins', value: String(remaining.minutes).padStart(2, '0') },
            { label: 'Secs', value: String(remaining.seconds).padStart(2, '0') },
          ].map((unit) => (
            <div
              key={unit.label}
              className="bg-brand-offwhite border border-brand-navy/10 rounded-lg py-3 px-2 text-center"
            >
              <p className="font-mono text-2xl sm:text-3xl font-bold text-brand-navy tabular-nums leading-none">
                {unit.value}
              </p>
              <p className="text-[11px] font-medium text-brand-navy/60 mt-1.5">{unit.label}</p>
            </div>
          ))}
        </div>
      )}

      {activeExam.notes && <p className="text-xs text-brand-navy/70 leading-relaxed">{activeExam.notes}</p>}
    </section>
  );
};

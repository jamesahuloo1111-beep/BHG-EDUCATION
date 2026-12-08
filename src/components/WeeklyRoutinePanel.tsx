import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, CalendarDays, ChevronRight, Clock, ExternalLink, FileText, HelpCircle, Lock, Video } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { resolveUserTrack } from '../lib/packages';
import type { LevelTrack, RoutineActivityType, RoutineDay, RoutineSlot } from '../types/lms';

const TRACK_TABS: LevelTrack[] = ['Upper Primary', 'JHS / BECE', 'SHS / WASSCE'];
const DAYS_ORDER: RoutineDay[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface WeeklyRoutinePanelProps {
  trackFilter?: LevelTrack;
  compact?: boolean;
}

function getActivityIcon(type: RoutineActivityType) {
  switch (type) {
    case 'Live Whiteboard Class':
      return Video;
    case 'LMS Graded Quiz':
      return HelpCircle;
    case 'LMS Assignment':
      return FileText;
    default:
      return BookOpen;
  }
}

export const WeeklyRoutinePanel: React.FC<WeeklyRoutinePanelProps> = ({ trackFilter, compact = false }) => {
  const { user } = useAuth();
  const isStudent = user?.role === 'student';
  const lockedTrack = isStudent ? resolveUserTrack(user.gradeLevel) : trackFilter || null;

  const [selectedTrack, setSelectedTrack] = useState<LevelTrack>(lockedTrack || 'JHS / BECE');
  const [selectedDay, setSelectedDay] = useState<'All' | RoutineDay>('All');
  const [slots, setSlots] = useState<RoutineSlot[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (lockedTrack) {
      setSelectedTrack(lockedTrack);
    }
  }, [lockedTrack]);

  useEffect(() => {
    if (!user) {
      setSlots([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    api
      .getRoutine(lockedTrack || selectedTrack)
      .then((res) => {
        if (active) setSlots(Array.isArray(res?.routineSlots) ? res.routineSlots : []);
      })
      .catch(() => {
        if (active) setSlots([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lockedTrack, selectedTrack, user?.id]);

  if (!user) {
    return (
      <section
        id="lms-routine"
        className="bg-white rounded-2xl border border-brand-navy/10 p-6 md:p-8 text-center space-y-3 no-print"
      >
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
          Portal Access Required
        </p>
        <h2 className="font-serif text-2xl font-bold text-brand-navy">Weekly Academic &amp; LMS Routine</h2>
        <p className="text-xs text-brand-navy/70 max-w-lg mx-auto">
          Please sign in to your Student or Teacher portal to view your weekly class timetable and Zoom routine.
        </p>
        <div className="pt-1">
          <Link
            to="/login"
            className="inline-flex items-center justify-center bg-brand-navy hover:bg-brand-gold text-white px-5 py-2.5 rounded-lg text-xs font-semibold transition-colors"
          >
            Sign In to Portal
          </Link>
        </div>
      </section>
    );
  }

  const activeTrack = lockedTrack || selectedTrack;

  const visibleSlots = useMemo(() => {
    const byTrack = slots.filter((s) => s.track === activeTrack);
    const byDay = selectedDay === 'All' ? byTrack : byTrack.filter((s) => s.day === selectedDay);
    return [...byDay].sort((a, b) => DAYS_ORDER.indexOf(a.day) - DAYS_ORDER.indexOf(b.day));
  }, [slots, activeTrack, selectedDay]);

  return (
    <section
      id="lms-routine"
      className="bg-white rounded-2xl border border-brand-navy/10 p-6 md:p-8 space-y-6 no-print"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand-navy/10 pb-5">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold flex items-center gap-1.5">
            <CalendarDays className="w-3.5 h-3.5" /> Weekly Academic &amp; LMS Routine
          </p>
          <h2 className="font-serif text-2xl md:text-3xl font-bold text-brand-navy">
            {activeTrack} Weekly Study &amp; LMS Schedule
          </h2>
          <p className="text-xs text-brand-navy/65 max-w-2xl">
            Every weekly routine combines self-paced <strong>LMS Lessons &amp; Slides</strong>,{' '}
            <strong>LMS Graded Quizzes</strong>, <strong>Written Assignments</strong>, and{' '}
            <strong>Live Whiteboard Classes</strong>.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-brand-offwhite border border-brand-navy/10">
          {TRACK_TABS.map((t) => {
            const lockedOut = Boolean(lockedTrack && lockedTrack !== t);
            return (
              <button
                key={t}
                type="button"
                disabled={lockedOut}
                onClick={() => setSelectedTrack(t)}
                title={lockedOut ? `Restricted to your registered ${lockedTrack} track` : undefined}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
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

      {!compact && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(['All', ...DAYS_ORDER] as const).map((day) => (
            <button
              key={day}
              type="button"
              onClick={() => setSelectedDay(day)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                selectedDay === day
                  ? 'bg-brand-gold text-white border-brand-gold'
                  : 'bg-brand-offwhite text-brand-navy/75 border-brand-navy/10 hover:text-brand-navy'
              }`}
            >
              {day}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="h-32 rounded-xl bg-brand-offwhite animate-pulse" />
          ))}
        </div>
      ) : visibleSlots.length === 0 ? (
        <div className="p-8 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center text-sm text-brand-navy/65">
          No LMS or live routine slots scheduled for this selection yet.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleSlots.map((slot) => {
            const Icon = getActivityIcon(slot.activityType);
            const isLive = slot.activityType === 'Live Whiteboard Class';
            return (
              <div
                key={slot.id}
                className="rounded-xl border border-brand-navy/10 bg-brand-offwhite p-5 flex flex-col justify-between gap-4 hover:border-brand-gold transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold uppercase tracking-wider text-brand-navy">{slot.day}</span>
                    <span className="inline-flex items-center gap-1 text-brand-navy/65 tabular-nums">
                      <Clock className="w-3 h-3 text-brand-gold" /> {slot.timeSlot}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs font-semibold text-brand-gold">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{slot.activityType}</span>
                  </div>

                  <div>
                    <p className="text-xs font-semibold text-brand-navy/60">{slot.subject}</p>
                    <h3 className="font-serif text-base font-bold text-brand-navy leading-snug mt-0.5">
                      {slot.title}
                    </h3>
                  </div>
                </div>

                <div className="pt-3 border-t border-brand-navy/10 space-y-2.5">
                  {slot.zoomLink && slot.zoomLink.startsWith('https://') && (
                    <div className="p-2.5 rounded-lg bg-white border border-brand-gold/40 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="font-mono text-brand-navy/75 tabular-nums">
                        <p className="font-sans font-semibold text-brand-navy">Scheduled Zoom Class</p>
                        <p>
                          ID: {slot.zoomMeetingId || 'See Invite'} · Pass: {slot.zoomPasscode || 'See Invite'}
                        </p>
                      </div>
                      <a
                        href={slot.zoomLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 bg-brand-navy hover:bg-brand-gold text-white px-2.5 py-1.5 rounded-md font-semibold transition-colors"
                      >
                        <ExternalLink className="w-3 h-3" /> Join Zoom
                      </a>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-brand-navy/60 truncate">{slot.instructorName}</span>
                    <Link
                      to={slot.lmsPath}
                      className="inline-flex items-center gap-1 font-semibold text-brand-navy hover:text-brand-gold transition-colors whitespace-nowrap shrink-0"
                    >
                      {isLive ? 'Join Live Room' : 'Open in LMS'} <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

import React, { useEffect, useState } from 'react';
import { Cake, CalendarDays, Clock } from 'lucide-react';
import { api } from '../../lib/api';
import type { BirthdayFeedPayload } from '../../types/lms';

interface UpcomingBirthdaysSectionProps {
  feed?: BirthdayFeedPayload | null;
  compact?: boolean;
  hideWhenEmpty?: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const UpcomingBirthdaysSection: React.FC<UpcomingBirthdaysSectionProps> = ({
  feed: externalFeed,
  compact = false,
  hideWhenEmpty = false,
}) => {
  const [internalFeed, setInternalFeed] = useState<BirthdayFeedPayload | null>(null);
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (externalFeed !== undefined) return;
    api
      .getBirthdayFeed()
      .then((res) => setInternalFeed(res))
      .catch(() => {});
  }, [externalFeed]);

  const feed = externalFeed !== undefined ? externalFeed : internalFeed;

  if (!feed || !feed.settings?.enabled) {
    return null;
  }

  const upcoming = Array.isArray(feed.upcomingBirthdays) ? feed.upcomingBirthdays : [];
  if (hideWhenEmpty && upcoming.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Upcoming Birthdays"
      className={`bg-white rounded-2xl border border-brand-navy/10 ${
        compact ? 'p-5 sm:p-6' : 'p-6 sm:p-8'
      } space-y-5`}
    >
      <div className="flex flex-wrap items-end justify-between gap-3 pb-3 border-b border-brand-navy/10">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-offwhite border border-brand-gold/30 flex items-center justify-center shrink-0">
            <Cake className="w-5 h-5 text-brand-gold" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-gold">
              B.H.G Community Calendar · Ghana Time
            </p>
            <h3 className="font-serif text-xl font-bold text-brand-navy">Upcoming Birthdays</h3>
          </div>
        </div>
        <span className="text-xs font-medium text-brand-navy/60 tabular-nums">
          Next {feed.settings.upcomingWindowDays} days
        </span>
      </div>

      {upcoming.length === 0 ? (
        <div className="py-6 px-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center space-y-1">
          <p className="text-sm font-semibold text-brand-navy">
            No upcoming community birthdays in the next {feed.settings.upcomingWindowDays} days.
          </p>
          <p className="text-xs text-brand-navy/65">
            Students and teachers can add their birthday in their portal profile settings to be
            celebrated automatically on their special day.
          </p>
        </div>
      ) : (
        <div
          className={`grid gap-3 ${
            compact ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2 lg:grid-cols-4'
          }`}
        >
          {upcoming.map((item) => {
            const showPhoto = Boolean(item.avatarUrl && !brokenAvatarIds[item.userId]);
            const countdownText =
              item.daysRemaining === 1 ? 'Tomorrow' : `In ${item.daysRemaining} days`;

            return (
              <div
                key={item.userId}
                className="flex items-center gap-3.5 p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10 hover:border-brand-gold/50 transition-colors"
              >
                <div className="w-11 h-11 rounded-xl overflow-hidden bg-brand-navy text-brand-gold-light flex items-center justify-center shrink-0 font-serif font-bold text-sm">
                  {showPhoto ? (
                    <img
                      src={item.avatarUrl}
                      alt={item.fullName}
                      onError={() =>
                        setBrokenAvatarIds((prev) => ({ ...prev, [item.userId]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    getInitials(item.fullName)
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-bold text-brand-navy truncate">{item.fullName}</p>
                  <p className="text-[11px] font-medium text-brand-navy/65 truncate">
                    {item.role}
                    {item.roleDetail ? ` · ${item.roleDetail}` : ''}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-1 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-brand-navy">
                      <CalendarDays className="w-3 h-3 text-brand-gold" />
                      {item.birthdayDisplayDate}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-brand-gold tabular-nums">
                      <Clock className="w-3 h-3" />
                      {countdownText}
                    </span>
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

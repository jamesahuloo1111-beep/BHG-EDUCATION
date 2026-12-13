import React, { useEffect, useState } from 'react';
import {
  Bell,
  Cake,
  CalendarDays,
  CheckCircle2,
  Eye,
  EyeOff,
  MessageSquareHeart,
  Palette,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatGhanaDateTime } from '../../lib/time';
import type {
  AdminBirthdaysOverviewData,
  BirthdayBannerStyle,
  BirthdayWishStatus,
} from '../../types/lms';

interface AdminBirthdaysPanelProps {
  onSettingsChanged?: () => Promise<void> | void;
}

const BANNER_STYLE_OPTIONS: Array<{
  id: BirthdayBannerStyle;
  label: string;
  description: string;
  swatchClass: string;
}> = [
  {
    id: 'royal_gold',
    label: 'Royal B.H.G Navy & Gold',
    description: 'Signature deep navy with warm gold celebration accents.',
    swatchClass: 'bg-gradient-to-r from-[#001F3F] via-[#0B2D52] to-[#2B2418] border-[#C5A059]',
  },
  {
    id: 'festive_confetti',
    label: 'Festive Confetti Night',
    description: 'Vibrant royal blue and twilight plum for joyful celebrations.',
    swatchClass: 'bg-gradient-to-r from-[#0B2347] via-[#1B3A6B] to-[#3B1E54] border-[#FDE68A]',
  },
  {
    id: 'classic_navy',
    label: 'Classic Institutional Navy',
    description: 'Refined formal navy banner with subtle gold trim.',
    swatchClass: 'bg-gradient-to-r from-[#001F3F] to-[#072B52] border-[#C5A059]',
  },
  {
    id: 'warm_sunrise',
    label: 'Warm Ivory & Gold',
    description: 'Bright cream-and-gold theme tailored for daytime portals.',
    swatchClass: 'bg-gradient-to-r from-[#FFF8EB] to-[#F7E8C8] border-[#C5A059]',
  },
];

const LOOKAHEAD_OPTIONS = [7, 14, 30, 60];

export const AdminBirthdaysPanel: React.FC<AdminBirthdaysPanelProps> = ({ onSettingsChanged }) => {
  const [data, setData] = useState<AdminBirthdaysOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyWishId, setBusyWishId] = useState<string | null>(null);
  const [wishFilter, setWishFilter] = useState<'all' | BirthdayWishStatus>('all');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Local editable settings form
  const [enabled, setEnabled] = useState(true);
  const [animationsEnabled, setAnimationsEnabled] = useState(true);
  const [wishesEnabled, setWishesEnabled] = useState(true);
  const [requireWishApproval, setRequireWishApproval] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [bannerStyle, setBannerStyle] = useState<BirthdayBannerStyle>('royal_gold');
  const [upcomingWindowDays, setUpcomingWindowDays] = useState(30);

  const loadOverview = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getAdminBirthdaysOverview();
      setData(res);
      if (res?.settings) {
        setEnabled(Boolean(res.settings.enabled));
        setAnimationsEnabled(Boolean(res.settings.animationsEnabled));
        setWishesEnabled(Boolean(res.settings.wishesEnabled));
        setRequireWishApproval(Boolean(res.settings.requireWishApproval));
        setNotificationsEnabled(Boolean(res.settings.notificationsEnabled));
        setBannerStyle(res.settings.bannerStyle || 'royal_gold');
        setUpcomingWindowDays(Number(res.settings.upcomingWindowDays) || 30);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Birthday Management data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    setError('');
    try {
      await api.updateAdminBirthdaySettings({
        enabled,
        animationsEnabled,
        wishesEnabled,
        requireWishApproval,
        notificationsEnabled,
        bannerStyle,
        upcomingWindowDays,
      });
      await loadOverview();
      await onSettingsChanged?.();
      setFeedback('Birthday celebration settings saved and applied across all B.H.G portals.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save birthday settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleModerateWish = async (wishId: string, status: BirthdayWishStatus) => {
    setBusyWishId(wishId);
    setFeedback('');
    setError('');
    try {
      await api.moderateAdminBirthdayWish(wishId, status);
      await loadOverview();
      await onSettingsChanged?.();
      setFeedback(
        status === 'approved'
          ? 'Birthday wish approved and published on the celebration wall.'
          : 'Birthday wish hidden from public celebration walls.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to moderate birthday wish.');
    } finally {
      setBusyWishId(null);
    }
  };

  const handleDeleteWish = async (wishId: string) => {
    setBusyWishId(wishId);
    setFeedback('');
    setError('');
    try {
      await api.deleteAdminBirthdayWish(wishId);
      await loadOverview();
      await onSettingsChanged?.();
      setFeedback('Birthday wish permanently deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete birthday wish.');
    } finally {
      setBusyWishId(null);
    }
  };

  const filteredWishes = (data?.wishes || []).filter((w) =>
    wishFilter === 'all' ? true : w.status === wishFilter
  );

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-gold">
            B.H.G Community &amp; Culture · Ghana Time ({data?.ghanaDate || 'Africa/Accra'})
          </p>
          <h2 className="font-serif text-2xl sm:text-3xl font-bold text-brand-navy">
            Birthday Celebration &amp; Wishes Management
          </h2>
          <p className="text-sm text-brand-navy/70 mt-1">
            Control birthday banners, animations, community wishes moderation, banner themes, and
            notification preferences across all portals.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadOverview()}
          className="min-h-11 inline-flex items-center gap-2 border border-brand-navy/20 bg-white hover:border-brand-navy px-4 py-2 rounded-lg text-xs font-semibold text-brand-navy transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {/* KPI Metrics */}
      {data?.summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-brand-navy/10 p-4 space-y-1">
            <p className="text-xs font-medium text-brand-navy/60">Celebrating Today</p>
            <p className="font-serif text-2xl font-bold text-brand-navy tabular-nums">
              {data.summary.celebrantsTodayCount ?? 0}
            </p>
            <p className="text-[11px] text-brand-navy/60">Detected in Africa/Accra</p>
          </div>
          <div className="bg-white rounded-xl border border-brand-navy/10 p-4 space-y-1">
            <p className="text-xs font-medium text-brand-navy/60">Upcoming Birthdays</p>
            <p className="font-serif text-2xl font-bold text-brand-navy tabular-nums">
              {data.summary.upcomingBirthdaysCount ?? 0}
            </p>
            <p className="text-[11px] text-brand-navy/60">
              Within next {data.settings?.upcomingWindowDays ?? upcomingWindowDays} days
            </p>
          </div>
          <div className="bg-white rounded-xl border border-brand-navy/10 p-4 space-y-1">
            <p className="text-xs font-medium text-brand-navy/60">Community Wishes</p>
            <p className="font-serif text-2xl font-bold text-brand-navy tabular-nums">
              {data.summary.totalWishes ?? 0}
            </p>
            <p className="text-[11px] text-brand-navy/60 tabular-nums">
              {data.summary.approvedWishes ?? 0} approved · {data.summary.pendingWishes ?? 0} pending
            </p>
          </div>
          <div className="bg-white rounded-xl border border-brand-navy/10 p-4 space-y-1">
            <p className="text-xs font-medium text-brand-navy/60">Profiles with Birthdays</p>
            <p className="font-serif text-2xl font-bold text-brand-navy tabular-nums">
              {data.summary.profilesWithBirthdayCount ?? 0}
            </p>
            <p className="text-[11px] text-brand-navy/60 tabular-nums">
              {data.summary.optedInProfilesCount ?? 0} visible · {data.summary.optedOutProfilesCount ?? 0}{' '}
              private
            </p>
          </div>
        </div>
      )}

      {/* Configuration & Banner Style Controls */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white rounded-2xl border border-brand-navy/10 p-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-brand-navy/10">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-brand-gold" />
            <h3 className="font-serif text-lg font-bold text-brand-navy">
              Celebration Controls &amp; Notification Settings
            </h3>
          </div>
          {data?.settings.updatedAt && (
            <span className="text-[11px] text-brand-navy/60">
              Last updated {formatGhanaDateTime(data.settings.updatedAt)}
              {data.settings.updatedBy ? ` by ${data.settings.updatedBy}` : ''}
            </span>
          )}
        </div>

        {/* Toggle Switches */}
        <div className="grid md:grid-cols-2 gap-3.5">
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10 cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-brand-navy shrink-0"
            />
            <div>
              <span className="block text-xs font-bold text-brand-navy">
                Enable Birthday Celebrations Globally
              </span>
              <span className="block text-[11px] text-brand-navy/65 mt-0.5">
                Automatically displays celebration banners and upcoming birthdays across Homepage,
                Student Portal, Teacher Studio, and Admin Console.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10 cursor-pointer">
            <input
              type="checkbox"
              checked={animationsEnabled}
              onChange={(e) => setAnimationsEnabled(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-brand-navy shrink-0"
            />
            <div>
              <span className="block text-xs font-bold text-brand-navy flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-brand-gold" />
                Enable Celebration Animations
              </span>
              <span className="block text-[11px] text-brand-navy/65 mt-0.5">
                Confetti, floating balloons, birthday sparkles, and animated cake flames (respects
                device reduced-motion settings).
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10 cursor-pointer">
            <input
              type="checkbox"
              checked={wishesEnabled}
              onChange={(e) => setWishesEnabled(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-brand-navy shrink-0"
            />
            <div>
              <span className="block text-xs font-bold text-brand-navy flex items-center gap-1.5">
                <MessageSquareHeart className="w-3.5 h-3.5 text-brand-gold" />
                Enable Community Birthday Wishes
              </span>
              <span className="block text-[11px] text-brand-navy/65 mt-0.5">
                Allow signed-in students, teachers, and administrators to post wishes via “Send
                Birthday Wishes”.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10 cursor-pointer">
            <input
              type="checkbox"
              checked={requireWishApproval}
              onChange={(e) => setRequireWishApproval(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-brand-navy shrink-0"
            />
            <div>
              <span className="block text-xs font-bold text-brand-navy">
                Require Admin Approval Before Wishes Appear
              </span>
              <span className="block text-[11px] text-brand-navy/65 mt-0.5">
                When enabled, student and teacher wishes queue as Pending until approved below.
                Profanity and spam filters stay active either way.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10 cursor-pointer">
            <input
              type="checkbox"
              checked={notificationsEnabled}
              onChange={(e) => setNotificationsEnabled(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-brand-navy shrink-0"
            />
            <div>
              <span className="block text-xs font-bold text-brand-navy flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-brand-gold" />
                Automatic Daily Birthday Notifications
              </span>
              <span className="block text-[11px] text-brand-navy/65 mt-0.5">
                Send an automatic notice to the Admin Notifications tray whenever a student or
                teacher celebrates a birthday.
              </span>
            </div>
          </label>

          <div className="p-3.5 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-2">
            <label htmlFor="upcoming-window-select" className="block text-xs font-bold text-brand-navy">
              Upcoming Birthdays Lookahead Window
            </label>
            <select
              id="upcoming-window-select"
              value={upcomingWindowDays}
              onChange={(e) => setUpcomingWindowDays(Number(e.target.value))}
              className="w-full min-h-10 px-3 py-2 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy"
            >
              {LOOKAHEAD_OPTIONS.map((days) => (
                <option key={days} value={days}>
                  Next {days} days
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Banner Style Selector */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-brand-gold" />
            <p className="text-xs font-bold uppercase tracking-wider text-brand-navy">
              Birthday Banner Visual Style
            </p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {BANNER_STYLE_OPTIONS.map((opt) => {
              const selected = bannerStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBannerStyle(opt.id)}
                  className={`text-left rounded-xl border p-3.5 space-y-2 transition-all ${
                    selected
                      ? 'border-brand-navy ring-2 ring-brand-gold/70 bg-brand-offwhite'
                      : 'border-brand-navy/15 bg-white hover:border-brand-navy/40'
                  }`}
                >
                  <div className={`h-8 w-full rounded-lg border ${opt.swatchClass}`} />
                  <p className="text-xs font-bold text-brand-navy">{opt.label}</p>
                  <p className="text-[11px] text-brand-navy/65 leading-snug">{opt.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end pt-2 border-t border-brand-navy/10">
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold disabled:opacity-50 text-white px-5 py-2.5 rounded-lg text-xs font-bold transition-colors"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving Settings...' : 'Save Birthday Settings'}
          </button>
        </div>
      </form>

      {/* Today's Celebrants & Upcoming Birthdays Snapshot */}
      {data && (() => {
        const celebrantsToday = Array.isArray(data.celebrantsToday) ? data.celebrantsToday : [];
        const upcomingBirthdays = Array.isArray(data.upcomingBirthdays) ? data.upcomingBirthdays : [];
        const windowDays = data.settings?.upcomingWindowDays ?? upcomingWindowDays;
        return (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-brand-navy/10 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-brand-navy/10">
              <h3 className="font-serif text-lg font-bold text-brand-navy flex items-center gap-2">
                <Cake className="w-4 h-4 text-brand-gold" />
                Celebrating Today ({celebrantsToday.length})
              </h3>
              <span className="text-[11px] font-medium text-brand-navy/60">Month &amp; Day only</span>
            </div>
            {celebrantsToday.length === 0 ? (
              <p className="text-xs text-brand-navy/65 py-4">
                No opted-in students or teachers are celebrating a birthday today ({data.ghanaDate},
                Ghana time).
              </p>
            ) : (
              <div className="space-y-2.5">
                {celebrantsToday.map((c) => (
                  <div
                    key={c.userId}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-brand-offwhite border border-brand-navy/10"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-brand-navy truncate">{c.fullName}</p>
                      <p className="text-xs text-brand-navy/65">
                        {c.role}
                        {c.roleDetail ? ` · ${c.roleDetail}` : ''} · {c.birthdayDisplayDate}
                      </p>
                    </div>
                    <span className="text-xs font-semibold text-brand-gold tabular-nums shrink-0">
                      {c.wishesCount} wishes
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-brand-navy/10 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-brand-navy/10">
              <h3 className="font-serif text-lg font-bold text-brand-navy flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-brand-gold" />
                Upcoming Birthdays ({upcomingBirthdays.length})
              </h3>
              <span className="text-[11px] font-medium text-brand-navy/60 tabular-nums">
                Next {windowDays} days
              </span>
            </div>
            {upcomingBirthdays.length === 0 ? (
              <p className="text-xs text-brand-navy/65 py-4">
                No upcoming opted-in birthdays within the next {windowDays}{' '}
                days.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {upcomingBirthdays.map((u) => (
                  <div
                    key={u.userId}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-brand-offwhite border border-brand-navy/10"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-brand-navy truncate">{u.fullName}</p>
                      <p className="text-xs text-brand-navy/65">
                        {u.role} · {u.birthdayDisplayDate}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-brand-gold tabular-nums shrink-0">
                      {u.daysRemaining === 1 ? 'Tomorrow' : `In ${u.daysRemaining} days`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {/* Community Birthday Wishes Moderation Queue */}
      <div className="bg-white rounded-2xl border border-brand-navy/10 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-brand-navy/10">
          <div>
            <h3 className="font-serif text-lg font-bold text-brand-navy">
              Community Birthday Wishes Moderation
            </h3>
            <p className="text-xs text-brand-navy/65">
              Approve pending messages, hide inappropriate posts, or permanently delete wishes.
            </p>
          </div>
          <div className="inline-flex flex-wrap gap-1.5">
            {(['all', 'pending', 'approved', 'hidden'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setWishFilter(status)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  wishFilter === status
                    ? 'bg-brand-navy text-white'
                    : 'bg-brand-offwhite text-brand-navy/75 hover:text-brand-navy'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {filteredWishes.length === 0 ? (
          <p className="text-xs text-brand-navy/65 py-6 text-center">
            No birthday wishes match the selected filter.
          </p>
        ) : (
          <div className="space-y-3">
            {filteredWishes.map((wish) => {
              const busy = busyWishId === wish.id;
              return (
                <div
                  key={wish.id}
                  className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-brand-navy">{wish.senderName}</span>
                      <span className="text-brand-navy/60">({wish.senderRoleLabel})</span>
                      <span className="text-brand-navy/50">→</span>
                      <span className="font-semibold text-brand-navy">
                        {wish.celebrantName} ({wish.celebrantRole})
                      </span>
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                          wish.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : wish.status === 'pending'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {wish.status}
                      </span>
                    </div>
                    <p className="text-sm text-brand-navy/90 break-words">“{wish.message}”</p>
                    <p className="text-[11px] text-brand-navy/55">
                      Posted {formatGhanaDateTime(wish.createdAt)}
                      {wish.moderatedBy ? ` · Moderated by ${wish.moderatedBy}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {wish.status !== 'approved' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleModerateWish(wish.id, 'approved')}
                        className="min-h-9 inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Approve
                      </button>
                    )}
                    {wish.status !== 'hidden' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleModerateWish(wish.id, 'hidden')}
                        className="min-h-9 inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white hover:border-brand-navy text-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        Hide
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteWish(wish.id)}
                      className="min-h-9 inline-flex items-center gap-1.5 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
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

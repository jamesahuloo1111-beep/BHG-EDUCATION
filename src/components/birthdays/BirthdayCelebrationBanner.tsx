import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageSquareHeart,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import { BirthdayMelodyPlayer } from '../../lib/birthdayAudio';
import { useAuth } from '../../context/AuthContext';
import type {
  BirthdayBannerStyle,
  BirthdayCelebrantPublic,
  BirthdayFeedPayload,
} from '../../types/lms';

interface BirthdayCelebrationBannerProps {
  feed?: BirthdayFeedPayload | null;
  onRefreshFeed?: () => Promise<void> | void;
  compact?: boolean;
}

const CONFETTI_PIECES = [
  { left: '4%', delay: '0s', dur: '6.2s', color: '#E5D5B7', w: 8, h: 12 },
  { left: '12%', delay: '1.1s', dur: '7.1s', color: '#F59E0B', w: 7, h: 10 },
  { left: '21%', delay: '2.3s', dur: '6.6s', color: '#F43F5E', w: 9, h: 9 },
  { left: '30%', delay: '0.6s', dur: '7.4s', color: '#38BDF8', w: 7, h: 12 },
  { left: '41%', delay: '1.8s', dur: '6.0s', color: '#C5A059', w: 8, h: 10 },
  { left: '53%', delay: '0.4s', dur: '6.8s', color: '#34D399', w: 7, h: 11 },
  { left: '64%', delay: '2.6s', dur: '7.2s', color: '#FBBF24', w: 8, h: 8 },
  { left: '75%', delay: '1.4s', dur: '6.4s', color: '#FB7185', w: 7, h: 12 },
  { left: '84%', delay: '0.9s', dur: '7.0s', color: '#A78BFA', w: 8, h: 10 },
  { left: '93%', delay: '2.0s', dur: '6.5s', color: '#E5D5B7', w: 7, h: 11 },
];

const SPARKLE_POSITIONS = [
  { top: '14%', left: '9%', delay: '0s', dur: '2.6s' },
  { top: '20%', right: '11%', delay: '0.9s', dur: '3.1s' },
  { top: '68%', left: '18%', delay: '1.5s', dur: '2.8s' },
  { top: '72%', right: '18%', delay: '0.5s', dur: '3.0s' },
  { top: '34%', right: '29%', delay: '1.2s', dur: '2.5s' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getBannerTheme(style: BirthdayBannerStyle): {
  wrapper: string;
  accentText: string;
  headingText: string;
  bodyText: string;
  subCard: string;
  primaryBtn: string;
  secondaryBtn: string;
  avatarRing: string;
} {
  switch (style) {
    case 'festive_confetti':
      return {
        wrapper:
          'bg-gradient-to-br from-[#0B2347] via-[#1B3A6B] to-[#3B1E54] text-white border-[#C5A059]/45',
        accentText: 'text-[#FDE68A]',
        headingText: 'text-white',
        bodyText: 'text-white/90',
        subCard: 'bg-white/10 border-white/20 text-white',
        primaryBtn: 'bg-[#C5A059] hover:bg-[#D9B56F] text-[#001F3F]',
        secondaryBtn: 'bg-white/10 hover:bg-white/20 text-white border border-white/20',
        avatarRing: 'ring-[#FDE68A]/70',
      };
    case 'classic_navy':
      return {
        wrapper:
          'bg-gradient-to-r from-[#001F3F] via-[#072B52] to-[#001F3F] text-white border-[#C5A059]/40',
        accentText: 'text-[#E5D5B7]',
        headingText: 'text-white',
        bodyText: 'text-white/85',
        subCard: 'bg-white/8 border-white/15 text-white',
        primaryBtn: 'bg-[#C5A059] hover:bg-[#E5D5B7] text-[#001F3F]',
        secondaryBtn: 'bg-white/10 hover:bg-white/20 text-white border border-white/20',
        avatarRing: 'ring-[#C5A059]/80',
      };
    case 'warm_sunrise':
      return {
        wrapper:
          'bg-gradient-to-br from-[#FFF8EB] via-[#FDF4E1] to-[#F7E8C8] text-[#001F3F] border-[#C5A059]/50',
        accentText: 'text-[#9A6F22]',
        headingText: 'text-[#001F3F]',
        bodyText: 'text-[#001F3F]/85',
        subCard: 'bg-white/85 border-[#C5A059]/30 text-[#001F3F]',
        primaryBtn: 'bg-[#001F3F] hover:bg-[#C5A059] text-white',
        secondaryBtn: 'bg-white/80 hover:bg-white text-[#001F3F] border border-[#001F3F]/15',
        avatarRing: 'ring-[#C5A059]',
      };
    case 'royal_gold':
    default:
      return {
        wrapper:
          'bg-gradient-to-br from-[#001F3F] via-[#0B2D52] to-[#2B2418] text-white border-[#C5A059]/60',
        accentText: 'text-[#E5D5B7]',
        headingText: 'text-white',
        bodyText: 'text-white/90',
        subCard: 'bg-white/10 border-[#C5A059]/30 text-white',
        primaryBtn: 'bg-[#C5A059] hover:bg-[#E5D5B7] text-[#001F3F]',
        secondaryBtn: 'bg-white/10 hover:bg-white/20 text-white border border-white/20',
        avatarRing: 'ring-[#C5A059]',
      };
  }
}

const AnimatedBirthdayCakeSvg: React.FC<{ animate: boolean }> = ({ animate }) => (
  <svg
    viewBox="0 0 88 88"
    className="w-16 h-16 sm:w-20 sm:h-20 shrink-0 drop-shadow-md"
    aria-hidden="true"
  >
    {/* Plate */}
    <ellipse cx="44" cy="76" rx="34" ry="6" fill="#E5D5B7" opacity="0.9" />
    {/* Bottom cake tier */}
    <rect x="16" y="50" width="56" height="24" rx="6" fill="#FDFCFB" stroke="#C5A059" strokeWidth="2" />
    {/* Bottom frosting drips */}
    <path
      d="M16 55 Q23 62 30 55 Q37 62 44 55 Q51 62 58 55 Q65 62 72 55 L72 50 L16 50 Z"
      fill="#F59E0B"
      opacity="0.92"
    />
    {/* Top cake tier */}
    <rect x="24" y="32" width="40" height="20" rx="5" fill="#FFF7ED" stroke="#C5A059" strokeWidth="2" />
    <path
      d="M24 37 Q30 43 37 37 Q44 43 51 37 Q58 43 64 37 L64 32 L24 32 Z"
      fill="#FB7185"
      opacity="0.9"
    />
    {/* Three candles */}
    <rect x="33" y="18" width="4" height="14" rx="1.5" fill="#38BDF8" />
    <rect x="42" y="15" width="4" height="17" rx="1.5" fill="#C5A059" />
    <rect x="51" y="18" width="4" height="14" rx="1.5" fill="#34D399" />
    {/* Candle flames */}
    <g className={animate ? 'bhg-bday-flame' : ''}>
      <path d="M35 17 C32.5 13.5 34.2 10 35 8.5 C35.8 10 37.5 13.5 35 17 Z" fill="#FBBF24" />
      <path d="M44 14 C41.5 10.5 43.2 7 44 5.5 C44.8 7 46.5 10.5 44 14 Z" fill="#FDE047" />
      <path d="M53 17 C50.5 13.5 52.2 10 53 8.5 C53.8 10 55.5 13.5 53 17 Z" fill="#FBBF24" />
    </g>
    {/* Decorative dots */}
    <circle cx="28" cy="64" r="2.2" fill="#C5A059" />
    <circle cx="44" cy="64" r="2.2" fill="#FB7185" />
    <circle cx="60" cy="64" r="2.2" fill="#38BDF8" />
  </svg>
);

const FloatingBalloonsOverlay: React.FC<{ animate: boolean }> = ({ animate }) => (
  <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    {/* Left Balloon Pair */}
    <svg
      viewBox="0 0 64 96"
      className={`hidden md:block absolute -left-1 top-3 w-12 h-18 opacity-75 ${animate ? 'bhg-bday-balloon' : ''}`}
      style={{ ['--bday-dur' as string]: '4.6s', ['--bday-delay' as string]: '0s' }}
    >
      <ellipse cx="26" cy="28" rx="16" ry="20" fill="#F43F5E" opacity="0.9" />
      <ellipse cx="21" cy="21" rx="4" ry="7" fill="#FFFFFF" opacity="0.3" />
      <path d="M26 48 Q22 65 28 88" stroke="#E5D5B7" strokeWidth="1.4" fill="none" />
      <ellipse cx="44" cy="36" rx="13" ry="16" fill="#C5A059" opacity="0.92" />
      <path d="M44 52 Q48 68 41 90" stroke="#E5D5B7" strokeWidth="1.2" fill="none" />
    </svg>

    {/* Right Balloon Pair */}
    <svg
      viewBox="0 0 64 96"
      className={`hidden md:block absolute right-1 top-4 w-12 h-18 opacity-75 ${animate ? 'bhg-bday-balloon' : ''}`}
      style={{ ['--bday-dur' as string]: '5.2s', ['--bday-delay' as string]: '0.8s' }}
    >
      <ellipse cx="38" cy="28" rx="16" ry="20" fill="#38BDF8" opacity="0.88" />
      <ellipse cx="33" cy="21" rx="4" ry="7" fill="#FFFFFF" opacity="0.35" />
      <path d="M38 48 Q42 66 36 88" stroke="#E5D5B7" strokeWidth="1.4" fill="none" />
      <ellipse cx="19" cy="36" rx="13" ry="16" fill="#FBBF24" opacity="0.9" />
      <path d="M19 52 Q15 68 22 90" stroke="#E5D5B7" strokeWidth="1.2" fill="none" />
    </svg>

    {/* Falling Confetti */}
    {animate &&
      CONFETTI_PIECES.map((piece, idx) => (
        <span
          key={idx}
          className="bhg-bday-confetti absolute top-0 rounded-[2px]"
          style={{
            left: piece.left,
            width: `${piece.w}px`,
            height: `${piece.h}px`,
            backgroundColor: piece.color,
            ['--bday-dur' as string]: piece.dur,
            ['--bday-delay' as string]: piece.delay,
          }}
        />
      ))}

    {/* Twinkling Sparkles */}
    {animate &&
      SPARKLE_POSITIONS.map((pos, idx) => (
        <Sparkles
          key={idx}
          className="bhg-bday-sparkle absolute w-4 h-4 text-[#FDE68A]"
          style={{
            top: pos.top,
            left: pos.left,
            right: pos.right,
            ['--bday-dur' as string]: pos.dur,
            ['--bday-delay' as string]: pos.delay,
          }}
        />
      ))}
  </div>
);

function formatWishTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-GH', {
      timeZone: 'Africa/Accra',
      hour: 'numeric',
      minute: '2-digit',
      day: 'numeric',
      month: 'short',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export const BirthdayCelebrationBanner: React.FC<BirthdayCelebrationBannerProps> = ({
  feed: externalFeed,
  onRefreshFeed,
  compact = false,
}) => {
  const { user } = useAuth();
  const [internalFeed, setInternalFeed] = useState<BirthdayFeedPayload | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [brokenAvatarIds, setBrokenAvatarIds] = useState<Record<string, boolean>>({});
  const [musicOn, setMusicOn] = useState(false); // Sound OFF by default
  const [animationsPausedLocally, setAnimationsPausedLocally] = useState(false);

  // Wishes composer & wall state
  const [composerOpen, setComposerOpen] = useState(false);
  const [wishesExpanded, setWishesExpanded] = useState(true);
  const [wishMessage, setWishMessage] = useState('');
  const [submittingWish, setSubmittingWish] = useState(false);
  const [wishError, setWishError] = useState('');
  const [wishNotice, setWishNotice] = useState('');
  const [deletingWishId, setDeletingWishId] = useState<string | null>(null);

  const playerRef = useRef<BirthdayMelodyPlayer | null>(null);

  const loadInternalFeed = async () => {
    try {
      const data = await api.getBirthdayFeed();
      setInternalFeed(data);
    } catch {
      // Non-blocking: banner silently skips if feed fails
    }
  };

  useEffect(() => {
    if (externalFeed !== undefined) return;
    void loadInternalFeed();
  }, [externalFeed]);

  useEffect(() => {
    return () => {
      if (playerRef.current) {
        playerRef.current.destroy();
        playerRef.current = null;
      }
    };
  }, []);

  const feed = externalFeed !== undefined ? externalFeed : internalFeed;
  const celebrants = feed?.celebrantsToday || [];

  useEffect(() => {
    if (activeIndex >= celebrants.length && celebrants.length > 0) {
      setActiveIndex(0);
    }
  }, [celebrants.length, activeIndex]);

  const activeCelebrant: BirthdayCelebrantPublic | null = useMemo(
    () => celebrants[activeIndex] || null,
    [celebrants, activeIndex]
  );

  if (!feed || !feed.settings?.enabled || !activeCelebrant) {
    return null;
  }

  const theme = getBannerTheme(feed.settings.bannerStyle || 'royal_gold');
  const animationsActive = Boolean(feed.settings.animationsEnabled) && !animationsPausedLocally;
  const isWarmLight = feed.settings.bannerStyle === 'warm_sunrise';

  const handleToggleMusic = () => {
    if (!playerRef.current) {
      playerRef.current = new BirthdayMelodyPlayer();
    }
    if (musicOn) {
      playerRef.current.stop();
      setMusicOn(false);
    } else {
      const started = playerRef.current.start();
      setMusicOn(started);
    }
  };

  const refreshData = async () => {
    if (onRefreshFeed) {
      await onRefreshFeed();
    } else {
      await loadInternalFeed();
    }
  };

  const handleSubmitWish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCelebrant) return;
    setWishError('');
    setWishNotice('');
    setSubmittingWish(true);
    try {
      const res = await api.sendBirthdayWish(activeCelebrant.userId, wishMessage);
      setWishMessage('');
      setWishNotice(res.message);
      setComposerOpen(false);
      setWishesExpanded(true);
      await refreshData();
    } catch (err) {
      setWishError(err instanceof Error ? err.message : 'Unable to send birthday wish right now.');
    } finally {
      setSubmittingWish(false);
    }
  };

  const handleDeleteWish = async (wishId: string) => {
    setDeletingWishId(wishId);
    setWishError('');
    try {
      await api.deleteBirthdayWish(wishId);
      await refreshData();
    } catch (err) {
      setWishError(err instanceof Error ? err.message : 'Unable to remove birthday wish.');
    } finally {
      setDeletingWishId(null);
    }
  };

  const selectCelebrantIndex = (nextIndex: number) => {
    setActiveIndex(nextIndex);
    setComposerOpen(false);
    setWishMessage('');
    setWishError('');
    setWishNotice('');
  };

  const showPhoto = Boolean(activeCelebrant.avatarUrl && !brokenAvatarIds[activeCelebrant.userId]);
  const firstNameUpper = String(activeCelebrant.firstName || activeCelebrant.fullName || 'Celebrant').toUpperCase();
  const approvedWishes = Array.isArray(activeCelebrant.approvedWishes) ? activeCelebrant.approvedWishes : [];

  return (
    <section
      aria-label={`Birthday celebration for ${activeCelebrant.fullName}`}
      className={`relative overflow-hidden rounded-2xl border shadow-lg ${theme.wrapper} ${
        compact ? 'p-5 sm:p-6' : 'p-6 sm:p-8'
      }`}
    >
      {/* Celebratory Background Effects */}
      {feed.settings.animationsEnabled && <FloatingBalloonsOverlay animate={animationsActive} />}

      <div className="relative z-10 space-y-5">
        {/* Top Control Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`text-[11px] font-bold uppercase tracking-[0.22em] ${theme.accentText}`}
            >
              B.H.G Birthday Celebration · {activeCelebrant.birthdayDisplayDate}
            </span>
            {celebrants.length > 1 && (
              <span className={`text-xs font-medium opacity-80 tabular-nums`}>
                ({activeIndex + 1} of {celebrants.length} celebrating today)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {celebrants.length > 1 && (
              <div className="inline-flex items-center gap-1 mr-1">
                <button
                  type="button"
                  onClick={() =>
                    selectCelebrantIndex((activeIndex - 1 + celebrants.length) % celebrants.length)
                  }
                  className={`min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg transition-colors ${theme.secondaryBtn}`}
                  aria-label="Previous birthday celebrant"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => selectCelebrantIndex((activeIndex + 1) % celebrants.length)}
                  className={`min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg transition-colors ${theme.secondaryBtn}`}
                  aria-label="Next birthday celebrant"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleToggleMusic}
              aria-pressed={musicOn}
              className={`min-h-9 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${theme.secondaryBtn}`}
            >
              {musicOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span>{musicOn ? 'Mute Birthday Music' : 'Play Birthday Music'}</span>
            </button>

            {feed.settings.animationsEnabled && (
              <button
                type="button"
                onClick={() => setAnimationsPausedLocally((p) => !p)}
                className={`min-h-9 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${theme.secondaryBtn}`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{animationsPausedLocally ? 'Resume Effects' : 'Pause Effects'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Main Celebration Hero Row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 min-w-0">
            {/* Celebrant Portrait or Celebratory Monogram */}
            <div
              className={`relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden shrink-0 ring-4 shadow-md flex items-center justify-center ${
                theme.avatarRing
              } ${isWarmLight ? 'bg-brand-navy text-brand-gold-light' : 'bg-white/15 text-[#FDE68A]'}`}
            >
              {showPhoto ? (
                <img
                  src={activeCelebrant.avatarUrl}
                  alt={activeCelebrant.fullName}
                  onError={() =>
                    setBrokenAvatarIds((prev) => ({ ...prev, [activeCelebrant.userId]: true }))
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="font-serif text-2xl sm:text-3xl font-bold tracking-wide">
                  {getInitials(activeCelebrant.fullName)}
                </span>
              )}
            </div>

            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2
                  className={`font-serif text-2xl sm:text-3xl font-bold tracking-tight ${theme.headingText}`}
                >
                  HAPPY BIRTHDAY, {firstNameUpper}!
                </h2>
              </div>

              <p className={`text-xs sm:text-sm font-semibold ${theme.accentText}`}>
                {activeCelebrant.fullName} · {activeCelebrant.role}
                {activeCelebrant.roleDetail ? ` · ${activeCelebrant.roleDetail}` : ''}
              </p>

              <p className={`text-sm leading-relaxed max-w-2xl ${theme.bodyText}`}>
                Today is your special day! Everyone at B.H.G Education celebrates you. May your new
                year bring you happiness, success, wisdom, and countless achievements. Have a
                wonderful birthday!
              </p>
            </div>
          </div>

          {/* Right Animated Cake & Primary CTA */}
          <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-4 shrink-0">
            <AnimatedBirthdayCakeSvg animate={animationsActive} />

            {feed.settings.wishesEnabled && (
              <div className="flex flex-wrap items-center gap-2">
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setComposerOpen((o) => !o);
                      setWishError('');
                      setWishNotice('');
                    }}
                    className={`min-h-11 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-colors ${theme.primaryBtn}`}
                  >
                    <MessageSquareHeart className="w-4 h-4" />
                    <span>Send Birthday Wishes</span>
                  </button>
                ) : (
                  <Link
                    to="/login"
                    className={`min-h-11 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-sm transition-colors ${theme.primaryBtn}`}
                  >
                    <MessageSquareHeart className="w-4 h-4" />
                    <span>Send Birthday Wishes</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Multiple Celebrants Switcher Strip */}
        {celebrants.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-current/15">
            <span className="text-[11px] font-semibold uppercase tracking-wider opacity-75 mr-1">
              Celebrating Today:
            </span>
            {celebrants.map((c, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={c.userId}
                  type="button"
                  onClick={() => selectCelebrantIndex(idx)}
                  className={`min-h-9 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    selected ? theme.primaryBtn : theme.secondaryBtn
                  }`}
                >
                  {c.fullName} ({c.role})
                </button>
              );
            })}
          </div>
        )}

        {/* Feedback Banners */}
        {wishNotice && (
          <div
            className={`p-3 rounded-xl text-xs font-medium flex items-center justify-between gap-2 ${
              isWarmLight
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                : 'bg-emerald-500/20 border border-emerald-300/40 text-emerald-100'
            }`}
          >
            <span>{wishNotice}</span>
            <button
              type="button"
              onClick={() => setWishNotice('')}
              aria-label="Dismiss notice"
              className="p-1 opacity-80 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {wishError && (
          <div
            className={`p-3 rounded-xl text-xs font-medium flex items-center justify-between gap-2 ${
              isWarmLight
                ? 'bg-red-50 border border-red-200 text-red-800'
                : 'bg-red-500/25 border border-red-300/40 text-red-100'
            }`}
          >
            <span>{wishError}</span>
            <button
              type="button"
              onClick={() => setWishError('')}
              aria-label="Dismiss error"
              className="p-1 opacity-80 hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Inline Birthday Wish Composer */}
        {composerOpen && user && feed.settings.wishesEnabled && (
          <form
            onSubmit={handleSubmitWish}
            className={`rounded-xl border p-4 space-y-3 ${theme.subCard}`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold">
                Write a Birthday Wish for {activeCelebrant.fullName}
              </p>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-1 rounded hover:bg-black/10"
                aria-label="Close wish form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              required
              minLength={4}
              maxLength={400}
              rows={3}
              value={wishMessage}
              onChange={(e) => setWishMessage(e.target.value)}
              placeholder={`Wish ${activeCelebrant.firstName} a joyful and inspiring birthday...`}
              className={`w-full px-3.5 py-2.5 rounded-lg border text-sm outline-none resize-none ${
                isWarmLight
                  ? 'bg-white border-brand-navy/20 text-brand-navy placeholder:text-brand-navy/45 focus:border-brand-navy'
                  : 'bg-white/95 border-white/25 text-brand-navy placeholder:text-brand-navy/50 focus:border-[#C5A059]'
              }`}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] opacity-80 tabular-nums">
                {wishMessage.length}/400 characters
                {feed.settings.requireWishApproval && user.role !== 'admin'
                  ? ' · Reviewed by B.H.G Administration before posting'
                  : ' · Keep messages warm and respectful'}
              </span>
              <button
                type="submit"
                disabled={submittingWish || wishMessage.trim().length < 4}
                className={`min-h-10 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold disabled:opacity-50 transition-colors ${theme.primaryBtn}`}
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingWish ? 'Sending...' : 'Post Birthday Wish'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Dedicated Community Birthday Wishes Section */}
        {feed.settings.wishesEnabled && (
          <div className="pt-3 border-t border-current/15 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setWishesExpanded((v) => !v)}
                className="inline-flex items-center gap-2 text-xs font-bold tracking-wide hover:opacity-85 transition-opacity"
              >
                <Heart className="w-4 h-4 text-[#FB7185]" />
                <span>
                  Community Birthday Wishes ({approvedWishes.length})
                </span>
              </button>
              {approvedWishes.length > 0 && (
                <button
                  type="button"
                  onClick={() => setWishesExpanded((v) => !v)}
                  className="text-[11px] font-semibold underline opacity-80 hover:opacity-100"
                >
                  {wishesExpanded ? 'Hide Messages' : 'View Messages'}
                </button>
              )}
            </div>

            {wishesExpanded && (
              <>
                {approvedWishes.length === 0 ? (
                  <p className="text-xs opacity-80">
                    Be the first in the B.H.G community to send {activeCelebrant.firstName || 'our celebrant'} a warm
                    birthday wish today!
                  </p>
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-64 overflow-y-auto pr-1">
                    {approvedWishes.map((wish) => {
                      const canDelete =
                        Boolean(user) &&
                        (user!.role === 'admin' || user!.id === wish.senderUserId);
                      return (
                        <article
                          key={wish.id}
                          className={`rounded-xl border p-3.5 space-y-2 flex flex-col justify-between ${theme.subCard}`}
                        >
                          <p className="text-xs leading-relaxed whitespace-pre-line break-words">
                            “{wish.message}”
                          </p>
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-current/10 text-[11px] opacity-80">
                            <div className="min-w-0 truncate">
                              <span className="font-semibold">{wish.senderName}</span>
                              <span> · {wish.senderRoleLabel}</span>
                              {wish.createdAt && <span> · {formatWishTime(wish.createdAt)}</span>}
                            </div>
                            {canDelete && (
                              <button
                                type="button"
                                disabled={deletingWishId === wish.id}
                                onClick={() => handleDeleteWish(wish.id)}
                                className="p-1 rounded hover:bg-black/15 shrink-0"
                                title="Delete birthday wish"
                                aria-label={`Delete wish from ${wish.senderName}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};

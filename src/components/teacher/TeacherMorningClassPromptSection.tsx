import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  Save,
  Settings2,
  Sunrise,
  Video,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatGhanaDateTime } from '../../lib/time';
import type {
  TeacherClassPromptRecord,
  TeacherMorningPromptsResponse,
} from '../../types/lms';

interface TeacherMorningClassPromptSectionProps {
  teacherName?: string;
  compact?: boolean;
  isAdmin?: boolean;
}

function formatCountdown(startIso: string, nowMs: number): { label: string; isLive: boolean; isSoon: boolean } {
  const startMs = new Date(startIso).getTime();
  if (!Number.isFinite(startMs)) return { label: '', isLive: false, isSoon: false };
  const diffMs = startMs - nowMs;
  if (diffMs <= 0 && diffMs > -2 * 60 * 60 * 1000) {
    return { label: 'Class time now', isLive: true, isSoon: true };
  }
  if (diffMs <= 0) {
    return { label: 'Started earlier', isLive: false, isSoon: false };
  }
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours === 0) {
    return { label: `Starts in ${mins}m`, isLive: false, isSoon: true };
  }
  return {
    label: `Starts in ${hours}h ${mins}m`,
    isLive: false,
    isSoon: hours <= 12,
  };
}

function getSourceLabel(source: TeacherClassPromptRecord['sourceType']): string {
  if (source === 'virtual_classroom') return 'Virtual Classroom';
  if (source === 'routine_slot') return 'Weekly Timetable';
  return 'Live Session';
}

function getWhatsappStatusBadge(prompt: TeacherClassPromptRecord): {
  label: string;
  toneClass: string;
} {
  switch (prompt.whatsappStatus) {
    case 'sent':
      return {
        label: 'Sent to WhatsApp (12h Alert)',
        toneClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
    case 'scheduled':
      return {
        label: '12h WhatsApp Alert Scheduled',
        toneClass: 'bg-brand-offwhite text-brand-navy border-brand-navy/15',
      };
    case 'ready_manual':
      return {
        label: '12h Alert Ready for WhatsApp',
        toneClass: 'bg-amber-50 text-amber-900 border-amber-200',
      };
    case 'missing_phone':
      return {
        label: 'Add WhatsApp Number',
        toneClass: 'bg-red-50 text-red-700 border-red-200',
      };
    case 'failed':
      return {
        label: 'Retry WhatsApp Alert',
        toneClass: 'bg-red-50 text-red-700 border-red-200',
      };
    case 'disabled':
      return {
        label: 'WhatsApp Alerts Paused',
        toneClass: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
}

export const TeacherMorningClassPromptSection: React.FC<TeacherMorningClassPromptSectionProps> = ({
  teacherName,
  compact = false,
  isAdmin = false,
}) => {
  const [data, setData] = useState<TeacherMorningPromptsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [whatsappEnabled, setWhatsappEnabled] = useState(true);
  const [portalPromptEnabled, setPortalPromptEnabled] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [acknowledgingId, setAcknowledgingId] = useState('');
  const [sendingWhatsappId, setSendingWhatsappId] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadPrompts = useCallback(async (isBackground = false) => {
    if (!isBackground) setRefreshing(true);
    try {
      const res = await api.getTeacherClassPrompts();
      setData(res);
      if (res?.preferences) {
        setWhatsappPhone(res.preferences.whatsappPhone || '');
        setWhatsappEnabled(Boolean(res.preferences.whatsappEnabled));
        setPortalPromptEnabled(res.preferences.portalPromptEnabled !== false);
      }
      if (!isAdmin && !res?.preferences?.whatsappPhone) {
        setShowSettings(true);
      }
      setError('');
    } catch (err) {
      if (!isBackground) {
        setError(err instanceof Error ? err.message : 'Unable to load morning class prompts.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadPrompts(false);
    const poll = window.setInterval(() => {
      setNowMs(Date.now());
      void loadPrompts(true);
    }, 60_000);
    return () => window.clearInterval(poll);
  }, [loadPrompts]);

  const activePrompts = useMemo(() => {
    if (!data) return [];
    const byId = new Map<string, TeacherClassPromptRecord>();
    const combined = [
      ...(Array.isArray(data.todayPrompts) ? data.todayPrompts : []),
      ...(Array.isArray(data.upcoming12hPrompts) ? data.upcoming12hPrompts : []),
    ];
    for (const p of combined) {
      if (p?.id) byId.set(p.id, p);
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(a.classStartIso).getTime() - new Date(b.classStartIso).getTime()
    );
  }, [data]);

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setError('');
    setFeedback('');
    try {
      const res = await api.updateTeacherClassPromptPreferences({
        whatsappPhone: whatsappPhone.trim(),
        whatsappEnabled,
        portalPromptEnabled,
      });
      setFeedback(res.message);
      await loadPrompts(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save WhatsApp alert settings.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleAcknowledge = async (promptId: string) => {
    setAcknowledgingId(promptId);
    setError('');
    setFeedback('');
    try {
      const res = await api.acknowledgeTeacherClassPrompt(promptId);
      setFeedback(res.message);
      await loadPrompts(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to confirm class prompt.');
    } finally {
      setAcknowledgingId('');
    }
  };

  const handleTriggerWhatsapp = async (prompt: TeacherClassPromptRecord) => {
    setSendingWhatsappId(prompt.id);
    setError('');
    setFeedback('');
    try {
      const res = await api.sendTeacherClassPromptWhatsapp(prompt.id);
      setFeedback(res.message);
      await loadPrompts(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to trigger WhatsApp reminder.');
    } finally {
      setSendingWhatsappId('');
    }
  };

  const handleCopyMessage = async (prompt: TeacherClassPromptRecord) => {
    try {
      await navigator.clipboard.writeText(prompt.whatsappMessage);
      setCopiedId(prompt.id);
      window.setTimeout(() => setCopiedId(''), 2200);
    } catch {
      setError('Unable to copy reminder message to clipboard.');
    }
  };

  if (loading && !data) {
    return (
      <section className="bg-white rounded-2xl border border-brand-navy/10 p-5 sm:p-6">
        <p className="text-xs text-brand-navy/60">Checking your morning class prompts and 12-hour WhatsApp alerts...</p>
      </section>
    );
  }

  if (!data) return null;

  const hasActiveClasses = activePrompts.length > 0;
  const greetingName = teacherName || 'Teacher';

  if (!isAdmin && data.preferences?.portalPromptEnabled === false && !showSettings) {
    return (
      <section className="bg-white rounded-xl border border-brand-navy/10 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-brand-navy/75">
          <Sunrise className="w-4 h-4 text-brand-gold shrink-0" />
          <span>
            Morning on-page class prompts are paused
            {hasActiveClasses ? ` (${activePrompts.length} scheduled class${activePrompts.length === 1 ? '' : 'es'} active today/12h)` : ''}.
          </span>
        </div>
        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy text-brand-navy px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
        >
          <Settings2 className="w-3.5 h-3.5" />
          Manage WhatsApp &amp; Prompt Settings
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="Morning Class Prompts and 12-Hour WhatsApp Alerts"
      className={`rounded-2xl border overflow-hidden ${
        hasActiveClasses
          ? 'bg-white border-brand-gold/70 shadow-sm'
          : 'bg-white border-brand-navy/10'
      }`}
    >
      {/* Top Morning Prompt Header */}
      <div
        className={`px-5 py-4 sm:px-6 sm:py-5 flex flex-wrap items-start justify-between gap-4 ${
          hasActiveClasses
            ? 'bg-brand-navy text-white'
            : 'bg-brand-offwhite text-brand-navy border-b border-brand-navy/10'
        }`}
      >
        <div className="flex items-start gap-3.5 max-w-2xl">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              hasActiveClasses
                ? 'bg-brand-gold/20 border border-brand-gold/50 text-brand-gold'
                : 'bg-white border border-brand-navy/15 text-brand-gold'
            }`}
          >
            <Sunrise className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em]">
              <span className={hasActiveClasses ? 'text-brand-gold' : 'text-brand-gold'}>
                Morning Class Prompt · 12-Hour WhatsApp &amp; Portal Alerts
              </span>
              <span className={hasActiveClasses ? 'text-white/60' : 'text-brand-navy/50'}>·</span>
              <span className={`tabular-nums ${hasActiveClasses ? 'text-white/80' : 'text-brand-navy/65'}`}>
                {data.ghanaDate} · {data.ghanaTimeLabel}
              </span>
            </div>
            <h2
              className={`font-serif text-xl sm:text-2xl font-bold leading-snug ${
                hasActiveClasses ? 'text-white' : 'text-brand-navy'
              }`}
            >
              {data.ghanaGreeting}, {greetingName} —{' '}
              {hasActiveClasses
                ? `You have ${activePrompts.length} class${activePrompts.length === 1 ? '' : 'es'} scheduled ${
                    data.summary.classesTodayCount > 0 ? 'today' : 'within the next 12 hours'
                  }`
                : 'No classes scheduled for today'}
            </h2>
            <p
              className={`text-xs leading-relaxed ${
                hasActiveClasses ? 'text-white/80' : 'text-brand-navy/65'
              }`}
            >
              {hasActiveClasses
                ? 'B.H.G prompts you 12 hours before each class on WhatsApp and right here on your Teacher Studio page so you can prepare materials and launch on time.'
                : 'As soon as a class is scheduled within 12 hours or on today’s Ghana timetable, you will be prompted automatically on WhatsApp and here on your page.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadPrompts(false)}
            disabled={refreshing}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
              hasActiveClasses
                ? 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
                : 'bg-white hover:border-brand-navy text-brand-navy border border-brand-navy/15'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {isAdmin ? (
            <Link
              to="/admin?tab=routine"
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                hasActiveClasses
                  ? 'bg-brand-gold hover:bg-brand-gold-light text-brand-navy'
                  : 'bg-brand-navy hover:bg-brand-gold text-white'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              Admin Dispatch Monitor
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setShowSettings((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                hasActiveClasses
                  ? 'bg-brand-gold hover:bg-brand-gold-light text-brand-navy'
                  : 'bg-brand-navy hover:bg-brand-gold text-white'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              WhatsApp Settings
            </button>
          )}
        </div>
      </div>

      <div className={compact ? 'p-4 sm:p-5 space-y-4' : 'p-5 sm:p-6 space-y-5'}>
        {feedback && (
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            <span>{feedback}</span>
          </div>
        )}
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Missing WhatsApp Number Nudge */}
        {!isAdmin && !data.preferences.whatsappPhone && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MessageCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p>
                <strong>Add your WhatsApp number</strong> below so B.H.G can send your 12-hour advance class alerts to
                your WhatsApp as well as on this page.
              </p>
            </div>
          </div>
        )}

        {/* Active Today & Next-12-Hour Class Cards */}
        {hasActiveClasses ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-brand-navy flex items-center gap-1.5">
                <Bell className="w-4 h-4 text-brand-gold" />
                Today’s &amp; 12-Hour Class Prompts ({activePrompts.length})
              </span>
              <span className="text-brand-navy/60 tabular-nums">
                {data.summary.unacknowledgedCount > 0
                  ? `${data.summary.unacknowledgedCount} awaiting your confirmation`
                  : 'All classes confirmed ready'}
              </span>
            </div>

            <div className="grid gap-3">
              {activePrompts.map((prompt) => {
                const countdown = formatCountdown(prompt.classStartIso, nowMs);
                const waBadge = getWhatsappStatusBadge(prompt);
                const isToday = prompt.occurrenceDate === data.ghanaDate;
                return (
                  <div
                    key={prompt.id}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      prompt.acknowledgedAt
                        ? 'bg-brand-offwhite/60 border-brand-navy/10'
                        : 'bg-brand-offwhite border-brand-gold/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                          <span className="px-2 py-0.5 rounded bg-brand-navy text-white">
                            {isToday ? 'TODAY' : prompt.occurrenceDate}
                          </span>
                          <span className="text-brand-gold">{getSourceLabel(prompt.sourceType)}</span>
                          <span className="text-brand-navy/40">·</span>
                          <span className="text-brand-navy/80">
                            {prompt.subjectName} ({prompt.className || prompt.level})
                          </span>
                        </div>
                        <p className="font-serif text-base font-bold text-brand-navy">{prompt.topic}</p>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-brand-navy/75 tabular-nums">
                          <span className="inline-flex items-center gap-1 font-semibold text-brand-navy">
                            <Clock className="w-3.5 h-3.5 text-brand-gold" />
                            {prompt.classTimeLabel} ({prompt.durationMinutes} mins)
                          </span>
                          {countdown.label && (
                            <span
                              className={`font-semibold ${
                                countdown.isLive
                                  ? 'text-emerald-700'
                                  : countdown.isSoon
                                    ? 'text-amber-800'
                                    : 'text-brand-navy/70'
                              }`}
                            >
                              · {countdown.label}
                            </span>
                          )}
                          <span className="text-brand-navy/55">
                            · 12h Alert Time: {formatGhanaDateTime(prompt.triggerAtIso)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${waBadge.toneClass}`}
                        >
                          <MessageCircle className="w-3 h-3" />
                          {waBadge.label}
                        </span>
                        {prompt.acknowledgedAt && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold">
                            <CheckCircle2 className="w-3 h-3" /> Confirmed Ready
                          </span>
                        )}
                      </div>
                    </div>

                    {prompt.whatsappError && (
                      <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
                        WhatsApp delivery note: {prompt.whatsappError}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-navy/10">
                      <div className="flex flex-wrap items-center gap-2">
                        {!prompt.acknowledgedAt && (
                          <button
                            type="button"
                            disabled={acknowledgingId === prompt.id}
                            onClick={() => handleAcknowledge(prompt.id)}
                            className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {acknowledgingId === prompt.id ? 'Confirming...' : "Confirm I'm Ready"}
                          </button>
                        )}

                        {data.whatsappProviderConfigured ? (
                          <button
                            type="button"
                            disabled={sendingWhatsappId === prompt.id}
                            onClick={() => handleTriggerWhatsapp(prompt)}
                            className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            {sendingWhatsappId === prompt.id
                              ? 'Sending...'
                              : prompt.whatsappStatus === 'sent'
                                ? 'Resend to WhatsApp'
                                : 'Send to WhatsApp Now'}
                          </button>
                        ) : (
                          prompt.whatsappClickUrl && (
                            <a
                              href={prompt.whatsappClickUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              Open in WhatsApp
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )
                        )}

                        <button
                          type="button"
                          onClick={() => handleCopyMessage(prompt)}
                          className="inline-flex items-center gap-1.5 border border-brand-navy/20 bg-white hover:border-brand-navy text-brand-navy px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <Copy className="w-3 h-3" />
                          {copiedId === prompt.id ? 'Copied Alert' : 'Copy Alert'}
                        </button>
                      </div>

                      <Link
                        to={prompt.joinPath}
                        className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <Video className="w-3.5 h-3.5" />
                        Open Classroom
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          /* Next Upcoming Classes Preview when no class today */
          data.nextUpcomingClasses.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-brand-navy flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-brand-gold" />
                Next Upcoming Classes (12-Hour WhatsApp Alert Queued)
              </p>
              <div className="divide-y divide-brand-navy/10 rounded-xl border border-brand-navy/10 bg-brand-offwhite/50">
                {data.nextUpcomingClasses.slice(0, 3).map((item) => (
                  <div
                    key={`${item.sourceType}-${item.sourceId}-${item.occurrenceDate}`}
                    className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-brand-navy">
                        {item.subjectName} · {item.topic}
                      </p>
                      <p className="text-brand-navy/65 tabular-nums">
                        {item.occurrenceDate} at {item.classTimeLabel} ({item.className || item.level})
                      </p>
                    </div>
                    <span className="text-[11px] font-medium text-brand-navy/70 tabular-nums">
                      12h WhatsApp prompt: {formatGhanaDateTime(item.triggerAtIso)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )
        )}

        {/* Inline WhatsApp & Morning Alert Preferences */}
        {!isAdmin && showSettings && (
          <form
            onSubmit={handleSavePreferences}
            className="rounded-xl border border-brand-navy/15 bg-brand-offwhite p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-navy/10 pb-3">
              <div>
                <h3 className="font-serif text-base font-bold text-brand-navy flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-brand-gold" />
                  12-Hour WhatsApp &amp; Morning Class Alert Settings
                </h3>
                <p className="text-[11px] text-brand-navy/65 mt-0.5">
                  Delivery mode: <strong className="text-brand-navy">{data.whatsappProviderName}</strong> · Lead time:{' '}
                  <strong className="text-brand-navy">12 hours before every scheduled class (Ghana GMT)</strong>
                </p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 items-start">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-brand-navy">Teacher WhatsApp Number</span>
                <input
                  type="tel"
                  value={whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  placeholder="e.g. 024 000 0000 or +233 24 000 0000"
                  className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 bg-white focus:border-brand-navy outline-none text-sm tabular-nums"
                />
                <span className="block text-[11px] text-brand-navy/60">
                  Ghana numbers starting with 0 are automatically formatted to +233 for WhatsApp.
                </span>
              </label>

              <div className="space-y-2.5 sm:pt-5">
                <label className="flex items-start gap-2.5 text-xs text-brand-navy cursor-pointer">
                  <input
                    type="checkbox"
                    checked={whatsappEnabled}
                    onChange={(e) => setWhatsappEnabled(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-brand-navy shrink-0"
                  />
                  <span>
                    <strong>12-Hour WhatsApp Alerts:</strong> Prompt me on WhatsApp 12 hours before my scheduled classes.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-xs text-brand-navy cursor-pointer">
                  <input
                    type="checkbox"
                    checked={portalPromptEnabled}
                    onChange={(e) => setPortalPromptEnabled(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-brand-navy shrink-0"
                  />
                  <span>
                    <strong>Morning Portal Banner:</strong> Prompt me on my Teacher Studio page each morning I have class.
                  </span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-brand-navy/60">
                {data.whatsappProviderConfigured
                  ? 'Automatic server WhatsApp dispatch is active.'
                  : 'Instant one-click WhatsApp links are active; automatic background WhatsApp delivery activates automatically once WhatsApp Cloud API or Twilio keys are set on the server.'}
              </p>
              <button
                type="submit"
                disabled={savingPrefs}
                className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {savingPrefs ? 'Saving...' : 'Save WhatsApp Settings'}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
};

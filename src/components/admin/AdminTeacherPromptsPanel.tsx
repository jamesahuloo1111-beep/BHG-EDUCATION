import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  MessageCircle,
  RefreshCw,
  Send,
  Sunrise,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatGhanaDateTime } from '../../lib/time';
import type {
  AdminTeacherPromptsOverviewResponse,
  TeacherClassPromptRecord,
} from '../../types/lms';

export const AdminTeacherPromptsPanel: React.FC = () => {
  const [data, setData] = useState<AdminTeacherPromptsOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [dispatching, setDispatching] = useState(false);
  const [sendingId, setSendingId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    try {
      const res = await api.getAdminTeacherClassPrompts();
      setData(res);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load teacher morning class alerts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleDispatchDue = async () => {
    setDispatching(true);
    setError('');
    setFeedback('');
    try {
      const res = await api.dispatchDueTeacherClassPrompts();
      setFeedback(res.message);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run 12-hour alert dispatch.');
    } finally {
      setDispatching(false);
    }
  };

  const handleSendSingle = async (prompt: TeacherClassPromptRecord) => {
    setSendingId(prompt.id);
    setError('');
    setFeedback('');
    try {
      const res = await api.sendTeacherClassPromptWhatsapp(prompt.id);
      setFeedback(res.message);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send WhatsApp reminder.');
    } finally {
      setSendingId('');
    }
  };

  return (
    <section className="bg-white rounded-xl border border-brand-navy/10 p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand-navy/10 pb-4">
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-gold flex items-center gap-1.5">
            <Sunrise className="w-3.5 h-3.5" />
            Teacher Morning Prompts &amp; 12-Hour WhatsApp Alerts
          </p>
          <h3 className="font-serif text-xl font-bold text-brand-navy">
            Faculty Class Readiness &amp; WhatsApp Dispatch Monitor
          </h3>
          <p className="text-xs text-brand-navy/65">
            Tracks verified teachers scheduled today or within the next 12 hours (Ghana GMT). Provider:{' '}
            <strong className="text-brand-navy">{data?.whatsappProviderName || 'Checking...'}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy text-brand-navy px-3 py-2 rounded-lg text-xs font-semibold transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            type="button"
            disabled={dispatching}
            onClick={handleDispatchDue}
            className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            {dispatching ? 'Checking...' : 'Run 12-Hour Dispatch'}
          </button>
        </div>
      </div>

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

      {loading ? (
        <p className="text-xs text-brand-navy/60 py-3">Loading active teacher class alerts...</p>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10">
              <p className="text-brand-navy/60">Classes Today</p>
              <p className="font-serif text-2xl font-bold text-brand-navy tabular-nums mt-0.5">
                {data.summary?.classesTodayCount ?? 0}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10">
              <p className="text-brand-navy/60">WhatsApp Sent</p>
              <p className="font-serif text-2xl font-bold text-emerald-700 tabular-nums mt-0.5">
                {data.summary?.whatsappSentCount ?? 0}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10">
              <p className="text-brand-navy/60">Teachers Confirmed</p>
              <p className="font-serif text-2xl font-bold text-brand-navy tabular-nums mt-0.5">
                {data.summary?.acknowledgedCount ?? 0}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10">
              <p className="text-brand-navy/60">Missing WhatsApp #</p>
              <p className="font-serif text-2xl font-bold text-amber-800 tabular-nums mt-0.5">
                {data.summary?.missingPhoneCount ?? 0}
              </p>
            </div>
          </div>

          {!Array.isArray(data.prompts) || data.prompts.length === 0 ? (
            <p className="text-xs text-brand-navy/65 py-3">
              No verified teachers have classes scheduled today or within the next 12 hours.
            </p>
          ) : (
            <div className="divide-y divide-brand-navy/10 rounded-xl border border-brand-navy/10 bg-brand-offwhite/40">
              {data.prompts.map((p) => (
                <div
                  key={p.id}
                  className="p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-brand-navy">{p.teacherName}</span>
                      <span className="text-brand-navy/40">·</span>
                      <span className="font-semibold text-brand-gold">
                        {p.subjectName} ({p.className || p.level})
                      </span>
                      <span className="text-brand-navy/40">·</span>
                      <span className="tabular-nums text-brand-navy/75 inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-brand-gold" />
                        {p.occurrenceDate} {p.classTimeLabel}
                      </span>
                    </div>
                    <p className="text-brand-navy/70">
                      {p.topic} · WhatsApp: <span className="font-mono">{p.teacherPhone || 'Not set'}</span> · 12h
                      Trigger: {formatGhanaDateTime(p.triggerAtIso)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-1 rounded border text-[11px] font-semibold ${
                        p.acknowledgedAt
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-white text-brand-navy/70 border-brand-navy/15'
                      }`}
                    >
                      {p.acknowledgedAt ? 'Teacher Confirmed' : 'Awaiting Confirmation'}
                    </span>

                    <span
                      className={`px-2 py-1 rounded border text-[11px] font-semibold ${
                        p.whatsappStatus === 'sent'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : p.whatsappStatus === 'missing_phone' || p.whatsappStatus === 'failed'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-amber-50 text-amber-900 border-amber-200'
                      }`}
                    >
                      {p.whatsappStatus === 'sent'
                        ? 'WhatsApp Sent'
                        : p.whatsappStatus === 'ready_manual'
                          ? 'Ready for WhatsApp'
                          : p.whatsappStatus === 'missing_phone'
                            ? 'No Phone'
                            : p.whatsappStatus === 'scheduled'
                              ? 'Scheduled (12h)'
                              : p.whatsappStatus}
                    </span>

                    {data.whatsappProviderConfigured ? (
                      <button
                        type="button"
                        disabled={sendingId === p.id || !p.teacherPhone}
                        onClick={() => handleSendSingle(p)}
                        className="inline-flex items-center gap-1 bg-brand-navy hover:bg-brand-gold text-white px-2.5 py-1.5 rounded-md text-[11px] font-semibold disabled:opacity-50"
                      >
                        <MessageCircle className="w-3 h-3" />
                        {sendingId === p.id ? 'Sending...' : 'Send WhatsApp'}
                      </button>
                    ) : (
                      p.whatsappClickUrl && (
                        <a
                          href={p.whatsappClickUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 rounded-md text-[11px] font-semibold"
                        >
                          <MessageCircle className="w-3 h-3" />
                          WhatsApp
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : null}
    </section>
  );
};

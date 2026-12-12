import React, { useEffect, useState } from 'react';
import { Cake, CheckCircle2, Eye, EyeOff, Lock, Save } from 'lucide-react';
import { api } from '../../lib/api';
import { getTodayGhanaDate } from '../../lib/time';
import { useAuth } from '../../context/AuthContext';

interface BirthdayProfileCardProps {
  onUpdated?: () => void;
}

export const BirthdayProfileCard: React.FC<BirthdayProfileCardProps> = ({ onUpdated }) => {
  const { user, refreshMe } = useAuth();
  const [dateOfBirth, setDateOfBirth] = useState(user?.dateOfBirth || '');
  const [birthdayVisibility, setBirthdayVisibility] = useState(user?.birthdayVisibility !== false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setDateOfBirth(user?.dateOfBirth || '');
    setBirthdayVisibility(user?.birthdayVisibility !== false);
  }, [user?.dateOfBirth, user?.birthdayVisibility]);

  if (!user || (user.role !== 'student' && user.role !== 'instructor')) {
    return null;
  }

  const hasChanges =
    dateOfBirth !== (user.dateOfBirth || '') ||
    birthdayVisibility !== (user.birthdayVisibility !== false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback('');
    setError('');
    try {
      const res = await api.updateProfileBirthday({
        dateOfBirth: dateOfBirth.trim(),
        birthdayVisibility,
      });
      await refreshMe();
      setFeedback(res.message || 'Birthday preferences saved.');
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save birthday preferences.');
    } finally {
      setSaving(false);
    }
  };

  const maxDateIso = getTodayGhanaDate();

  return (
    <section className="bg-white rounded-2xl border border-brand-navy/10 p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-brand-navy/10">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-offwhite border border-brand-gold/30 flex items-center justify-center shrink-0">
            <Cake className="w-5 h-5 text-brand-gold" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-gold">
              Birthday &amp; Privacy Settings
            </p>
            <h3 className="font-serif text-lg font-bold text-brand-navy">
              My Birthday Preferences
            </h3>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-navy/65">
          {birthdayVisibility ? (
            <>
              <Eye className="w-3.5 h-3.5 text-emerald-700" />
              Celebration visible
            </>
          ) : (
            <>
              <EyeOff className="w-3.5 h-3.5 text-brand-navy/50" />
              Hidden from portal
            </>
          )}
        </span>
      </div>

      {feedback && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4 items-start">
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold text-brand-navy">Date of Birth</span>
            <input
              type="date"
              min="1920-01-01"
              max={maxDateIso}
              value={dateOfBirth}
              onChange={(e) => {
                setDateOfBirth(e.target.value);
                setFeedback('');
              }}
              className="w-full min-h-11 px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white tabular-nums"
            />
            <span className="block text-[11px] text-brand-navy/60">
              Detected automatically each year in Ghana local time (Africa/Accra).
            </span>
          </label>

          <div className="space-y-2 sm:pt-6">
            <label className="flex items-start gap-3 p-3 rounded-xl bg-brand-offwhite border border-brand-navy/10 cursor-pointer">
              <input
                type="checkbox"
                checked={birthdayVisibility}
                onChange={(e) => {
                  setBirthdayVisibility(e.target.checked);
                  setFeedback('');
                }}
                className="mt-0.5 w-4 h-4 rounded border-brand-navy/30 accent-brand-navy shrink-0"
              />
              <span className="space-y-0.5">
                <span className="block text-xs font-semibold text-brand-navy">
                  Celebrate my birthday publicly on B.H.G
                </span>
                <span className="block text-[11px] text-brand-navy/65 leading-relaxed">
                  Show a birthday banner on my birthday and include me in Upcoming Birthdays.
                </span>
              </span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-brand-navy/10">
          <p className="text-[11px] text-brand-navy/65 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-brand-gold shrink-0" />
            Privacy protected: your birth year and full date of birth are never displayed publicly.
          </p>
          <button
            type="submit"
            disabled={saving || !hasChanges}
            className="min-h-11 inline-flex items-center gap-2 bg-brand-navy hover:bg-brand-gold disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>
    </section>
  );
};

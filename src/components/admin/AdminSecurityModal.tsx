import React, { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { api, type AdminSecurityStatusResponse } from '../../lib/api';
import { formatGhanaDateTime } from '../../lib/time';
import type { PublicUser } from '../../types/lms';

interface AdminSecurityModalProps {
  open: boolean;
  onClose: () => void;
  onPasscodeRotated: (token: string, user: PublicUser, message: string) => Promise<void>;
}

export const AdminSecurityModal: React.FC<AdminSecurityModalProps> = ({
  open,
  onClose,
  onPasscodeRotated,
}) => {
  const [status, setStatus] = useState<AdminSecurityStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscodes, setShowPasscodes] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingStatus(true);
    setError('');
    setSuccess('');
    setCurrentPasscode('');
    setNewPasscode('');
    setConfirmPasscode('');
    api
      .getAdminSecurityStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to load administrator security status.');
        }
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!currentPasscode) {
      setError('Enter your current administrator passcode.');
      return;
    }
    if (newPasscode.trim().length < 8) {
      setError('New administrator passcode must be at least 8 characters.');
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setError('New passcode and confirmation do not match.');
      return;
    }
    if (newPasscode === currentPasscode) {
      setError('New passcode must be different from your current passcode.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.changeAdminPasscode({
        currentPasscode,
        newPasscode,
      });
      await onPasscodeRotated(res.token, res.user, res.message);
      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      setSuccess(res.message);
      const updatedStatus = await api.getAdminSecurityStatus();
      setStatus(updatedStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update administrator passcode.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-navy/70 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-security-modal-title"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-brand-navy/15 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-brand-offwhite border-b border-brand-navy/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-brand-gold shrink-0" />
            <div>
              <h2 id="admin-security-modal-title" className="font-serif text-lg font-bold text-brand-navy">
                Administrator Credential Security
              </h2>
              <p className="text-xs text-brand-navy/60">
                Single authoritative passcode enforcement and session rotation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close security modal"
            className="p-1.5 rounded-lg hover:bg-brand-navy/10 text-brand-navy"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {loadingStatus ? (
            <div className="py-8 flex flex-col items-center gap-3 text-center">
              <div className="w-6 h-6 rounded-full border-2 border-brand-navy/20 border-t-brand-gold animate-spin" />
              <p className="text-xs text-brand-navy/60 font-medium">Loading security configuration...</p>
            </div>
          ) : (
            <>
              {status && (
                <div className="p-4 rounded-xl bg-brand-offwhite border border-brand-navy/10 space-y-2 text-xs text-brand-navy/80">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-brand-navy">Active Credential Source</span>
                    <span className="font-mono text-[11px] font-semibold text-brand-navy">
                      {status.authMode === 'env' ? 'Environment Variable' : `Database Hash (v${status.credentialVersion})`}
                    </span>
                  </div>
                  <p>{status.activeCredentialSource}</p>
                  {status.passcodeUpdatedAt && (
                    <p className="text-brand-navy/60">
                      Last updated: <span className="font-medium text-brand-navy">{formatGhanaDateTime(status.passcodeUpdatedAt)}</span>
                    </p>
                  )}
                  <p className="text-brand-navy/60">
                    Only this single credential can unlock the Administration Console. Changing it immediately invalidates all prior passcodes and older administrator sessions.
                  </p>
                  {status.duplicateAdminUsersCount > 0 && (
                    <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5 mt-2">
                      Note: {status.duplicateAdminUsersCount} legacy administrator user record(s) exist in the directory and are automatically blocked from signing in via student/teacher login.
                    </p>
                  )}
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">{error}</div>
              )}
              {success && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                  <span>{success}</span>
                </div>
              )}

              {status?.canChangePasscodeInConsole ? (
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-brand-navy flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-brand-gold" /> Change Administrator Passcode
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowPasscodes((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-navy/70 hover:text-brand-navy"
                    >
                      {showPasscodes ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {showPasscodes ? 'Hide' : 'Show'}
                    </button>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-brand-navy">Current Passcode</span>
                    <input
                      required
                      type={showPasscodes ? 'text' : 'password'}
                      value={currentPasscode}
                      onChange={(e) => setCurrentPasscode(e.target.value)}
                      autoComplete="current-password"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="Enter current administrator passcode"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-brand-navy">New Passcode (min 8 characters)</span>
                    <input
                      required
                      minLength={8}
                      type={showPasscodes ? 'text' : 'password'}
                      value={newPasscode}
                      onChange={(e) => setNewPasscode(e.target.value)}
                      autoComplete="new-password"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="Enter a strong new administrator passcode"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-semibold text-brand-navy">Confirm New Passcode</span>
                    <input
                      required
                      minLength={8}
                      type={showPasscodes ? 'text' : 'password'}
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      autoComplete="new-password"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm"
                      placeholder="Re-enter new administrator passcode"
                    />
                  </label>

                  <div className="flex items-center justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy hover:border-brand-navy"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 bg-brand-navy hover:bg-brand-gold text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors disabled:opacity-60"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      {submitting ? 'Updating...' : 'Update Passcode & Revoke Old Sessions'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2 leading-relaxed">
                  <p className="font-semibold">Managed by Server Environment Variable</p>
                  <p>
                    <code className="font-mono font-semibold">ADMIN_PASSCODE</code> is configured in your server
                    environment and acts as the exclusive administrator passcode. Any previously claimed database hash
                    is disabled and purged so two passcodes can never work at the same time.
                  </p>
                  <p>
                    To change the administrator passcode, update <code className="font-mono font-semibold">ADMIN_PASSCODE</code>{' '}
                    across all active hosting environments (Production and Preview) and redeploy. Existing sessions
                    signed under the previous passcode will automatically expire.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { TeacherAssignedClassesResponse, TeacherAssignedClassItem } from '../../types/lms';

export const TeacherAssignedClassesSection: React.FC<{
  onLoadedCount?: (upcomingCount: number, totalCount: number) => void;
}> = ({ onLoadedCount }) => {
  const [data, setData] = useState<TeacherAssignedClassesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [viewMode, setViewMode] = useState<'upcoming' | 'previous' | 'notifications'>('upcoming');
  const [expandedStudentsId, setExpandedStudentsId] = useState<string | null>(null);

  // Notes & Attachments modal
  const [notesTarget, setNotesTarget] = useState<TeacherAssignedClassItem | null>(null);
  const [notesText, setNotesText] = useState('');
  const [instructionsText, setInstructionsText] = useState('');
  const [attTitle, setAttTitle] = useState('');
  const [attUrl, setAttUrl] = useState('');
  const [attNote, setAttNote] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  // Schedule Change Request modal
  const [changeTarget, setChangeTarget] = useState<TeacherAssignedClassItem | null>(null);
  const [reqDate, setReqDate] = useState('');
  const [reqStart, setReqStart] = useState('');
  const [reqEnd, setReqEnd] = useState('');
  const [reqReason, setReqReason] = useState('');
  const [submittingChange, setSubmittingChange] = useState(false);

  const loadAssignedClasses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getTeacherAssignedClasses();
      setData(res);
      onLoadedCount?.(
        res.upcomingClasses.length,
        res.upcomingClasses.length + res.previousClasses.length
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your assigned classes.');
    } finally {
      setLoading(false);
    }
  }, [onLoadedCount]);

  useEffect(() => {
    void loadAssignedClasses();
  }, [loadAssignedClasses]);

  const openNotesModal = (item: TeacherAssignedClassItem) => {
    setNotesTarget(item);
    setNotesText(item.teacherNotes || '');
    setInstructionsText(item.instructions || '');
    setAttTitle('');
    setAttUrl('');
    setAttNote('');
    setError('');
    setNotice('');
  };

  const handleSaveNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notesTarget) return;
    setSavingNotes(true);
    setError('');
    try {
      const res = await api.updateTeacherAssignedClassNotes(notesTarget.id, {
        teacherNotes: notesText,
        instructions: instructionsText,
        newAttachment: attTitle.trim()
          ? { title: attTitle.trim(), url: attUrl.trim() || undefined, note: attNote.trim() || undefined }
          : undefined,
      });
      setNotesTarget(res.schedule);
      setAttTitle('');
      setAttUrl('');
      setAttNote('');
      setNotice(`Saved lesson notes & resources for "${res.schedule.title}".`);
      await loadAssignedClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save lesson notes.');
    } finally {
      setSavingNotes(false);
    }
  };

  const handleRemoveAttachment = async (scheduleId: string, attachmentId: string) => {
    setError('');
    try {
      const res = await api.updateTeacherAssignedClassNotes(scheduleId, {
        removeAttachmentId: attachmentId,
      });
      setNotesTarget(res.schedule);
      await loadAssignedClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove attachment.');
    }
  };

  const openChangeRequestModal = (item: TeacherAssignedClassItem) => {
    setChangeTarget(item);
    setReqDate(item.scheduledDate);
    setReqStart(item.startTime);
    setReqEnd(item.endTime);
    setReqReason('');
    setError('');
    setNotice('');
  };

  const handleSubmitChangeRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeTarget) return;
    setSubmittingChange(true);
    setError('');
    try {
      await api.submitTeacherScheduleChangeRequest(changeTarget.id, {
        requestedDate: reqDate || undefined,
        requestedStartTime: reqStart || undefined,
        requestedEndTime: reqEnd || undefined,
        reason: reqReason,
      });
      setNotice(
        `Schedule change request sent to B.H.G Administration for "${changeTarget.title}". You will be notified once reviewed.`
      );
      setChangeTarget(null);
      await loadAssignedClasses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit schedule change request.');
    } finally {
      setSubmittingChange(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllScheduleNotificationsRead();
      await loadAssignedClasses();
    } catch {
      // ignore non-critical error
    }
  };

  const activeList =
    viewMode === 'upcoming' ? data?.upcomingClasses || [] : data?.previousClasses || [];

  return (
    <section className="bg-white rounded-xl border border-brand-navy/10 p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-brand-navy/10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-gold">
            My Assigned Classes
          </p>
          <h2 className="font-serif text-xl sm:text-2xl font-bold text-brand-navy mt-0.5 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-brand-gold" /> Assigned Lessons &amp; Teaching Schedule
          </h2>
          <p className="text-xs text-brand-navy/65 mt-1">
            Displays only lessons specifically assigned to you by B.H.G Administration, with enrolled student
            rosters, meeting links, lesson notes, and schedule change requests.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAssignedClasses()}
          disabled={loading}
          className="min-h-10 inline-flex items-center gap-1.5 border border-brand-navy/20 hover:border-brand-navy px-3 py-2 rounded-lg text-xs font-semibold text-brand-navy"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Formal Subject Assignments Strip */}
      {(data?.activeSubjectAssignments || []).length > 0 && (
        <div className="flex flex-wrap items-center gap-2 bg-brand-offwhite/70 border border-brand-navy/10 rounded-lg px-3.5 py-2.5">
          <span className="text-xs font-semibold text-brand-navy/70 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-brand-gold" /> Assigned Subjects:
          </span>
          {(data?.activeSubjectAssignments || []).map((asgn) => (
            <span
              key={asgn.id}
              className="text-xs font-semibold bg-white border border-brand-navy/15 text-brand-navy px-2.5 py-0.5 rounded"
            >
              {asgn.subjectName} ({asgn.level})
            </span>
          ))}
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-start justify-between gap-2">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-start justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* View Switcher */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setViewMode('upcoming')}
          className={`min-h-10 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            viewMode === 'upcoming'
              ? 'bg-brand-navy text-white'
              : 'bg-brand-offwhite text-brand-navy/75 hover:text-brand-navy'
          }`}
        >
          Upcoming Assigned Classes ({data?.upcomingClasses.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setViewMode('previous')}
          className={`min-h-10 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            viewMode === 'previous'
              ? 'bg-brand-navy text-white'
              : 'bg-brand-offwhite text-brand-navy/75 hover:text-brand-navy'
          }`}
        >
          Previous &amp; Cancelled ({data?.previousClasses.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setViewMode('notifications')}
          className={`min-h-10 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
            viewMode === 'notifications'
              ? 'bg-brand-navy text-white'
              : 'bg-brand-offwhite text-brand-navy/75 hover:text-brand-navy'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          Notifications
          {(data?.unreadNotificationCount ?? 0) > 0 && (
            <span className="bg-brand-gold text-brand-navy font-bold text-[10px] px-1.5 py-0.5 rounded-full">
              {data?.unreadNotificationCount}
            </span>
          )}
        </button>
      </div>

      {/* Schedule Lists */}
      {loading ? (
        <p className="text-sm text-brand-navy/60 py-8 text-center">Loading your assigned classes...</p>
      ) : viewMode === 'notifications' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-brand-navy/70">
              Schedule Assignments, Updates &amp; Change Request Decisions
            </p>
            {(data?.unreadNotificationCount ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="text-xs font-semibold text-brand-gold hover:underline"
              >
                Mark all as read
              </button>
            )}
          </div>
          {(data?.notifications || []).length === 0 ? (
            <p className="text-sm text-brand-navy/60 text-center py-8 bg-brand-offwhite rounded-lg">
              No schedule notifications yet.
            </p>
          ) : (
            <div className="divide-y divide-brand-navy/10 border border-brand-navy/10 rounded-xl">
              {(data?.notifications || []).map((n) => (
                <div key={n.id} className="p-3.5 space-y-0.5">
                  <p className="text-xs font-semibold text-brand-navy flex items-center gap-1.5">
                    {!n.read && <span className="w-2 h-2 rounded-full bg-brand-gold shrink-0" />}
                    {n.title}
                  </p>
                  <p className="text-xs text-brand-navy/70">{n.message}</p>
                  <p className="text-[11px] text-brand-navy/45">{new Date(n.createdAt).toLocaleString()}</p>
                </div>
              ))}
            </div>
          )}

          {(data?.changeRequests || []).length > 0 && (
            <div className="space-y-2 pt-3 border-t border-brand-navy/10">
              <p className="text-xs font-semibold text-brand-navy">My Schedule Change Requests</p>
              <div className="space-y-2">
                {(data?.changeRequests || []).map((r) => (
                  <div key={r.id} className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <strong>{r.scheduleTitle}</strong>
                      <span className="uppercase font-semibold text-[10px] px-2 py-0.5 rounded bg-white border border-brand-navy/15">
                        {r.status}
                      </span>
                    </div>
                    <p className="text-brand-navy/70 mt-0.5">{r.reason}</p>
                    {r.adminResponseNote && (
                      <p className="text-emerald-800 mt-1">Admin Response: {r.adminResponseNote}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : activeList.length === 0 ? (
        <div className="p-8 rounded-xl bg-brand-offwhite border border-brand-navy/10 text-center space-y-1.5">
          <p className="text-sm font-semibold text-brand-navy">
            {viewMode === 'upcoming'
              ? 'No upcoming assigned classes yet.'
              : 'No previous or cancelled assigned classes.'}
          </p>
          <p className="text-xs text-brand-navy/60">
            When B.H.G Administration assigns a class schedule to you, it will automatically appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {activeList.map((cls) => {
            const rosterOpen = expandedStudentsId === cls.id;
            return (
              <div
                key={cls.id}
                className={`p-4 sm:p-5 rounded-xl border space-y-3 ${
                  cls.status === 'cancelled'
                    ? 'bg-red-50/40 border-red-200'
                    : 'bg-brand-offwhite/45 border-brand-navy/12'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-brand-gold tabular-nums">
                      {cls.subjectName} · {cls.className} ({cls.level}) · {cls.scheduledDate} ·{' '}
                      {cls.startTime}–{cls.endTime} GMT
                    </p>
                    <h3 className="font-serif text-lg font-bold text-brand-navy mt-0.5">{cls.title}</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold bg-white border border-brand-navy/15 px-2.5 py-1 rounded-lg text-brand-navy">
                      <Users className="w-3.5 h-3.5 text-brand-gold" /> {cls.enrolledStudentCount} Student
                      {cls.enrolledStudentCount === 1 ? '' : 's'}
                    </span>
                    <span
                      className={`text-[11px] font-semibold uppercase px-2 py-1 rounded ${
                        cls.status === 'published'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : cls.status === 'cancelled'
                            ? 'bg-red-100 text-red-800 border border-red-200'
                            : 'bg-brand-navy/10 text-brand-navy'
                      }`}
                    >
                      {cls.status}
                    </span>
                  </div>
                </div>

                {cls.description && <p className="text-xs text-brand-navy/75">{cls.description}</p>}
                {cls.instructions && (
                  <p className="text-xs text-brand-navy bg-white p-2.5 rounded-lg border border-brand-navy/10">
                    <strong>Instructions:</strong> {cls.instructions}
                  </p>
                )}
                {cls.teacherNotes && (
                  <p className="text-xs text-brand-navy bg-amber-50/60 p-2.5 rounded-lg border border-amber-200/70">
                    <strong>Lesson Notes:</strong> {cls.teacherNotes}
                  </p>
                )}
                {cls.cancellationReason && (
                  <p className="text-xs text-red-700 bg-red-50 p-2.5 rounded-lg border border-red-200">
                    <strong>Cancellation Notice:</strong> {cls.cancellationReason}
                  </p>
                )}

                {cls.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {cls.attachments.map((att) => (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1.5 text-xs bg-white border border-brand-navy/15 px-2.5 py-1 rounded-lg text-brand-navy"
                      >
                        <Paperclip className="w-3 h-3 text-brand-gold" />
                        {att.url ? (
                          <a
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="hover:underline font-medium"
                          >
                            {att.title}
                          </a>
                        ) : (
                          <span>{att.title}</span>
                        )}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-brand-navy/10">
                  <span className="text-xs text-brand-navy/70">
                    Platform: <strong className="text-brand-navy">{cls.meetingPlatform}</strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedStudentsId(rosterOpen ? null : cls.id)}
                      className="min-h-9 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy hover:border-brand-gold"
                    >
                      <Users className="w-3.5 h-3.5" />
                      {rosterOpen ? 'Hide Students' : `View Students (${cls.enrolledStudentCount})`}
                    </button>

                    {cls.allowTeacherNotes && cls.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => openNotesModal(cls)}
                        className="min-h-9 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs font-semibold text-brand-navy hover:border-brand-gold"
                      >
                        <FileText className="w-3.5 h-3.5" /> Notes &amp; Attachments
                      </button>
                    )}

                    {cls.status === 'published' && (
                      <button
                        type="button"
                        onClick={() => openChangeRequestModal(cls)}
                        className="min-h-9 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                      >
                        <Clock className="w-3.5 h-3.5" /> Request Change
                      </button>
                    )}

                    {cls.status !== 'cancelled' && (
                      <a
                        href={cls.meetingLink}
                        target={cls.meetingLink.startsWith('/') ? undefined : '_blank'}
                        rel={cls.meetingLink.startsWith('/') ? undefined : 'noopener noreferrer'}
                        className="min-h-9 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors"
                      >
                        <Video className="w-3.5 h-3.5" /> Launch / Join Meeting
                        {!cls.meetingLink.startsWith('/') && <ExternalLink className="w-3 h-3" />}
                      </a>
                    )}
                  </div>
                </div>

                {/* Expandable Enrolled Student Roster */}
                {rosterOpen && (
                  <div className="mt-2 p-3.5 rounded-lg bg-white border border-brand-navy/10 space-y-2">
                    <p className="text-xs font-semibold text-brand-navy">
                      Enrolled Approved Students for {cls.subjectName} ({cls.enrolledStudentCount})
                    </p>
                    {cls.enrolledStudents.length === 0 ? (
                      <p className="text-xs text-brand-navy/55">
                        No approved students are currently enrolled in this subject.
                      </p>
                    ) : (
                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {cls.enrolledStudents.map((st) => (
                          <div
                            key={st.id}
                            className="p-2 rounded border border-brand-navy/10 bg-brand-offwhite/60 text-xs"
                          >
                            <p className="font-semibold text-brand-navy">{st.name}</p>
                            <p className="text-[11px] text-brand-navy/60">
                              {st.gradeLevel} · {st.studentCode}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Lesson Notes & Attachments Modal */}
      {notesTarget && (
        <div className="fixed inset-0 z-50 bg-brand-navy/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveNotes}
            className="bg-white rounded-2xl border border-brand-navy/15 shadow-xl max-w-lg w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-serif text-lg font-bold text-brand-navy">
                  Lesson Notes &amp; Attachments
                </h4>
                <p className="text-xs text-brand-navy/65">
                  {notesTarget.subjectName} · {notesTarget.title}
                </p>
              </div>
              <button type="button" onClick={() => setNotesTarget(null)}>
                <X className="w-5 h-5 text-brand-navy/60" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Student Instructions
              </label>
              <textarea
                rows={2}
                value={instructionsText}
                onChange={(e) => setInstructionsText(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Teacher Lesson Notes
              </label>
              <textarea
                rows={4}
                value={notesText}
                onChange={(e) => setNotesText(e.target.value)}
                placeholder="Key formulas, homework guidance, or summary notes for students..."
                className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
              />
            </div>

            <div className="p-3 rounded-lg bg-brand-offwhite border border-brand-navy/10 space-y-2">
              <p className="text-xs font-semibold text-brand-navy">Add Resource / Attachment (Optional)</p>
              <input
                type="text"
                value={attTitle}
                onChange={(e) => setAttTitle(e.target.value)}
                placeholder="Attachment title (e.g. Chapter 4 Worksheet)"
                className="w-full px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs text-brand-navy"
              />
              <input
                type="url"
                value={attUrl}
                onChange={(e) => setAttUrl(e.target.value)}
                placeholder="Resource link (https://...)"
                className="w-full px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs text-brand-navy"
              />
              <input
                type="text"
                value={attNote}
                onChange={(e) => setAttNote(e.target.value)}
                placeholder="Short note about this attachment"
                className="w-full px-3 py-1.5 rounded-lg border border-brand-navy/20 bg-white text-xs text-brand-navy"
              />
            </div>

            {notesTarget.attachments.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-brand-navy">Existing Attachments</p>
                {notesTarget.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 text-xs p-2 rounded bg-brand-offwhite"
                  >
                    <span className="truncate">{att.title}</span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveAttachment(notesTarget.id, att.id)}
                      className="text-red-600 hover:text-red-800"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNotesTarget(null)}
                className="px-4 py-2 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={savingNotes}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> {savingNotes ? 'Saving...' : 'Save Notes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Request Schedule Change Modal */}
      {changeTarget && (
        <div className="fixed inset-0 z-50 bg-brand-navy/55 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitChangeRequest}
            className="bg-white rounded-2xl border border-brand-navy/15 shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="font-serif text-lg font-bold text-brand-navy">Request Schedule Change</h4>
                <p className="text-xs text-brand-navy/65">
                  {changeTarget.subjectName} · {changeTarget.title}
                </p>
              </div>
              <button type="button" onClick={() => setChangeTarget(null)}>
                <X className="w-5 h-5 text-brand-navy/60" />
              </button>
            </div>

            <p className="text-xs text-brand-navy/70">
              Current schedule: <strong>{changeTarget.scheduledDate}</strong> ({changeTarget.startTime}–
              {changeTarget.endTime} GMT). B.H.G Administration reviews and approves all schedule changes.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">Proposed Date</label>
                <input
                  type="date"
                  value={reqDate}
                  onChange={(e) => setReqDate(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">Start</label>
                <input
                  type="time"
                  value={reqStart}
                  onChange={(e) => setReqStart(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-brand-navy mb-1">End</label>
                <input
                  type="time"
                  value={reqEnd}
                  onChange={(e) => setReqEnd(e.target.value)}
                  className="w-full px-2 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-brand-navy mb-1">
                Reason for Change Request
              </label>
              <textarea
                required
                rows={3}
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="Explain why you need to adjust this class timing..."
                className="w-full px-3 py-2 rounded-lg border border-brand-navy/20 text-xs text-brand-navy"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setChangeTarget(null)}
                className="px-4 py-2 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingChange}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" /> {submittingChange ? 'Sending...' : 'Submit Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};

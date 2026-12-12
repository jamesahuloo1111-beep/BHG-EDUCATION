import React, { useState } from 'react';
import { Clock, Eye, EyeOff, FileText, ShieldAlert, X } from 'lucide-react';
import { formatGhanaDateTime } from '../../lib/time';
import type { ExamQuestion, LevelTrack } from '../../types/lms';

interface ExamPreviewModalProps {
  title: string;
  kind: 'examination' | 'quiz';
  subject: string;
  level: LevelTrack;
  instructions: string;
  durationMinutes: number;
  startsAt: string;
  closesAt: string;
  passPercentage: number;
  allowStudentReview: boolean;
  assignedClasses: string[];
  assignedStudentCount: number;
  questions: ExamQuestion[];
  onClose: () => void;
  onPublishNow?: () => void;
  canPublish?: boolean;
  publishing?: boolean;
}

const QUESTION_TYPE_LABELS: Record<ExamQuestion['type'], string> = {
  multiple_choice: 'Multiple Choice',
  true_false: 'True / False',
  fill_in_the_gap: 'Fill-in-the-Gap',
  theory: 'Theory / Essay',
};

export const ExamPreviewModal: React.FC<ExamPreviewModalProps> = ({
  title,
  kind,
  subject,
  level,
  instructions,
  durationMinutes,
  startsAt,
  closesAt,
  passPercentage,
  allowStudentReview,
  assignedClasses,
  assignedStudentCount,
  questions,
  onClose,
  onPublishNow,
  canPublish = true,
  publishing = false,
}) => {
  const [showTeacherKey, setShowTeacherKey] = useState(false);
  const totalMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0);

  return (
    <div
      className="fixed inset-0 z-50 bg-brand-navy/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Examination Preview"
    >
      <div className="bg-brand-offwhite border border-brand-navy/15 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Top Bar */}
        <div className="bg-brand-navy text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold">
              Student View Preview · {kind === 'quiz' ? 'Online Quiz' : 'Online Examination'}
            </p>
            <h2 className="font-serif text-xl font-bold mt-0.5">{title || 'Untitled Examination'}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowTeacherKey((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/25 text-xs font-semibold text-white hover:bg-white/10 transition-colors"
            >
              {showTeacherKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showTeacherKey ? 'Hide Answer Key' : 'Show Answer Key'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-2 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-6 space-y-6 flex-1">
          {/* Instructions & Metadata Header */}
          <div className="bg-white rounded-xl border border-brand-navy/12 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-brand-navy/10">
              <div className="text-xs text-brand-navy/75 space-y-1">
                <p className="font-semibold text-brand-navy">
                  {subject || 'Subject'} · {level}
                </p>
                <p className="tabular-nums">
                  Window: {startsAt ? formatGhanaDateTime(startsAt) : 'Not set'} to{' '}
                  {closesAt ? formatGhanaDateTime(closesAt) : 'Not set'}
                </p>
                <p>
                  Assigned to:{' '}
                  {assignedClasses.length > 0 ? assignedClasses.join(', ') : 'No class selected'}
                  {assignedStudentCount > 0 ? ` · ${assignedStudentCount} individual student(s)` : ''}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold text-brand-navy tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-brand-gold" /> {durationMinutes} mins
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-brand-gold" /> {questions.length} Qs · {totalMarks} marks
                </span>
                <span>Pass: {passPercentage}%</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-gold">
                Instructions Displayed to Students
              </p>
              <p className="text-sm text-brand-navy/85 whitespace-pre-wrap leading-relaxed">
                {instructions || 'No custom instructions provided.'}
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-brand-offwhite border border-brand-navy/10 text-xs text-brand-navy/75 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-brand-gold shrink-0 mt-0.5" />
              <p>
                Examination monitoring active during live attempts: tab switching, window leaving, copy/paste,
                right-click, and screenshot key combinations are logged with timestamps.{' '}
                {allowStudentReview
                  ? 'Students will be allowed to review their answers after submission.'
                  : 'Post-submission answer review is disabled for students.'}
              </p>
            </div>
          </div>

          {/* Questions List */}
          <div className="space-y-4">
            {questions.map((q, index) => (
              <div key={q.id || index} className="bg-white rounded-xl border border-brand-navy/12 p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-brand-navy/10">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-navy/70 tabular-nums">
                    Question {index + 1} · {QUESTION_TYPE_LABELS[q.type]}
                  </span>
                  <span className="text-xs font-semibold text-brand-gold tabular-nums">
                    {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
                  </span>
                </div>

                <p className="text-sm font-medium text-brand-navy whitespace-pre-wrap leading-relaxed">
                  {q.prompt || '(Question text empty)'}
                </p>

                {q.image?.imageUrl && (
                  <figure className="space-y-1.5">
                    <img
                      src={q.image.imageUrl}
                      alt={q.image.caption || `Diagram for Question ${index + 1}`}
                      className="max-h-64 rounded-lg border border-brand-navy/15 object-contain bg-brand-offwhite p-1"
                    />
                    {q.image.caption && (
                      <figcaption className="text-xs text-brand-navy/60">{q.image.caption}</figcaption>
                    )}
                  </figure>
                )}

                {q.type === 'multiple_choice' && (
                  <div className="space-y-2 pt-1">
                    {(q.options || []).map((opt, optIdx) => {
                      const isCorrect = showTeacherKey && q.correctOptionIndex === optIdx;
                      return (
                        <div
                          key={optIdx}
                          className={`px-3.5 py-2.5 rounded-lg border text-sm flex items-center justify-between gap-3 ${
                            isCorrect
                              ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950 font-medium'
                              : 'border-brand-navy/15 bg-brand-offwhite/50 text-brand-navy/85'
                          }`}
                        >
                          <span>
                            <strong className="mr-2 font-mono">{String.fromCharCode(65 + optIdx)}.</strong>
                            {opt || '(Empty option)'}
                          </span>
                          {isCorrect && (
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                              Correct Answer
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {q.type === 'true_false' && (
                  <div className="grid grid-cols-2 gap-3 pt-1 max-w-sm">
                    {[true, false].map((val) => {
                      const isCorrect = showTeacherKey && q.correctBoolean === val;
                      return (
                        <div
                          key={String(val)}
                          className={`px-4 py-2.5 rounded-lg border text-sm font-medium text-center ${
                            isCorrect
                              ? 'border-emerald-500 bg-emerald-50/70 text-emerald-950'
                              : 'border-brand-navy/15 bg-brand-offwhite/50 text-brand-navy/85'
                          }`}
                        >
                          {val ? 'True' : 'False'} {isCorrect ? '(Correct)' : ''}
                        </div>
                      );
                    })}
                  </div>
                )}

                {q.type === 'fill_in_the_gap' && (
                  <div className="space-y-2 pt-1">
                    <div className="px-3.5 py-2.5 rounded-lg border border-dashed border-brand-navy/25 bg-brand-offwhite/50 text-xs text-brand-navy/55">
                      Student types short fill-in-the-gap answer here...
                    </div>
                    {showTeacherKey && (
                      <p className="text-xs text-emerald-800 font-medium">
                        Accepted Answer(s): {(q.acceptedAnswers || []).join(' / ') || 'None specified'}
                        {q.caseSensitive ? ' (Case-sensitive)' : ' (Case-insensitive)'}
                      </p>
                    )}
                  </div>
                )}

                {q.type === 'theory' && (
                  <div className="space-y-2 pt-1">
                    <div className="px-3.5 py-6 rounded-lg border border-dashed border-brand-navy/25 bg-brand-offwhite/50 text-xs text-brand-navy/55">
                      Student writes detailed theory response here (marked manually by teacher)...
                    </div>
                    {showTeacherKey && q.modelAnswer && (
                      <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-200 text-xs text-emerald-950">
                        <strong className="block mb-0.5">Marking Guide / Model Answer:</strong>
                        <span className="whitespace-pre-wrap">{q.modelAnswer}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="bg-white border-t border-brand-navy/10 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-brand-navy/65">
            Verify question wording, diagrams, and marks before publishing to assigned students.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-brand-navy/20 text-xs font-semibold text-brand-navy hover:border-brand-navy transition-colors"
            >
              Back to Editor
            </button>
            {onPublishNow && canPublish && (
              <button
                type="button"
                disabled={publishing}
                onClick={onPublishNow}
                className="px-5 py-2 rounded-lg bg-brand-navy hover:bg-brand-gold text-white text-xs font-semibold transition-colors disabled:opacity-60"
              >
                {publishing ? 'Publishing...' : 'Publish Examination Now'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

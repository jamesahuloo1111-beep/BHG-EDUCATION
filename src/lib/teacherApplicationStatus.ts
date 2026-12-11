import type { TeacherApplication, TeacherApplicationStatus, TeacherVerificationStatus } from '../types/lms';

export const TEACHER_APPLICATION_STATUSES: TeacherApplicationStatus[] = [
  'Pending Review',
  'Under Review',
  'Approved',
  'Rejected',
  'Additional Information Required',
];

export const TEACHER_CLASSES_BY_LEVEL: Record<'Upper Primary' | 'JHS / BECE' | 'SHS / WASSCE', string[]> = {
  'Upper Primary': ['Basic 4', 'Basic 5', 'Basic 6'],
  'JHS / BECE': ['JHS 1', 'JHS 2', 'JHS 3 (BECE)'],
  'SHS / WASSCE': ['SHS 1', 'SHS 2', 'SHS 3 (WASSCE)'],
};

export const HIGHEST_QUALIFICATION_OPTIONS = [
  'Diploma in Basic Education (DBE)',
  'Higher National Diploma (HND)',
  "Bachelor's Degree in Education (B.Ed.)",
  "Bachelor's Degree (B.Sc. / B.A. / B.Com.)",
  'Postgraduate Diploma in Education (PGDE)',
  "Master's Degree (M.Ed. / M.Sc. / M.A. / M.Phil.)",
  'Doctorate (PhD / Ed.D.)',
  'Other Recognized Qualification',
];

/**
 * Resolves the canonical 5-state recruitment status for any TeacherApplication,
 * seamlessly supporting legacy applications that only stored `status`.
 */
export function resolveTeacherApplicationStatus(
  app: Pick<TeacherApplication, 'status' | 'applicationStatus' | 'infoRequestedNote' | 'applicantResponse'> | null | undefined
): TeacherApplicationStatus {
  if (!app) return 'Pending Review';
  if (app.applicationStatus && TEACHER_APPLICATION_STATUSES.includes(app.applicationStatus)) {
    return app.applicationStatus;
  }
  if (app.status === 'Verified') return 'Approved';
  if (app.status === 'Rejected') return 'Rejected';
  if (app.infoRequestedNote && !app.applicantResponse) {
    return 'Additional Information Required';
  }
  return 'Pending Review';
}

export function mapApplicationStatusToTeacherVerification(
  applicationStatus: TeacherApplicationStatus
): TeacherVerificationStatus {
  if (applicationStatus === 'Approved') return 'Verified';
  if (applicationStatus === 'Rejected') return 'Rejected';
  return 'Pending Verification';
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

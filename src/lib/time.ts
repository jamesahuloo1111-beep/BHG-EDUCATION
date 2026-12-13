import type { ReminderLeadMinutes } from '../types/lms';

export function getTodayGhanaDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Accra',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function formatGhanaDateTime(isoString?: string | null): string {
  if (!isoString) return '—';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return String(isoString);
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Africa/Accra',
    }).format(dt);
    return `${formatted} GMT`;
  } catch {
    return dt.toLocaleString();
  }
}

export function formatGhanaTimeOnly(isoString?: string | null): string {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Africa/Accra',
    }).format(dt);
    return `${formatted} GMT`;
  } catch {
    return dt.toLocaleTimeString();
  }
}

export function formatReminderLeadLabel(lead: ReminderLeadMinutes): string {
  if (lead === 0) return 'Immediately upon creation';
  if (lead === 60) return '1 hour before meeting';
  return `${lead} minutes before meeting`;
}

import React, { useEffect, useMemo, useState } from 'react';
import { getTodayGhanaDate } from '../lib/time';

const MONTHS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
] as const;

function getDaysInMonth(year: number, month: number): number {
  if (!month || month < 1 || month > 12) return 31;
  const effectiveYear = year && year >= 1900 ? year : 2000; // leap year fallback so Feb 29 stays selectable before year is picked
  return new Date(Date.UTC(effectiveYear, month, 0)).getUTCDate();
}

function parseIsoParts(value: string): { year: string; month: string; day: string } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value || '').trim());
  if (!match) return { year: '', month: '', day: '' };
  return { year: match[1], month: match[2], day: match[3] };
}

export function formatFullDateOfBirth(isoDate?: string): string {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthEntry = MONTHS[monthIdx];
  if (!monthEntry || !Number.isFinite(day) || !Number.isFinite(year)) return isoDate;
  return `${day} ${monthEntry.label} ${year}`;
}

export interface DateOfBirthFieldProps {
  value: string;
  onChange: (isoDate: string) => void;
  label?: string;
  required?: boolean;
  helperText?: string;
  minYear?: number;
  maxYear?: number;
  compact?: boolean;
  className?: string;
}

export const DateOfBirthField: React.FC<DateOfBirthFieldProps> = ({
  value,
  onChange,
  label = 'Date of Birth (Day, Month & Year)',
  required = false,
  helperText,
  minYear = 1920,
  maxYear,
  compact = false,
  className = '',
}) => {
  const todayGhana = useMemo(() => getTodayGhanaDate(), []);
  const todayParts = useMemo(() => parseIsoParts(todayGhana), [todayGhana]);
  const todayYear = Number(todayParts.year) || new Date().getFullYear();
  const todayMonth = Number(todayParts.month) || 12;
  const todayDay = Number(todayParts.day) || 31;

  const resolvedMaxYear = Math.min(maxYear ?? todayYear, todayYear);
  const resolvedMinYear = Math.min(minYear, resolvedMaxYear);

  const [parts, setParts] = useState<{ year: string; month: string; day: string }>(() =>
    parseIsoParts(value)
  );

  useEffect(() => {
    const parsed = parseIsoParts(value);
    if (value) {
      setParts(parsed);
    } else if (parts.year && parts.month && parts.day) {
      // External reset cleared a previously complete value
      setParts({ year: '', month: '', day: '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const years = useMemo(() => {
    const list: number[] = [];
    for (let y = resolvedMaxYear; y >= resolvedMinYear; y -= 1) {
      list.push(y);
    }
    return list;
  }, [resolvedMaxYear, resolvedMinYear]);

  const selectedYearNum = Number(parts.year) || 0;
  const selectedMonthNum = Number(parts.month) || 0;

  const maxAllowedMonth = selectedYearNum === todayYear ? todayMonth : 12;
  const availableMonths = useMemo(
    () => MONTHS.filter((m) => Number(m.value) <= maxAllowedMonth),
    [maxAllowedMonth]
  );

  const maxDayCount = useMemo(() => {
    const monthDays = getDaysInMonth(selectedYearNum, selectedMonthNum);
    if (selectedYearNum === todayYear && selectedMonthNum === todayMonth) {
      return Math.min(monthDays, todayDay);
    }
    return monthDays;
  }, [selectedYearNum, selectedMonthNum, todayYear, todayMonth, todayDay]);

  const days = useMemo(() => {
    const list: string[] = [];
    for (let d = 1; d <= maxDayCount; d += 1) {
      list.push(String(d).padStart(2, '0'));
    }
    return list;
  }, [maxDayCount]);

  const updatePart = (field: 'day' | 'month' | 'year', nextVal: string) => {
    const next = { ...parts, [field]: nextVal };

    const yNum = Number(next.year) || 0;
    let mNum = Number(next.month) || 0;
    let dNum = Number(next.day) || 0;

    if (yNum === todayYear && mNum > todayMonth) {
      mNum = todayMonth;
      next.month = String(mNum).padStart(2, '0');
    }

    if (dNum > 0) {
      let maxD = getDaysInMonth(yNum, mNum);
      if (yNum === todayYear && mNum === todayMonth) {
        maxD = Math.min(maxD, todayDay);
      }
      if (dNum > maxD) {
        dNum = maxD;
        next.day = String(dNum).padStart(2, '0');
      }
    }

    setParts(next);

    if (next.year && next.month && next.day) {
      onChange(`${next.year}-${next.month}-${next.day}`);
    } else if (value) {
      onChange('');
    }
  };

  const selectClass = compact
    ? 'w-full px-2.5 py-2 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white tabular-nums'
    : 'w-full min-h-11 px-3 py-2.5 rounded-lg border border-brand-navy/20 focus:border-brand-navy outline-none text-sm bg-white tabular-nums';

  const hasPartialSelection =
    !value && Boolean(parts.day || parts.month || parts.year);

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-brand-navy">
          {label}
          {required ? ' *' : ''}
        </span>
        {!required && (parts.day || parts.month || parts.year) && (
          <button
            type="button"
            onClick={() => {
              setParts({ year: '', month: '', day: '' });
              onChange('');
            }}
            className="text-[11px] font-medium text-brand-navy/55 hover:text-brand-navy underline"
          >
            Clear
          </button>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2">
        <select
          aria-label="Birth Day"
          required={required || hasPartialSelection}
          value={parts.day}
          onChange={(e) => updatePart('day', e.target.value)}
          className={selectClass}
        >
          <option value="">Day</option>
          {days.map((d) => (
            <option key={d} value={d}>
              {Number(d)}
            </option>
          ))}
        </select>

        <select
          aria-label="Birth Month"
          required={required || hasPartialSelection}
          value={parts.month}
          onChange={(e) => updatePart('month', e.target.value)}
          className={selectClass}
        >
          <option value="">Month</option>
          {availableMonths.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Birth Year"
          required={required || hasPartialSelection}
          value={parts.year}
          onChange={(e) => updatePart('year', e.target.value)}
          className={selectClass}
        >
          <option value="">Year</option>
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
      </div>
      {hasPartialSelection && (
        <p className="text-[11px] text-amber-700">
          Please select Day, Month, and Year to complete the date of birth.
        </p>
      )}
      {helperText && (
        <p className="text-[11px] text-brand-navy/60 leading-relaxed">{helperText}</p>
      )}
    </div>
  );
};

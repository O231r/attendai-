/**
 * Date/time helpers. Saudi calendar support via Intl
 * (Spec Section 2: `ar-SA-u-ca-islamic-umalqura`).
 */

export const SA_TIMEZONE = 'Asia/Riyadh';

/** YYYY-MM-DD for "today" in the given timezone. */
export function todayInZone(timezone: string = SA_TIMEZONE): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** ISO timestamp for "now" (server clock is authoritative in Live Mode). */
export function nowIso(): string {
  return new Date().toISOString();
}

export function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
}

/** YYYY-MM-DD input value for a Date. */
export function toDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function daysBetween(a: string | Date, b: string | Date): number {
  const da = new Date(a).getTime();
  const db = new Date(b).getTime();
  return Math.round((db - da) / (24 * 3600 * 1000));
}

export function minutesBetween(a: string | Date, b: string | Date): number {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000);
}

export function formatTime(
  iso: string | null | undefined,
  locale: string,
  timezone?: string,
  /**
   * Explicit 12h/24h choice from the viewer's device preference
   * (see lib/timeFormat). Omitted = the locale's own default,
   * which is the behavior the app had before the toggle existed.
   */
  hourCycle?: 'h12' | 'h23'
): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: timezone,
      ...(hourCycle ? { hourCycle } : {}),
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

export function formatDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA' : 'en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

/**
 * Weekday for a table or card heading, where there is room for a word.
 *
 * Parsed as UTC noon rather than midnight: `new Date('2026-01-01')`
 * is midnight local, which in a timezone behind UTC is still the
 * previous day — the classic off-by-one that shifts a whole week
 * of bars.
 */
export function weekdayShort(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(
      locale === 'ar' ? 'ar-SA' : 'en-GB',
      { weekday: 'short', timeZone: 'UTC' }
    ).format(new Date(`${iso}T12:00:00Z`));
  } catch {
    return '';
  }
}

/**
 * Weekday for a seven-column axis. Arabic has no abbreviated weekday —
 * ICU `short` returns the full "الخميس", which clips inside a 37px column
 * on a phone — so the axis takes the one-letter form Arabic calendars
 * already use, while Latin keeps the three-letter one.
 */
export function weekdayAxis(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(
      locale === 'ar' ? 'ar-SA' : 'en-GB',
      { weekday: locale === 'ar' ? 'narrow' : 'short', timeZone: 'UTC' }
    ).format(new Date(`${iso}T12:00:00Z`));
  } catch {
    return '';
  }
}

/** Hijri (Umm al-Qura) display — Saudi calendar. */
export function formatHijri(
  date: Date | string | number,
  locale: string
): string {
  try {
    return new Intl.DateTimeFormat(
      locale === 'ar' ? 'ar-SA-u-ca-islamic-umalqura' : 'en-u-ca-islamic-umalqura',
      { day: 'numeric', month: 'long', year: 'numeric' }
    ).format(new Date(date));
  } catch {
    return '';
  }
}

export function formatCurrency(
  amount: number | null | undefined,
  locale: string
): string {
  if (amount == null) return '—';
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-SA' : 'en-US', {
    style: 'currency',
    currency: 'SAR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatNumber(n: number, locale: string): string {
  return new Intl.NumberFormat(locale === 'ar' ? 'ar-SA' : 'en-US').format(n);
}

/** "2026-11" → "نوفمبر ٢٠٢٦" / "November 2026". */
export function formatMonth(isoMonth: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-SA' : 'en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${isoMonth}-01T00:00:00Z`));
  } catch {
    return isoMonth;
  }
}

/** mm → "1h 25m" style string. */
export function formatMinutes(mins: number, locale: string): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${formatNumber(h, locale)}${locale === 'ar' ? 'س' : 'h'}`);
  if (m > 0 || parts.length === 0) parts.push(`${formatNumber(m, locale)}${locale === 'ar' ? 'د' : 'm'}`);
  return parts.join(' ');
}

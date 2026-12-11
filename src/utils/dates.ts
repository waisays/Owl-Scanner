// dates.ts - Date helpers: ISO timestamps for storage, localized short labels for UI.
import i18n from '../i18n';

/** Current time as an ISO-8601 string (what we store in SQLite and Supabase). */
export const nowIso = (): string => new Date().toISOString();

/** Localized date such as "11 Dec 2026" in the active UI language. */
export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleDateString(i18n.language, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Localized date and time such as "11 Dec 2026, 14:30" (used in default titles). */
export function formatDateTime(date: Date = new Date()): string {
  try {
    return date.toLocaleString(i18n.language, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

/** Which part of the day it is, used for the friendly home greeting. */
export function dayPart(date: Date = new Date()): DayPart {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 22) return 'evening';
  return 'night';
}

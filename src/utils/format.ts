// format.ts - Locale-aware number, size and percent formatting for the UI. Everything uses
// Intl with the ACTIVE app language (i18n.language), so "1.234" (de), "1,234" (en) and
// Arabic or Devanagari digits follow the user's choice. Each helper falls back to plain
// ASCII output if the device's Intl data cannot handle the request.
import i18n from '../i18n';

const locale = (): string => i18n.language || 'en';

/** Whole or decimal number in the active locale, e.g. 1234.5 -> "1.234,5" in German. */
export function formatNumber(value: number, maximumFractionDigits = 0): string {
  try {
    return new Intl.NumberFormat(locale(), { maximumFractionDigits }).format(value);
  } catch {
    return value.toFixed(maximumFractionDigits);
  }
}

const BYTE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;
const BYTE_FALLBACK = ['B', 'KB', 'MB', 'GB'] as const;

/** Human readable size such as "3.4 MB" / "3,4 MB" / "3,4 МБ" (1 KB = 1024 bytes). */
export function formatBytes(bytes: number): string {
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 ? 0 : 1;
  try {
    return new Intl.NumberFormat(locale(), {
      style: 'unit',
      unit: BYTE_UNITS[unit],
      unitDisplay: 'short',
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    // Older Intl without unit support: localized number + short Latin unit.
    return `${formatNumber(value, digits)} ${BYTE_FALLBACK[unit]}`;
  }
}

/** A share as a localized whole number for "{{percent}} %" style strings. */
export function formatPercentValue(ratio: number): string {
  return formatNumber(Math.round(ratio * 100));
}

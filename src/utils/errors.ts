// errors.ts - App error type carrying an i18n message key, plus helpers that turn any
// thrown value into something safe to log and show to the user.
import i18n from '../i18n';
import { ApiError } from '../services/api';

export type ErrorKey =
  | 'errors.generic'
  | 'errors.database'
  | 'errors.storage'
  | 'errors.startup'
  | 'errors.scanner'
  | 'errors.import'
  | 'errors.pdfRead'
  | 'errors.notFound'
  | 'errors.editor'
  | 'errors.ocr'
  | 'errors.translate'
  | 'errors.pdfExport'
  | 'errors.pdfLocked'
  | 'errors.pdfRender'
  | 'errors.eraseTooLarge'
  | 'errors.officeExport'
  | 'errors.officeNeedsScan'
  | 'errors.codeRead'
  | 'errors.imageExport'
  | 'errors.share'
  | 'errors.shareUnavailable'
  | 'errors.fullAppOnly';

export class AppError extends Error {
  readonly key: ErrorKey;
  readonly cause?: unknown;

  constructor(key: ErrorKey, cause?: unknown) {
    super(cause instanceof Error ? cause.message : key);
    this.name = 'AppError';
    this.key = key;
    this.cause = cause;
  }
}

/** Translated, user-facing message for any error value. */
export function userMessage(error: unknown): string {
  if (error instanceof AppError) return i18n.t(error.key);
  // Backend failures: one translated message per kind (offline, timeout, server, ...).
  if (error instanceof ApiError) return i18n.t(`errors.api.${error.kind}`);
  return i18n.t('errors.generic');
}

/** Logs an error with context in development builds. */
export function logError(context: string, error: unknown): void {
  if (__DEV__) {
    console.warn(`[owl] ${context}:`, error);
  }
}

// usage.ts - Daily task counter: pure rules plus the call to the server hook
// (backend/pb_hooks/usage.pb.js). A "task" is one processing action that produced a result
// (see src/config/plans.ts). The server is the source of truth; the app keeps a local copy
// so it also works offline:
//   - tasks done offline are remembered as "unsent" and reported one by one later
//   - the day is the UTC day, the same as on the server
//   - Pro (server answer or users.plan) is unlimited
import { FREE_DAILY_TASKS } from '../config/plans';
import { ApiError, apiRequest } from './api';

/** Local copy of today's counter for one account. */
export type UsageState = {
  userId: string | null;
  /** UTC day (YYYY-MM-DD) the counter belongs to. */
  day: string;
  /** Tasks used today as far as the app knows (server count + unsent). */
  used: number;
  /** Tasks done while the server could not be reached, still to be reported. */
  unsent: number;
  /** Last known Pro status from the server. */
  pro: boolean;
};

export const emptyUsage = (userId: string | null, day: string): UsageState => ({
  userId,
  day,
  used: 0,
  unsent: 0,
  pro: false,
});

/** UTC day as YYYY-MM-DD (the server counts per UTC day). */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/** ms timestamp of the next UTC midnight, when free tasks come back. */
export function nextResetAt(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

/** Starts a fresh counter when the day or the account changed. */
export function normalize(state: UsageState, userId: string | null, now: number): UsageState {
  const day = utcDay(now);
  if (state.userId !== userId) return emptyUsage(userId, day);
  if (state.day !== day) return { ...emptyUsage(userId, day), pro: state.pro };
  return state;
}

/** Free tasks left today; null = unlimited (Pro). */
export function remainingTasks(state: UsageState, pro: boolean): number | null {
  if (pro) return null;
  return Math.max(0, FREE_DAILY_TASKS - state.used);
}

export function canStartTask(state: UsageState, pro: boolean): boolean {
  return pro || state.used < FREE_DAILY_TASKS;
}

/** Server answer of POST /api/owl/usage/consume. */
export type ConsumeResult =
  | { kind: 'counted'; count: number; pro: boolean }
  | { kind: 'limit'; count: number }
  /** Server hook not installed: only the local counter applies. */
  | { kind: 'noHook' };

/** Reports one finished task. Throws ApiError for network/server trouble (retry later). */
export async function consumeRemote(token: string): Promise<ConsumeResult> {
  try {
    const res = await apiRequest<{ count?: unknown; pro?: unknown }>('/api/owl/usage/consume', {
      method: 'POST',
      token,
    });
    return { kind: 'counted', count: typeof res.count === 'number' ? res.count : 0, pro: res.pro === true };
  } catch (e) {
    if (e instanceof ApiError && e.kind === 'rateLimit' && e.code === 'daily_limit') {
      return { kind: 'limit', count: FREE_DAILY_TASKS };
    }
    if (e instanceof ApiError && e.kind === 'notFound') return { kind: 'noHook' };
    throw e;
  }
}

/**
 * Applies one server answer to the local state (one unsent task was reported).
 * 'limit': the server refused, so the remaining unsent tasks are dropped and the day is full.
 */
export function applyConsume(state: UsageState, result: ConsumeResult): UsageState {
  if (result.kind === 'limit') return { ...state, unsent: 0, used: Math.max(state.used, result.count) };
  const unsent = Math.max(0, state.unsent - 1);
  if (result.kind === 'noHook') return { ...state, unsent };
  return { ...state, unsent, pro: result.pro, used: result.count + unsent };
}

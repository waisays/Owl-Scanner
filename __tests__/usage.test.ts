// usage.test.ts - Daily task counter in the app: UTC day rules, Pro, the gate, reporting
// to the server hook (counted / daily_limit / hook missing / offline) and offline tasks
// reported later.
import { FREE_DAILY_TASKS } from '../src/config/plans';
import { setApiBaseUrl } from '../src/services/api';
import {
  applyConsume,
  canStartTask,
  emptyUsage,
  nextResetAt,
  normalize,
  remainingTasks,
  utcDay,
} from '../src/services/usage';
import { useAuthStore } from '../src/store/authStore';
import { useUsageStore } from '../src/store/usageStore';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-secure-store', () => ({
  getItemAsync: () => Promise.resolve(null),
  setItemAsync: () => Promise.resolve(),
  deleteItemAsync: () => Promise.resolve(),
}));

const USER = { id: 'u1', email: 'owl@example.com', name: 'Owl', language: 'en', verified: true, plan: 'free' as const, planUntil: null };
const signIn = (id = 'u1', plan: 'free' | 'pro' = 'free') =>
  useAuthStore.setState({ status: 'signedIn', session: { token: 'tok', user: { ...USER, id, plan } } });

type Reply = [number, unknown] | 'offline';
let consumeReplies: Reply[] = [];
let usageReply: Reply = [404, { message: 'Not found' }];
let consumeCalls = 0;

beforeEach(() => {
  setApiBaseUrl('https://pb.test');
  consumeReplies = [];
  consumeCalls = 0;
  usageReply = [404, { message: 'Not found' }];
  global.fetch = jest.fn((url: string, init: RequestInit) => {
    let reply: Reply = 'offline';
    if (url.endsWith('/api/owl/usage/consume') && init.method === 'POST') {
      consumeCalls += 1;
      reply = consumeReplies.shift() ?? 'offline';
    } else if (url.endsWith('/api/owl/usage')) reply = usageReply;
    if (reply === 'offline') return Promise.reject(new TypeError('Network request failed'));
    return Promise.resolve(new Response(JSON.stringify(reply[1]), { status: reply[0] }));
  }) as unknown as typeof fetch;
  signIn();
  useUsageStore.setState({ ...emptyUsage('u1', utcDay(Date.now())) });
});

describe('rules', () => {
  const NOON = Date.UTC(2026, 11, 15, 12, 0);

  it('uses the UTC day and resets at UTC midnight', () => {
    expect(utcDay(NOON)).toBe('2026-12-15');
    expect(nextResetAt(NOON)).toBe(Date.UTC(2026, 11, 16));
    expect(nextResetAt(Date.UTC(2026, 11, 31, 23, 59))).toBe(Date.UTC(2027, 0, 1));
  });

  it('starts a new counter on a new day (keeping Pro) or another account', () => {
    const s = { ...emptyUsage('u1', '2026-12-14'), used: 20, unsent: 2, pro: true };
    expect(normalize(s, 'u1', NOON)).toEqual({ ...emptyUsage('u1', '2026-12-15'), pro: true });
    expect(normalize({ ...s, day: '2026-12-15' }, 'u2', NOON)).toEqual(emptyUsage('u2', '2026-12-15'));
    const same = { ...s, day: '2026-12-15' };
    expect(normalize(same, 'u1', NOON)).toBe(same);
  });

  it('allows the free tasks, then stops; Pro is unlimited', () => {
    const s = emptyUsage('u1', '2026-12-15');
    expect(remainingTasks(s, false)).toBe(FREE_DAILY_TASKS);
    expect(canStartTask({ ...s, used: FREE_DAILY_TASKS - 1 }, false)).toBe(true);
    expect(canStartTask({ ...s, used: FREE_DAILY_TASKS }, false)).toBe(false);
    expect(remainingTasks({ ...s, used: 99 }, false)).toBe(0);
    expect(canStartTask({ ...s, used: 99 }, true)).toBe(true);
    expect(remainingTasks(s, true)).toBeNull();
  });

  it('applies server answers', () => {
    const s = { ...emptyUsage('u1', '2026-12-15'), used: 5, unsent: 2 };
    expect(applyConsume(s, { kind: 'counted', count: 4, pro: false })).toMatchObject({ used: 5, unsent: 1 });
    expect(applyConsume(s, { kind: 'limit', count: FREE_DAILY_TASKS })).toMatchObject({ used: FREE_DAILY_TASKS, unsent: 0 });
    expect(applyConsume(s, { kind: 'noHook' })).toMatchObject({ used: 5, unsent: 1 });
  });
});

describe('usage store', () => {
  it('counts a task and reports it to the server', async () => {
    consumeReplies = [[200, { allowed: true, count: 7, remaining: 13, pro: false }]];
    await useUsageStore.getState().record();
    expect(consumeCalls).toBe(1);
    expect(useUsageStore.getState()).toMatchObject({ used: 7, unsent: 0 });
    expect(useUsageStore.getState().remaining()).toBe(FREE_DAILY_TASKS - 7);
  });

  it('keeps offline tasks and reports them later, one request each', async () => {
    await useUsageStore.getState().record();
    await useUsageStore.getState().record();
    expect(useUsageStore.getState()).toMatchObject({ used: 2, unsent: 2 });
    consumeReplies = [
      [200, { count: 1, pro: false }],
      [200, { count: 2, pro: false }],
    ];
    await useUsageStore.getState().flush();
    expect(useUsageStore.getState()).toMatchObject({ used: 2, unsent: 0 });
    expect(consumeCalls).toBe(4); // 2 failed while offline + 2 later
  });

  it('closes the day when the server says daily_limit', async () => {
    consumeReplies = [[429, { code: 'daily_limit', allowed: false, count: FREE_DAILY_TASKS }]];
    await useUsageStore.getState().record();
    expect(useUsageStore.getState().used).toBe(FREE_DAILY_TASKS);
    expect(useUsageStore.getState().canStart()).toBe(false);
  });

  it('uses only the local counter when the server hook is missing', async () => {
    for (let i = 0; i < FREE_DAILY_TASKS; i += 1) {
      consumeReplies = [[404, { message: 'Not found' }]];
      await useUsageStore.getState().record();
    }
    expect(useUsageStore.getState()).toMatchObject({ used: FREE_DAILY_TASKS, unsent: 0 });
    expect(useUsageStore.getState().canStart()).toBe(false);
  });

  it('refresh takes the server count plus unsent tasks, and Pro from the server', async () => {
    useUsageStore.setState({ used: 1, unsent: 1 });
    usageReply = [200, { count: 9, limit: null, remaining: null, pro: true }];
    await useUsageStore.getState().refresh(); // flush fails (offline), unsent stays
    expect(useUsageStore.getState()).toMatchObject({ used: 10, unsent: 1, pro: true });
    expect(useUsageStore.getState().canStart()).toBe(true);
    expect(useUsageStore.getState().remaining()).toBeNull();
  });

  it('treats users.plan = pro as unlimited and resets for another account', () => {
    useUsageStore.setState({ used: FREE_DAILY_TASKS });
    expect(useUsageStore.getState().canStart()).toBe(false);
    signIn('u1', 'pro');
    expect(useUsageStore.getState().canStart()).toBe(true);
    signIn('u2');
    expect(useUsageStore.getState().canStart()).toBe(true);
    expect(useUsageStore.getState()).toMatchObject({ userId: 'u2', used: 0 });
  });
});

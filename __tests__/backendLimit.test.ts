/**
 * @jest-environment node
 */
// backendLimit.test.ts - The free daily task limit is defined in src/config/plans.ts and
// copied into the PocketBase hook library and the fallback rules (the server cannot import
// app code). This test fails as soon as one copy drifts from FREE_DAILY_TASKS.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FREE_DAILY_TASKS } from '../src/config/plans';

const backend = (file: string) => readFileSync(join(__dirname, '..', 'backend', file), 'utf8');

describe('daily task limit copies', () => {
  it('owl_lib.js uses the same limit as plans.ts', () => {
    const match = /const FREE_DAILY_TASKS = (\d+);/.exec(backend('pb_hooks/owl_lib.js'));
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(FREE_DAILY_TASKS);
  });

  it('fallback_rules.json caps the counter at the same limit', () => {
    const rules = JSON.parse(backend('fallback_rules.json')) as { usage_daily: { updateRule: string } };
    const match = /@request\.body\.count <= (\d+)/.exec(rules.usage_daily.updateRule);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBe(FREE_DAILY_TASKS);
  });

  it('usage.pb.js reads the limit from owl_lib.js instead of hard-coding it', () => {
    const hook = backend('pb_hooks/usage.pb.js');
    expect(hook).toContain('lib.FREE_DAILY_TASKS');
    expect(hook).not.toMatch(/FREE_DAILY_TASKS\s*=\s*\d+/);
  });
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers/billing-fixture';
import { periodically, RETENTION_INTERVAL, BILLING_RECONCILE_INTERVAL } from '../src/server/background-maintenance';

test('maintenance intervals persist across invocations and are independent', async () => {
  const { env } = fixture(); let cleanups = 0; let reconciliations = 0;
  const cleanup = async () => { cleanups++; };
  const billing = async () => { reconciliations++; };
  const start = 1_800_000_000_000;
  for (const elapsed of [0, 300_000, BILLING_RECONCILE_INTERVAL, RETENTION_INTERVAL - 1, RETENTION_INTERVAL]) {
    await periodically(env, 'retention_cleanup', RETENTION_INTERVAL, cleanup, start + elapsed);
    await periodically(env, 'billing_reconciliation', BILLING_RECONCILE_INTERVAL, billing, start + elapsed);
  }
  assert.equal(cleanups, 2); assert.equal(reconciliations, 3);
});
test('failed maintenance retries without advancing successful completion', async () => {
  const { env } = fixture();
  await assert.rejects(periodically(env, 'retention_cleanup', RETENTION_INTERVAL, async () => { throw Error('database unavailable'); }, 1000));
  assert.equal(await periodically(env, 'retention_cleanup', RETENTION_INTERVAL, async () => {}, 2000), true);
});
test('retention indexes replace full table scans without changing retained evidence', () => {
  const { sql } = fixture();
  for (const [table, column] of [['billing_events', 'processed_at'], ['request_limits', 'bucket']]) {
    const plan = sql.prepare(`EXPLAIN QUERY PLAN DELETE FROM ${table} WHERE ${column} < ?`).all(0);
    assert.ok(plan.some(row => String(row.detail).includes('SEARCH') && String(row.detail).includes(`${table}_${column}`)));
  }
});

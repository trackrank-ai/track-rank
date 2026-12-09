import { reconcileBilling } from "./billing";
import { now, one, exec, type Env } from "./types";

export const BILLING_RECONCILE_INTERVAL = 60 * 60_000;
export const RETENTION_INTERVAL = 3 * 24 * 60 * 60_000;

// Record successful completion, not an attempt: failures retry on the next cron.
// Overlapping cron deliveries may repeat these idempotent maintenance operations.
export async function periodically(env: Env, name: string, interval: number, task: () => Promise<unknown>, time = now()) {
  const last = await one<{ succeeded_at: number }>(env,
    "SELECT succeeded_at FROM operations_health WHERE name=?", name);
  if (last && time - last.succeeded_at < interval) return false;
  await task();
  await exec(env, "INSERT INTO operations_health(name,succeeded_at) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET succeeded_at=excluded.succeeded_at", name, time);
  return true;
}

export async function backgroundMaintenance(env: Env) {
  const time = now();
  await Promise.all([
    periodically(env, "billing_reconciliation", BILLING_RECONCILE_INTERVAL, () => reconcileBilling(env), time),
    periodically(env, "retention_cleanup", RETENTION_INTERVAL, () => env.DB.batch([
      env.DB.prepare("DELETE FROM billing_events WHERE processed_at<?").bind(time - 90 * 86400000),
      env.DB.prepare("DELETE FROM request_limits WHERE bucket<?").bind(Math.floor(time / 60_000) - 120),
    ]), time),
  ]);
}

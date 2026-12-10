-- Retention must not scan all event/bucket rows, even when nothing expires.
CREATE INDEX IF NOT EXISTS billing_events_processed_at ON billing_events(processed_at);
CREATE INDEX IF NOT EXISTS request_limits_bucket ON request_limits(bucket);

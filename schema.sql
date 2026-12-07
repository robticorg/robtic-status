-- RobTic Status (Cloudflare D1). Every 5 minutes: one row per service in checks (kept 2 days), the day's tally in daily
-- (kept 90 days, drives the uptime bars), and the current state per service in state (for alerts on change).
CREATE TABLE IF NOT EXISTS checks (ts INTEGER NOT NULL, service TEXT NOT NULL, status TEXT NOT NULL, ms INTEGER);
CREATE INDEX IF NOT EXISTS checks_ts ON checks (ts);
CREATE TABLE IF NOT EXISTS daily (day TEXT NOT NULL, service TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, degraded INTEGER NOT NULL DEFAULT 0, down INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, service));
CREATE TABLE IF NOT EXISTS state (service TEXT PRIMARY KEY, status TEXT NOT NULL, since INTEGER NOT NULL);

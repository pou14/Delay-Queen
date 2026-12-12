CREATE TABLE provider_usage_observations (provider TEXT NOT NULL, period_start INTEGER NOT NULL, period_end INTEGER NOT NULL, observed_at INTEGER NOT NULL, requests INTEGER NOT NULL DEFAULT 0, units_or_micros INTEGER NOT NULL DEFAULT 0, valid_until INTEGER NOT NULL, details TEXT NOT NULL DEFAULT '{}', PRIMARY KEY(provider,period_start,period_end));
CREATE TABLE provider_quota_headers (id TEXT PRIMARY KEY, observed_at INTEGER NOT NULL, reset_at INTEGER, request_limit INTEGER, request_remaining INTEGER, request_reset INTEGER, unit_limit INTEGER, unit_remaining INTEGER, unit_reset INTEGER, hard_limit INTEGER, hard_remaining INTEGER, hard_reset INTEGER, valid INTEGER NOT NULL DEFAULT 0, details TEXT NOT NULL DEFAULT '{}');
CREATE INDEX provider_quota_headers_time ON provider_quota_headers(observed_at);
CREATE TABLE provider_bootstrap_lock (provider TEXT PRIMARY KEY, attempted_at INTEGER NOT NULL);
CREATE TABLE provider_free_requests (id TEXT PRIMARY KEY, provider TEXT NOT NULL, attempted_at INTEGER NOT NULL);
CREATE INDEX provider_free_requests_time ON provider_free_requests(provider,attempted_at);

ALTER TABLE api_reservations ADD COLUMN request_kind TEXT NOT NULL DEFAULT 'search';
CREATE TABLE provider_cache_events (provider TEXT NOT NULL, owner_id TEXT NOT NULL, hit_at INTEGER NOT NULL);
CREATE INDEX provider_cache_events_period ON provider_cache_events(provider,hit_at);

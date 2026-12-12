CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE login_attempts (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE flights (id TEXT PRIMARY KEY, number TEXT NOT NULL, date TEXT NOT NULL, airline TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT '', destination TEXT NOT NULL DEFAULT '', operational TEXT NOT NULL, departure_delay INTEGER, arrival_delay INTEGER, notes TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX flights_date ON flights(date);
CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);

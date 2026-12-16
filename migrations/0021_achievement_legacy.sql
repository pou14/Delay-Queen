CREATE TABLE achievement_legacy_accounts (
    user_id TEXT PRIMARY KEY
        REFERENCES users(id) ON DELETE CASCADE,
    migrated_at INTEGER
);

INSERT INTO achievement_legacy_accounts (user_id)
SELECT id FROM users;

-- Reinitialize achievement baselines after historical
-- flight data becomes eligible for permanent achievements.

INSERT INTO achievement_legacy_accounts (user_id, migrated_at)
SELECT id, NULL FROM users WHERE true
ON CONFLICT(user_id) DO UPDATE SET migrated_at=NULL;

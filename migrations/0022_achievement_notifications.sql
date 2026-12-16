-- Account-wide achievement notification state.
ALTER TABLE achievement_unlocks
ADD COLUMN notified_at INTEGER;

-- Existing medals must not generate retroactive notifications.
UPDATE achievement_unlocks
SET notified_at = unlocked_at
WHERE notified_at IS NULL;

CREATE INDEX achievement_unlocks_pending_notifications
ON achievement_unlocks(user_id, notified_at);

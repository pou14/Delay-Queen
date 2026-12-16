-- Permanent, account-specific achievement unlocks.
CREATE TABLE achievement_unlocks (
    user_id TEXT NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    achievement_id TEXT NOT NULL,
    level INTEGER NOT NULL
        CHECK(level BETWEEN 1 AND 5),
    unlocked_at INTEGER NOT NULL,
    source TEXT NOT NULL DEFAULT 'earned'
        CHECK(source IN ('earned', 'legacy')),
    PRIMARY KEY(user_id, achievement_id, level)
);

CREATE INDEX achievement_unlocks_user_time
ON achievement_unlocks(user_id, unlocked_at);

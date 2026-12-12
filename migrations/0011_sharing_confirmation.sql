-- Existing accounts retain their choices and are asked to confirm them once.
CREATE TABLE privacy_review_pending (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
INSERT INTO privacy_review_pending SELECT id FROM users;
-- New accounts start with the two requested sharing settings enabled.
CREATE TRIGGER users_default_social_profile AFTER INSERT ON users BEGIN
 INSERT INTO user_profiles (user_id,display_name,avatar,leaderboard,share_history,share_map,share_achievements,share_wrapped) VALUES (NEW.id,NEW.name,'',1,1,0,0,0);
END;
-- The old sharing settings no longer grant access to those features.
UPDATE user_profiles SET share_map=0,share_achievements=0,share_wrapped=0;

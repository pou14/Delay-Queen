CREATE TRIGGER users_initial_privacy_review AFTER INSERT ON users BEGIN
 INSERT OR IGNORE INTO privacy_review_pending (user_id) VALUES (NEW.id);
END;

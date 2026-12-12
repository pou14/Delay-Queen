-- Keep flights and preferences untouched; invalidate legacy password sessions.
DROP TABLE sessions;
CREATE TABLE users (id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, email TEXT NOT NULL, name TEXT NOT NULL, role TEXT CHECK(role IN ('admin','owner','viewer')), revoked INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE oauth_states (state_hash TEXT PRIMARY KEY, verifier TEXT NOT NULL, nonce TEXT NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE invitations (id TEXT PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK(role IN ('owner','viewer')), max_uses INTEGER NOT NULL CHECK(max_uses>0), uses INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE invitation_redemptions (user_id TEXT PRIMARY KEY REFERENCES users(id), invitation_id TEXT NOT NULL REFERENCES invitations(id), created_at INTEGER NOT NULL);
CREATE TRIGGER redeem_invitation BEFORE INSERT ON invitation_redemptions BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.user_id AND role IS NULL AND revoked=0) THEN RAISE(ABORT,'User cannot redeem an invitation') END;
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM invitations WHERE id=NEW.invitation_id AND revoked=0 AND expires_at>NEW.created_at AND uses<max_uses) THEN RAISE(ABORT,'Invitation unavailable') END;
 UPDATE invitations SET uses=uses+1 WHERE id=NEW.invitation_id;
 UPDATE users SET role=(SELECT role FROM invitations WHERE id=NEW.invitation_id) WHERE id=NEW.user_id;
END;

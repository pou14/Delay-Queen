-- Existing revoked users must authenticate again before receiving a pending session.
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE revoked=1);
-- Keep prior redemptions while allowing a member to rejoin with a different invitation.
DROP TRIGGER redeem_invitation;
ALTER TABLE invitation_redemptions RENAME TO invitation_redemptions_legacy;
CREATE TABLE invitation_redemptions (
  user_id TEXT NOT NULL REFERENCES users(id),
  invitation_id TEXT NOT NULL REFERENCES invitations(id),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, invitation_id)
);
INSERT INTO invitation_redemptions SELECT user_id,invitation_id,created_at FROM invitation_redemptions_legacy;
DROP TABLE invitation_redemptions_legacy;
CREATE TRIGGER redeem_invitation BEFORE INSERT ON invitation_redemptions BEGIN
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.user_id AND (role IS NULL OR revoked=1) AND role IS NOT 'admin') THEN RAISE(ABORT,'User cannot redeem an invitation') END;
 SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM invitations WHERE id=NEW.invitation_id AND revoked=0 AND expires_at>NEW.created_at AND uses<max_uses) THEN RAISE(ABORT,'Invitation unavailable') END;
 UPDATE invitations SET uses=uses+1 WHERE id=NEW.invitation_id;
 UPDATE users SET role=(SELECT role FROM invitations WHERE id=NEW.invitation_id),revoked=0 WHERE id=NEW.user_id;
END;

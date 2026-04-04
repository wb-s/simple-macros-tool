-- Tracks when a user last "cleared" their chat conversation.
-- Messages older than this timestamp are excluded from history responses.
-- The underlying chat_messages rows are retained for analysis purposes.
ALTER TABLE user_settings
  ADD COLUMN chat_cleared_at TIMESTAMPTZ DEFAULT NULL;

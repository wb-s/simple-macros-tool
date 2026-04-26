-- Add cascade delete from auth.users to user_settings.
-- Migration 007 added this for workspaces and notes but missed user_settings,
-- leaving settings rows orphaned when an account is deleted.

-- Step 1: Remove any already-orphaned rows.
DELETE FROM user_settings
  WHERE user_id NOT IN (SELECT id FROM auth.users);

-- Step 2: Add FK so future auth.users deletions cascade automatically.
ALTER TABLE user_settings
  ADD CONSTRAINT fk_user_settings_user
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

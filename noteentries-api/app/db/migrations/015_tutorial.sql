-- Add tutorial_completed flag to user_settings.
-- Existing rows default TRUE (already onboarded users), new rows default FALSE.
ALTER TABLE user_settings
  ADD COLUMN IF NOT EXISTS tutorial_completed BOOLEAN NOT NULL DEFAULT TRUE;

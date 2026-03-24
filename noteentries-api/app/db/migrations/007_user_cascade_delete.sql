-- Cascade deletes from auth.users into app tables.
-- Previously, user_id columns were plain UUIDs with no FK to auth.users,
-- so deleting a Supabase auth user left all their data (workspaces, notes,
-- entries) orphaned and still publicly accessible via share tokens.
--
-- Step 1: Remove any orphaned rows left by previously deleted auth users.
-- Step 2: Add FK constraints so future deletions cascade automatically.

DELETE FROM workspaces
  WHERE user_id NOT IN (SELECT id FROM auth.users);

DELETE FROM notes
  WHERE user_id NOT IN (SELECT id FROM auth.users);

ALTER TABLE workspaces
  ADD CONSTRAINT fk_workspaces_user
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE notes
  ADD CONSTRAINT fk_notes_user
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

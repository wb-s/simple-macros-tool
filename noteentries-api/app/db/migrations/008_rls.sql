-- Enable Row Level Security on all user-data tables.
--
-- Our backend API connects with the Supabase service role, which bypasses
-- RLS entirely. These policies therefore do NOT affect any existing API
-- behavior. They protect the Supabase-side surface:
--   - Supabase dashboard table viewer and SQL Editor
--   - Any future Supabase realtime subscriptions or PostgREST usage
--   - Direct DB connections that use the anon or authenticated role
--
-- Policy design: every table is scoped to auth.uid() = user_id.
-- For entry_parsed (which has no user_id column), scoping is via a
-- subquery through entry_raw.

-- ── workspaces ────────────────────────────────────────────────────────────
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_own_workspaces"
  ON workspaces
  FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ── notes ─────────────────────────────────────────────────────────────────
ALTER TABLE notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_own_notes"
  ON notes
  FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ── entry_raw ─────────────────────────────────────────────────────────────
ALTER TABLE entry_raw ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_own_entry_raw"
  ON entry_raw
  FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ── entry_parsed ──────────────────────────────────────────────────────────
-- No user_id column — scope via entry_raw.
ALTER TABLE entry_parsed ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_own_entry_parsed"
  ON entry_parsed
  FOR ALL
  USING (
    entry_id IN (
      SELECT id FROM entry_raw WHERE user_id = auth.uid()
    )
  );

-- ── user_settings ─────────────────────────────────────────────────────────
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_own_settings"
  ON user_settings
  FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

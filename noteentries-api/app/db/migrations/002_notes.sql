-- "Notes" correspond to what the frontend calls "files"
CREATE TABLE notes (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID        NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id      UUID        NOT NULL,
  name         TEXT        NOT NULL DEFAULT 'Untitled',
  client_rev   INTEGER     NOT NULL DEFAULT 1,  -- note-level revision counter
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_notes_workspace ON notes(workspace_id);
CREATE INDEX idx_notes_user      ON notes(user_id);

ALTER TABLE notes
  ADD COLUMN share_token UUID    NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN is_public   BOOLEAN NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX idx_notes_share_token ON notes(share_token);

-- One row per session entry (a workout day or meal day block)
CREATE TABLE entry_raw (
  id           UUID        PRIMARY KEY,           -- client-supplied UUID
  note_id      UUID        NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  workspace_id UUID        NOT NULL,
  user_id      UUID        NOT NULL,
  raw_text     TEXT        NOT NULL DEFAULT '',   -- the full multi-line block
  position     INTEGER     NOT NULL DEFAULT 0,    -- ordering within note (0-based)
  collapsed    BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_entry_raw_note      ON entry_raw(note_id);
CREATE INDEX idx_entry_raw_workspace ON entry_raw(workspace_id);
CREATE INDEX idx_entry_raw_position  ON entry_raw(note_id, position);

-- Parsed fields extracted from raw_text by the parser worker
CREATE TABLE entry_parsed (
  entry_id      UUID        PRIMARY KEY REFERENCES entry_raw(id) ON DELETE CASCADE,
  note_id       UUID        NOT NULL,
  workspace_id  UUID        NOT NULL,

  -- Shared
  date          DATE,
  tags          TEXT[]      DEFAULT '{}',   -- ["workout"] or ["meal"]
  notes         TEXT,                       -- brief summary

  -- Structured workout/meal data
  entry_type    TEXT,                       -- 'workout' or 'meal'
  exercises     JSONB,                      -- list of ExerciseEntry objects
  meal_times    JSONB,                      -- list of MealTimeEntry objects
  body_weight   NUMERIC(6,2),               -- body weight in lbs, if recorded
  general_notes TEXT[]      DEFAULT '{}',   -- session-level narrative lines

  -- Parse metadata
  parse_version INTEGER     NOT NULL DEFAULT 1,
  parsed_at     TIMESTAMPTZ,
  parse_status  TEXT        NOT NULL DEFAULT 'pending',  -- pending|ok|failed
  parse_errors  JSONB
);
CREATE INDEX idx_entry_parsed_note      ON entry_parsed(note_id);
CREATE INDEX idx_entry_parsed_workspace ON entry_parsed(workspace_id);
CREATE INDEX idx_entry_parsed_date      ON entry_parsed(date);
CREATE INDEX idx_entry_parsed_type      ON entry_parsed(entry_type);
CREATE INDEX idx_entry_parsed_tags      ON entry_parsed USING GIN(tags);

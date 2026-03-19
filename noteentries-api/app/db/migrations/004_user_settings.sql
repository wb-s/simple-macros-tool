CREATE TABLE user_settings (
  user_id     UUID        PRIMARY KEY,
  panel_title TEXT        NOT NULL DEFAULT 'MACROS',
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

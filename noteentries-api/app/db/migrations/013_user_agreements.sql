CREATE TABLE user_agreements (
  user_id         uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  tos_version     text        NOT NULL,
  privacy_version text        NOT NULL,
  accepted_at     timestamptz NOT NULL DEFAULT NOW()
);

-- RLS: users can only see and modify their own row.
-- The backend API connects with the service role and bypasses RLS.
ALTER TABLE user_agreements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_own_agreements"
  ON user_agreements FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

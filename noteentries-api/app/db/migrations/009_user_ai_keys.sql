-- Encrypted storage for user-supplied AI provider API keys.
--
-- Design:
--   - encrypted_key is Fernet-encrypted at the application layer before write.
--     The raw key is never stored in plaintext and is never returned to the frontend.
--   - key_hint stores the last 4 chars of the plaintext key so the UI can show
--     "sk-...xxxx" to confirm which key is configured.
--   - UNIQUE(user_id, provider) means a user can have one key per provider;
--     inserting a second key for the same provider overwrites the first.
--   - ON DELETE CASCADE ensures keys are wiped when the user account is deleted
--     (relies on the cascade chain established in migration 007).

CREATE TABLE user_ai_keys (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider     text        NOT NULL,
  encrypted_key bytea      NOT NULL,
  key_hint     text        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, provider)
);

-- Index for the common lookup: find a user's key for a given provider.
CREATE INDEX user_ai_keys_user_provider ON user_ai_keys(user_id, provider);

-- RLS: users can only see and modify their own keys.
-- The backend API connects with the service role and bypasses RLS;
-- these policies protect the Supabase dashboard and any direct-role access.
ALTER TABLE user_ai_keys ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_own_ai_keys"
  ON user_ai_keys
  FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

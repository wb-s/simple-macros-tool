-- Add client_date to entry_raw so the parse worker knows the user's local date
-- when resolving relative date tokens ("today", "yesterday") in entry text.
-- NULL for entries created before this migration — parser falls back to server UTC.

ALTER TABLE entry_raw
    ADD COLUMN IF NOT EXISTS client_date DATE;

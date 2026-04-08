-- Replace scalar body_weight column with a health_metrics JSONB column.
-- This groups all health data (body weight, heart rate, future metrics) in one
-- extensible field rather than requiring a migration per new metric type.
--
-- Shape: { "body_weight": 177.5, "heart_rate_resting": 58, "heart_rate_max": 162, ... }

ALTER TABLE entry_parsed
  ADD COLUMN health_metrics JSONB;

-- Migrate existing body_weight values into the new column before dropping.
UPDATE entry_parsed
  SET health_metrics = jsonb_build_object('body_weight', body_weight)
  WHERE body_weight IS NOT NULL;

ALTER TABLE entry_parsed
  DROP COLUMN body_weight;

-- Index for efficient querying of specific metric types across entries.
CREATE INDEX idx_entry_parsed_health_metrics ON entry_parsed USING GIN(health_metrics);

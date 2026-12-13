-- Preserve existing manual tiers while allowing E and F in personal records.
ALTER TABLE scenelog.viewing_logs DROP CONSTRAINT viewing_logs_tier_check;
ALTER TABLE scenelog.viewing_logs ADD CONSTRAINT viewing_logs_tier_check
  CHECK (tier IN ('S', 'A', 'B', 'C', 'D', 'E', 'F'));

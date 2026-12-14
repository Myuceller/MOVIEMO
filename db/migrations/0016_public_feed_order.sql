CREATE INDEX viewing_logs_public_feed_order_idx
  ON scenelog.viewing_logs (created_at DESC, user_id ASC, id DESC);

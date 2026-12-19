-- Who watched a film the group marked as watched together. Rows point at the profile rather than
-- the membership, so the record stays after someone leaves the group.
CREATE TABLE scenelog.group_share_watchers (
  share_id uuid NOT NULL REFERENCES scenelog.group_shares(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES scenelog.profiles(user_id) ON DELETE CASCADE,
  PRIMARY KEY (share_id, user_id)
);
REVOKE ALL ON scenelog.group_share_watchers FROM PUBLIC;
ALTER TABLE scenelog.group_share_watchers ENABLE ROW LEVEL SECURITY;

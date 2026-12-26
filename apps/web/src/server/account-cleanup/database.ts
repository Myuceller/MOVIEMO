import "server-only";
import type { DatabaseClient, DatabasePool } from "@/server/db/pool";
import { inTransaction } from "@/server/db/transaction";

type OwnedGroupCleanup = { groupId: string; successorId: string | null };

export interface AccountDataCleanupSummary {
  hasProfile: boolean;
  hasArchive: boolean;
  viewingLogCount: number;
  filmListCount: number;
  tierListCount: number;
  ownedGroups: OwnedGroupCleanup[];
}

async function prepareCleanupTransaction(client: DatabaseClient, userId: string) {
  // 일부 행만 볼 수 있는 역할로 승계자를 누락하거나 정리 완료로 오판하면 안 된다.
  await client.query("SET LOCAL row_security = off");
  const activeAccount = await client.query(
    "SELECT 1 FROM auth.users WHERE id = $1::uuid AND deleted_at IS NULL",
    [userId],
  );
  if (activeAccount.rows.length) {
    throw new Error("대상 DB에 활성 Auth 계정이 있어 정리할 수 없습니다.");
  }
}

async function readAccountDataCleanupSummary(client: DatabaseClient, userId: string) {
  const counts = await client.query<Omit<AccountDataCleanupSummary, "ownedGroups">>(`
    SELECT EXISTS (SELECT 1 FROM moviemo.profiles WHERE user_id = $1) AS "hasProfile",
           EXISTS (SELECT 1 FROM moviemo.archive_owners WHERE user_id = $1) AS "hasArchive",
           (SELECT count(*)::int FROM moviemo.viewing_logs WHERE user_id = $1) AS "viewingLogCount",
           (SELECT count(*)::int FROM moviemo.film_lists WHERE owner_id = $1) AS "filmListCount",
           (SELECT count(*)::int FROM moviemo.tier_lists WHERE owner_id = $1) AS "tierListCount"`,
    [userId],
  );
  const ownedGroups = await client.query<OwnedGroupCleanup>(`
    SELECT g.id AS "groupId", (
      SELECT m.user_id FROM moviemo.group_members m
      -- 이전 Firebase ID는 UUID가 아니며 Auth 계정으로 승계할 수 없다.
      JOIN auth.users account ON account.id = CASE
        WHEN m.user_id ~ '^[[:xdigit:]]{8}(-[[:xdigit:]]{4}){3}-[[:xdigit:]]{12}$' THEN m.user_id::uuid
      END AND account.deleted_at IS NULL
      WHERE m.group_id = g.id AND m.status = 'member' AND m.user_id <> $1
      ORDER BY m.created_at, m.user_id LIMIT 1
    ) AS "successorId"
    FROM moviemo.friend_groups g WHERE g.owner_id = $1 ORDER BY g.id`,
    [userId],
  );
  return { ...counts.rows[0], ownedGroups: ownedGroups.rows };
}

export async function previewAccountDataCleanup(pool: DatabasePool, userId: string) {
  return inTransaction(pool, async (client) => {
    await client.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    await prepareCleanupTransaction(client, userId);
    return readAccountDataCleanupSummary(client, userId);
  });
}

export async function deleteAccountData(pool: DatabasePool, userId: string) {
  return inTransaction(pool, async (client) => {
    await client.query("SET TRANSACTION ISOLATION LEVEL SERIALIZABLE");
    // 0018의 신규 소유자 생성과 동시에 진행하면 뒤늦게 만들어진 기록을 놓칠 수 있다.
    const lock = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired",
      [userId],
    );
    if (!lock.rows[0].acquired) throw new Error("다른 계정 작업이 진행 중입니다.");
    await prepareCleanupTransaction(client, userId);

    // 인계 결정을 내리는 동안 새 초대·가입 수락과 그룹 소유권 변경을 직렬화한다.
    await client.query("SELECT user_id FROM moviemo.profiles WHERE user_id = $1 FOR UPDATE", [userId]);
    await client.query("SELECT id FROM moviemo.friend_groups WHERE owner_id = $1 ORDER BY id FOR UPDATE", [userId]);
    await client.query(`
      SELECT m.group_id FROM moviemo.group_members m
      WHERE m.invited_by = $1 OR m.group_id IN (SELECT id FROM moviemo.friend_groups WHERE owner_id = $1)
      ORDER BY m.group_id, m.user_id FOR UPDATE`, [userId]);

    const summary = await readAccountDataCleanupSummary(client, userId);
    await client.query(`
      UPDATE moviemo.friend_groups g SET owner_id = plan."successorId", default_photo = NULL
      FROM jsonb_to_recordset($2::jsonb) AS plan("groupId" uuid, "successorId" text)
      WHERE g.owner_id = $1 AND g.id = plan."groupId" AND plan."successorId" IS NOT NULL`,
      [userId, JSON.stringify(summary.ownedGroups)],
    );

    // 수락이 끝난 회원은 초대자의 FK 삭제에 딸려 나가지 않도록 한다. 미수락 초대는 만료된다.
    await client.query(`
      UPDATE moviemo.group_members SET invited_by = user_id
      WHERE invited_by = $1 AND user_id <> $1 AND status = 'member'`, [userId]);

    await client.query("DELETE FROM moviemo.archive_owners WHERE user_id = $1", [userId]);
    // 승계할 회원이 없는 그룹과 계정에 종속된 행은 프로필 FK의 CASCADE로 함께 삭제된다.
    await client.query("DELETE FROM moviemo.profiles WHERE user_id = $1", [userId]);
    return summary;
  });
}

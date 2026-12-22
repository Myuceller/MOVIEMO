import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations,loadMigrations } from '../src/server/db/migrate';
import type { DatabasePool } from '../src/server/db/pool';
import { createGroupRepository } from '../src/server/groups/repository';
import { createListRepository } from '../src/server/film-lists/repository';
import { ApiError } from '../src/server/http/errors';
import { normalizeMovie } from '../src/lib/archive-movies';
import { movies } from '../src/data/movies';
const denied=(e:unknown)=>e instanceof ApiError&&[400,404].includes(e.status);
test("group invites require friendship, and accepted members can read explicitly shared friends lists", async t => {
 const db=new PGlite();t.after(()=>db.close());
 const pool:DatabasePool={async connect(){return{async query<T>(sql:string,values?:unknown[]){if(values)return db.query<T>(sql,values);const results=await db.exec(sql);return{rows:(results.at(-1)?.rows??[]) as T[]};},release(){}};}};
 await applyMigrations(pool,await loadMigrations(migrationsDirectory));
 await db.query("INSERT INTO moviemo.profiles(user_id,display_name) VALUES ('owner','그룹장'),('friend','친구'),('other','다른 사람')");
 await db.query("INSERT INTO moviemo.friendships(requester_id,recipient_id,status) VALUES ('owner','friend','accepted')");
 const groups=createGroupRepository(()=>pool),lists=createListRepository(()=>pool);
 await assert.rejects(groups.applyAction('owner',{action:'create',name:'잘못된 초대',invitees:['other']}),denied);
 const first=await groups.applyAction('owner',{action:'create',name:'영화 모임',invitees:['friend']});
 const id=(first as {id:string}).id;
 assert.equal((await groups.overview('friend')).invitations.length,1);
 await assert.rejects(groups.detail('friend',id),denied);
 await assert.rejects(groups.applyAction('other',{action:'accept',groupId:id}),denied);
 await groups.applyAction('friend',{action:'accept',groupId:id});
 const second=await groups.applyAction('friend',{action:'create',name:'두 번째 모임',invitees:['owner']});
 await groups.applyAction('owner',{action:'accept',groupId:(second as {id:string}).id});
 assert.equal((await groups.overview('owner')).groups.length,2);
 // 친구를 끊어도 두 사람 모두 그룹에 남아 있다.
 await db.query("DELETE FROM moviemo.friendships");
 const list = await lists.create("owner", {
   title: "친구 공개", description: "", visibility: "friends",
   items: [{ movie: normalizeMovie(movies[0]), note: "" }],
 });
 await assert.rejects(lists.read(list.id,'friend'),denied);
 await groups.applyAction('owner',{action:'list',groupId:id,listId:list.id,note:'추천'});
 await assert.rejects(groups.applyAction('owner',{action:'list',groupId:id,listId:list.id,note:''}),(e:unknown)=>e instanceof ApiError&&e.status===409);
 assert.equal((await groups.sharedList('friend',id,list.id) as {id:string}).id,list.id);
 await lists.update("owner", list.id, { ...list, title: "수정된 원본" }, list.revision);
 assert.equal((await groups.sharedList('friend',id,list.id) as {title:string}).title,'수정된 원본');
 await assert.rejects(groups.sharedList('other',id,list.id),denied);
 await assert.rejects(lists.read(list.id,'friend'),denied);
 await assert.rejects(groups.applyAction('friend',{action:'list',groupId:id,listId:list.id,note:''}),denied);
 const detail=await groups.detail('friend',id);const share=detail.shares[0] as {id:string};
 await assert.rejects(groups.applyAction('friend',{action:'removeShare',groupId:id,shareId:share.id}),denied);
 await groups.applyAction('owner',{action:'removeShare',groupId:id,shareId:share.id});
 await assert.rejects(groups.sharedList('friend',id,list.id),denied);
 await groups.applyAction('friend',{action:'movie',groupId:id,movie:normalizeMovie(movies[0]),note:'좋아요',category:'recommendation'});
 assert.equal((await groups.detail('owner',id)).shares.length,1);
 await db.query('DELETE FROM moviemo.group_members WHERE group_id=$1 AND user_id=$2',[id,'friend']);
 await assert.rejects(groups.detail('friend',id),denied);
 await assert.rejects(groups.detail('other',id),denied);
});

async function createMigratedDatabase(context: TestContext, lastMigration?: string) {
  const database = new PGlite();
  context.after(() => database.close());
  const pool: DatabasePool = { async connect() { return {
    async query<T>(sql: string, values?: unknown[]) {
      if (values) return database.query<T>(sql, values);
      const results = await database.exec(sql);
      return { rows: (results.at(-1)?.rows ?? []) as T[] };
    },
    release() {},
  }; } };
  const migrations = await loadMigrations(migrationsDirectory);
  await applyMigrations(
    pool,
    migrations.filter((migration) => !lastMigration || migration.name <= lastMigration),
  );
  return { database, pool, migrations };
}

async function createPollGroup(context: TestContext) {
  const { database, pool } = await createMigratedDatabase(context);
  await database.query("INSERT INTO moviemo.profiles(user_id,display_name) VALUES ('owner','그룹장'),('friend','친구'),('outsider','다른 사람')");
  await database.query("INSERT INTO moviemo.friendships(requester_id,recipient_id,status) VALUES ('owner','friend','accepted')");
  const groups = createGroupRepository(() => pool);
  const group = await groups.applyAction("owner", { action: "create", name: "투표 모임", invitees: ["friend"] });
  const groupId = (group as { id: string }).id;
  await groups.applyAction("friend", { action: "accept", groupId });

  async function createPoll(userId: string, title: string, allowsMultiple = true) {
    const poll = await groups.applyAction(userId, {
      action: "createPoll", groupId, title, closesAt: null, allowsMultiple,
    });
    return (poll as { id: string }).id;
  }
  async function addCandidate(userId: string, pollId: string, movieIndex: number) {
    await groups.applyAction(userId, {
      action: "addPollCandidate", groupId, pollId, movie: normalizeMovie(movies[movieIndex]),
    });
  }
  async function readPoll(userId: string, pollId: string) {
    const detail = await groups.detail(userId, groupId);
    const poll = detail.polls.find((groupPoll) => groupPoll.id === pollId);
    assert.ok(poll);
    return poll;
  }
  return { database, pool, groups, groupId, createPoll, addCandidate, readPoll };
}

const failsWith = (code: string) => (error: unknown) => error instanceof ApiError && error.code === code;

test("a private list is owner-only even when a legacy group share still exists", async (context) => {
  const { database, pool, groups, groupId } = await createPollGroup(context);
  const lists = createListRepository(() => pool);
  const list = await lists.create("friend", {
    title: "나만의 목록", description: "비공개 설명", visibility: "private",
    items: [{ movie: normalizeMovie(movies[0]), note: "개인 메모" }],
  });
  const share = { action: "list", groupId, listId: list.id, note: "추천" } as const;
  await assert.rejects(groups.applyAction("friend", share), failsWith("PRIVATE_LIST"));
  await assert.rejects(groups.applyAction("owner", share), failsWith("LIST_NOT_FOUND"));

  await database.query(
    `INSERT INTO moviemo.group_shares(id, group_id, author_id, list_id, note)
     VALUES (gen_random_uuid(), $1, 'friend', $2, '이전 공유 메모')`,
    [groupId, list.id],
  );
  assert.equal((await lists.read(list.id, "friend")).items[0].note, "개인 메모");
  for (const viewerId of [null, "outsider", "owner"]) {
    await assert.rejects(lists.read(list.id, viewerId), failsWith("LIST_NOT_FOUND"));
  }
  assert.deepEqual((await groups.detail("owner", groupId)).shares, []);
  await assert.rejects(groups.sharedList("owner", groupId, list.id), failsWith("GROUP_NOT_FOUND"));

  await lists.update("friend", list.id, { ...list, visibility: "friends" }, list.revision);
  assert.equal((await lists.read(list.id, "owner")).id, list.id);
  assert.deepEqual((await groups.detail("owner", groupId)).shares, []);
  await assert.rejects(groups.sharedList("owner", groupId, list.id), failsWith("GROUP_NOT_FOUND"));
  await groups.applyAction("friend", share);
  assert.equal((await groups.detail("owner", groupId)).shares[0].note, share.note);
});

test("making a list private revokes every group share until explicitly shared again", async (context) => {
  const { database, pool, groups, groupId } = await createPollGroup(context);
  const secondGroup = await groups.applyAction("friend", {
    action: "create", name: "다른 모임", invitees: ["owner"],
  });
  assert.ok("id" in secondGroup);
  await groups.applyAction("owner", { action: "accept", groupId: secondGroup.id });
  const groupIds = [groupId, secondGroup.id];
  const lists = createListRepository(() => pool);
  const list = await lists.create("owner", {
    title: "공유 목록", description: "", visibility: "public",
    items: [{ movie: normalizeMovie(movies[0]), note: "메모" }],
  });
  for (const targetGroupId of groupIds) {
    await groups.applyAction("owner", {
      action: "list", groupId: targetGroupId, listId: list.id, note: "추천",
    });
  }
  const friendsList = await lists.update("owner", list.id, { ...list, visibility: "friends" }, list.revision);
  const privateContent = { ...friendsList, visibility: "private" } as const;
  await assert.rejects(
    lists.update("owner", list.id, privateContent, list.revision),
    failsWith("LIST_CONFLICT"),
  );
  for (const targetGroupId of groupIds) {
    const shared = await groups.sharedList("friend", targetGroupId, list.id);
    assert.equal(shared.visibility, "friends");
  }

  const privateList = await lists.update("owner", list.id, privateContent, friendsList.revision);
  const remainingShares = await database.query(
    "SELECT group_id FROM moviemo.group_shares WHERE list_id = $1",
    [list.id],
  );
  assert.deepEqual(remainingShares.rows, []);
  await assert.rejects(lists.read(list.id, "friend"), failsWith("LIST_NOT_FOUND"));

  async function assertNotSharedInEitherGroup() {
    for (const targetGroupId of groupIds) {
      assert.deepEqual((await groups.detail("friend", targetGroupId)).shares, []);
      await assert.rejects(
        groups.sharedList("friend", targetGroupId, list.id),
        failsWith("GROUP_NOT_FOUND"),
      );
    }
  }
  await assertNotSharedInEitherGroup();
  await lists.update("owner", list.id, list, privateList.revision);
  assert.equal((await lists.read(list.id, null)).id, list.id);
  await assertNotSharedInEitherGroup();
});

test("polls keep separate changeable votes and hide results until the viewer votes", async (context) => {
  const { groups, groupId, createPoll, addCandidate, readPoll } = await createPollGroup(context);
  const christmasPollId = await createPoll("owner", "크리스마스에 볼 영화");
  const singlePollId = await createPoll("friend", "극장에서 고를 영화", false);
  await addCandidate("owner", christmasPollId, 0);
  await addCandidate("friend", christmasPollId, 1);
  await addCandidate("friend", singlePollId, 0);
  await addCandidate("friend", singlePollId, 1);
  await assert.rejects(addCandidate("owner", christmasPollId, 0), failsWith("ALREADY_CANDIDATE"));

  const christmasIds = (await readPoll("owner", christmasPollId)).candidates.map((candidate) => candidate.id);
  const singleIds = (await readPoll("owner", singlePollId)).candidates.map((candidate) => candidate.id);
  const vote = (userId: string, pollId: string, candidateIds: string[]) =>
    groups.applyAction(userId, { action: "savePollVotes", groupId, pollId, candidateIds });

  await assert.rejects(vote("outsider", christmasPollId, christmasIds), denied);
  await assert.rejects(vote("owner", christmasPollId, singleIds), failsWith("CANDIDATE_NOT_FOUND"));
  await assert.rejects(vote("owner", singlePollId, singleIds), failsWith("SINGLE_CHOICE_POLL"));

  await vote("friend", christmasPollId, christmasIds);
  let poll = await readPoll("owner", christmasPollId);
  assert.equal(poll.isAnonymous, false);
  assert.equal(poll.voterCount, 1);
  assert.deepEqual(poll.candidates.map((candidate) => candidate.voteCount), [null, null]);
  assert.deepEqual(poll.candidates.map((candidate) => candidate.voterIds), [null, null]);

  await vote("owner", christmasPollId, [christmasIds[0]]);
  poll = await readPoll("owner", christmasPollId);
  assert.equal(poll.voterCount, 2);
  assert.deepEqual(poll.candidates.map((candidate) => candidate.voteCount), [2, 1]);
  assert.deepEqual(poll.candidates.map((candidate) => candidate.voterIds?.length), [2, 1]);
  assert.deepEqual(poll.candidates.map((candidate) => candidate.isMyVote), [true, false]);
  assert.equal((await readPoll("owner", singlePollId)).voterCount, 0);

  await vote("owner", christmasPollId, []);
  poll = await readPoll("owner", christmasPollId);
  assert.equal(poll.voterCount, 1);
  assert.equal(poll.candidates[0].voterIds, null);

  // Only the member who added a film can take it out, and its votes go with it.
  const removal = { action: "removePollCandidate" as const, groupId, pollId: christmasPollId, candidateId: christmasIds[1] };
  await assert.rejects(groups.applyAction("owner", removal), failsWith("CANDIDATE_NOT_FOUND"));
  await groups.applyAction("friend", removal);
  assert.equal((await readPoll("friend", christmasPollId)).candidates.length, 1);
});

test("a closed tie is settled by the poll creator and the watched film is kept once", async (context) => {
  const { database, groups, groupId, createPoll, addCandidate, readPoll } = await createPollGroup(context);
  await assert.rejects(groups.applyAction("owner", {
    action: "createPoll", groupId, title: "지난 마감", closesAt: "2020-01-01T00:00:00.000Z", allowsMultiple: true,
  }), failsWith("INVALID_DEADLINE"));

  const pollId = await createPoll("friend", "주말에 볼 영화");
  await addCandidate("owner", pollId, 0);
  await addCandidate("friend", pollId, 1);
  const candidateIds = (await readPoll("owner", pollId)).candidates.map((candidate) => candidate.id);
  await groups.applyAction("owner", { action: "savePollVotes", groupId, pollId, candidateIds });

  await assert.rejects(groups.applyAction("owner", { action: "closePoll", groupId, pollId }), failsWith("NOT_POLL_MANAGER"));
  await groups.applyAction("friend", { action: "closePoll", groupId, pollId });
  await assert.rejects(addCandidate("friend", pollId, 2), failsWith("POLL_CLOSED"));
  await assert.rejects(
    groups.applyAction("friend", { action: "savePollVotes", groupId, pollId, candidateIds: [] }),
    failsWith("POLL_CLOSED"),
  );
  await assert.rejects(groups.applyAction("friend", { action: "markPollWatched", groupId, pollId }), failsWith("POLL_NOT_DECIDED"));
  await assert.rejects(
    groups.applyAction("owner", { action: "decidePoll", groupId, pollId, candidateId: candidateIds[0] }),
    failsWith("NOT_POLL_MANAGER"),
  );

  await groups.applyAction("friend", { action: "decidePoll", groupId, pollId, candidateId: null });
  const drawnId = (await readPoll("owner", pollId)).decidedCandidateId;
  assert.ok(drawnId && candidateIds.includes(drawnId));
  await groups.applyAction("friend", { action: "decidePoll", groupId, pollId, candidateId: null });
  assert.notEqual((await readPoll("owner", pollId)).decidedCandidateId, drawnId);

  await groups.applyAction("owner", { action: "markPollWatched", groupId, pollId });
  await groups.applyAction("friend", { action: "markPollWatched", groupId, pollId });
  assert.ok((await readPoll("owner", pollId)).watchedAt);
  const watched = (await groups.detail("owner", groupId)).shares.filter((share) => share.movieCategory === "watched");
  assert.equal(watched.length, 1);
  assert.deepEqual(watched[0].watchers.map((watcher) => watcher.id), ["owner"]);

  // The group keeps the poll when its creator is gone, and the owner can then manage it.
  assert.equal((await readPoll("owner", pollId)).canManage, false);
  await database.query("DELETE FROM moviemo.profiles WHERE user_id = 'friend'");
  const orphanedPoll = await readPoll("owner", pollId);
  assert.equal(orphanedPoll.canManage, true);
  assert.equal(orphanedPoll.voterCount, 1);
  await groups.applyAction("owner", { action: "deletePoll", groupId, pollId });
  assert.equal((await groups.detail("owner", groupId)).polls.length, 0);
});

test("leaving a group takes votes and shared lists but keeps recommendations and watch records", async (context) => {
  const { database, pool, groups, groupId, createPoll, addCandidate, readPoll } = await createPollGroup(context);
  const lists = createListRepository(() => pool);
  const list = await lists.create("friend", {
    title: "친구 리스트", description: "", visibility: "friends",
    items: [{ movie: normalizeMovie(movies[0]), note: "" }],
  });
  await groups.applyAction("friend", { action: "list", groupId, listId: list.id, note: "" });
  await groups.applyAction("friend", {
    action: "movie", groupId, movie: normalizeMovie(movies[1]), note: "", category: "recommendation",
  });
  await groups.applyAction("owner", {
    action: "movie", groupId, movie: normalizeMovie(movies[2]), note: "", category: "watched",
    watcherIds: ["owner", "friend"],
  });
  const pollId = await createPoll("owner", "다음 영화");
  await addCandidate("owner", pollId, 0);
  const [candidate] = (await readPoll("friend", pollId)).candidates;
  await groups.applyAction("friend", { action: "savePollVotes", groupId, pollId, candidateIds: [candidate.id] });

  await assert.rejects(groups.applyAction("owner", { action: "leaveGroup", groupId }), failsWith("OWNER_CANNOT_LEAVE"));
  await assert.rejects(
    groups.applyAction("owner", { action: "removeMember", groupId, memberId: "owner" }),
    failsWith("OWNER_CANNOT_LEAVE"),
  );
  await assert.rejects(groups.applyAction("friend", { action: "removeMember", groupId, memberId: "owner" }), denied);
  await assert.rejects(groups.applyAction("outsider", { action: "leaveGroup", groupId }), denied);

  await groups.applyAction("friend", { action: "leaveGroup", groupId });
  await assert.rejects(groups.detail("friend", groupId), denied);
  await assert.rejects(groups.sharedList("owner", groupId, list.id), denied);
  const detail = await groups.detail("owner", groupId);
  assert.equal((await readPoll("owner", pollId)).voterCount, 0);
  assert.deepEqual(detail.members.map((member) => member.id), ["owner"]);
  assert.deepEqual(detail.shares.map((share) => share.movieCategory).sort(), ["recommendation", "watched"]);
  const watched = detail.shares.find((share) => share.movieCategory === "watched");
  assert.ok(watched);
  assert.deepEqual(watched.watchers.map((watcher) => watcher.id), ["owner", "friend"]);
  // The film itself and the list still belong to the person who left.
  assert.equal((await database.query("SELECT 1 FROM moviemo.film_lists WHERE id = $1", [list.id])).rows.length, 1);
});

test("the owner sees unanswered invitations and can take them back", async (context) => {
  const { database, groups, groupId } = await createPollGroup(context);
  await database.query("INSERT INTO moviemo.friendships(requester_id,recipient_id,status) VALUES ('owner','outsider','accepted')");
  await groups.applyAction("owner", { action: "invite", groupId, invitees: ["outsider"] });
  assert.deepEqual((await groups.detail("owner", groupId)).pendingInvites.map((invitee) => invitee.id), ["outsider"]);
  assert.deepEqual((await groups.detail("friend", groupId)).pendingInvites, []);

  await groups.applyAction("owner", { action: "removeMember", groupId, memberId: "outsider" });
  assert.equal((await groups.overview("outsider")).invitations.length, 0);
  await assert.rejects(groups.applyAction("outsider", { action: "accept", groupId }), denied);
  await assert.rejects(
    groups.applyAction("owner", { action: "removeMember", groupId, memberId: "outsider" }),
    failsWith("MEMBER_NOT_FOUND"),
  );
});

test("함께 본 영화는 작성자만 기본 선택하고 명단 수정은 작성자에게만 허용한다", async (context) => {
  const { groups, groupId } = await createPollGroup(context);
  const film = { action: "movie", groupId, movie: normalizeMovie(movies[0]), note: "", category: "watched" } as const;
  await assert.rejects(
    groups.applyAction("owner", { ...film, watcherIds: ["outsider"] }),
    failsWith("NOT_GROUP_MEMBER"),
  );
  assert.equal((await groups.detail("owner", groupId)).shares.length, 0);

  await groups.applyAction("owner", film);
  const [share] = (await groups.detail("owner", groupId)).shares;
  assert.deepEqual(share.watchers.map(watcher => watcher.id), ["owner"]);
  const choose = { action: "setShareWatchers" as const, groupId, shareId: share.id, expectedWatcherIds: ["owner"] };
  await assert.rejects(
    groups.applyAction("friend", { ...choose, watcherIds: ["friend"] }),
    failsWith("NOT_SHARE_AUTHOR"),
  );
  await groups.applyAction("owner", { ...choose, watcherIds: ["friend"] });
  const [updated] = (await groups.detail("owner", groupId)).shares;
  assert.deepEqual(updated.watchers.map((watcher) => watcher.name), ["친구"]);
  await assert.rejects(groups.applyAction("outsider", { ...choose, watcherIds: [] }), denied);
  await assert.rejects(
    groups.applyAction("owner", { ...choose, expectedWatcherIds: ["friend"], watcherIds: ["outsider"] }),
    failsWith("NOT_GROUP_MEMBER"),
  );
});

test("본인이 명단에서 빠지면 다른 사람은 유지되고 이전 편집으로 되살릴 수 없다", async (context) => {
  const { groups, groupId } = await createPollGroup(context);
  const beforeRemoval = ["owner", "friend"];
  await groups.applyAction("friend", {
    action: "movie",
    groupId,
    movie: normalizeMovie(movies[0]),
    category: "watched",
    watcherIds: beforeRemoval,
    note: "",
  });
  const [share] = (await groups.detail("friend", groupId)).shares;
  const removeSelf = { action: "removeSelfFromWatchers", groupId, shareId: share.id } as const;
  const edit = {
    action: "setShareWatchers" as const,
    groupId,
    shareId: share.id,
    expectedWatcherIds: beforeRemoval,
    watcherIds: ["owner"],
  };
  await assert.rejects(groups.applyAction("outsider", removeSelf), failsWith("GROUP_NOT_FOUND"));
  // 방장도 다른 작성자의 명단 전체를 수정할 수 없다.
  await assert.rejects(groups.applyAction("owner", edit), failsWith("NOT_SHARE_AUTHOR"));
  await groups.applyAction("owner", removeSelf);
  await assert.rejects(groups.applyAction("friend", edit), failsWith("WATCHERS_CHANGED"));

  const [updated] = (await groups.detail("owner", groupId)).shares;
  assert.deepEqual(updated.watchers.map((person) => person.id), ["friend"]);
  await groups.applyAction("friend", removeSelf);
  const [empty] = (await groups.detail("friend", groupId)).shares;
  assert.equal(empty.id, share.id);
  assert.deepEqual(empty.watchers, []);
});

test("이전 멤버는 명단에서 유지하거나 제외할 수 있지만 다시 추가할 수 없다", async (context) => {
  const { groups, groupId } = await createPollGroup(context);
  await groups.applyAction("owner", {
    action: "movie",
    groupId,
    movie: normalizeMovie(movies[0]),
    category: "watched",
    watcherIds: ["friend"],
    note: "",
  });
  const [share] = (await groups.detail("owner", groupId)).shares;
  await groups.applyAction("friend", { action: "leaveGroup", groupId });
  const edit = { action: "setShareWatchers", groupId, shareId: share.id } as const;
  await groups.applyAction("owner", { ...edit, expectedWatcherIds: ["friend"], watcherIds: ["friend", "owner"] });
  await groups.applyAction("owner", { ...edit, expectedWatcherIds: ["owner", "friend"], watcherIds: [] });
  await assert.rejects(
    groups.applyAction("owner", { ...edit, expectedWatcherIds: [], watcherIds: ["friend"] }),
    failsWith("NOT_GROUP_MEMBER"),
  );
  const [updated] = (await groups.detail("owner", groupId)).shares;
  assert.deepEqual(updated.watchers, []);
});

test("films to watch together and their votes are copied into a poll", async (context) => {
  const { database, pool, migrations } = await createMigratedDatabase(context, "0017_unique_profile_display_name.sql");
  await database.query("INSERT INTO scenelog.profiles(user_id,display_name) VALUES ('owner','그룹장'),('friend','친구')");
  const groupId = "10000000-0000-4000-8000-000000000001";
  await database.query("INSERT INTO scenelog.friend_groups(id,name,owner_id) VALUES($1,'영화 모임','owner')", [groupId]);
  await database.query("INSERT INTO scenelog.group_members(group_id,user_id,status,invited_by) VALUES($1,'owner','member','owner'),($1,'friend','member','owner')", [groupId]);
  const shareIds = [1, 2, 3].map((number) => `20000000-0000-4000-8000-00000000000${number}`);
  // The same film was added twice; both votes belong to one candidate afterwards.
  for (const [index, movieIndex] of [0, 0, 1].entries()) {
    await database.query(
      "INSERT INTO scenelog.group_shares(id,group_id,author_id,movie,movie_category,created_at) VALUES($1,$2,'owner',$3::jsonb,'watchlist',$4)",
      [shareIds[index], groupId, JSON.stringify(normalizeMovie(movies[movieIndex])), `2026-01-0${index + 1}T00:00:00Z`],
    );
  }
  await database.query("INSERT INTO scenelog.group_movie_votes(group_id,user_id,share_id) VALUES($1,'owner',$2),($1,'friend',$3)", [groupId, shareIds[0], shareIds[1]]);

  await applyMigrations(pool, migrations);

  const detail = await createGroupRepository(() => pool).detail("owner", groupId);
  assert.deepEqual(detail.shares, []);
  assert.equal(detail.polls.length, 1);
  assert.equal(detail.polls[0].title, "다음에 볼 영화");
  assert.equal(detail.polls[0].isAnonymous, false);
  assert.equal(detail.polls[0].isClosed, false);
  assert.deepEqual(detail.polls[0].candidates.map((candidate) => candidate.voterIds?.length), [2, 0]);
  const oldRows = await database.query("SELECT 1 FROM moviemo.group_shares UNION ALL SELECT 1 FROM moviemo.group_movie_votes");
  assert.equal(oldRows.rows.length, 5);
});

test('migration preserves old shares and older clients can still add recommendations', async context => {
 const database = new PGlite();
 context.after(() => database.close());
 const pool: DatabasePool = { async connect() { return {
  async query<T>(sql: string, values?: unknown[]) {
   if (values) return database.query<T>(sql, values);
   const results = await database.exec(sql);
   return { rows: (results.at(-1)?.rows ?? []) as T[] };
  },
  release() {},
 }; } };
 const migrations = await loadMigrations(migrationsDirectory);
 await applyMigrations(pool, migrations.filter(migration => migration.name < '0011_group_movie_voting.sql'));
 await database.query("INSERT INTO scenelog.profiles(user_id,display_name) VALUES ('owner','그룹장')");
 const groupId = '10000000-0000-4000-8000-000000000001';
 await database.query('INSERT INTO scenelog.friend_groups(id,name,owner_id) VALUES($1,$2,$3)', [groupId,'영화 모임','owner']);
 await database.query("INSERT INTO scenelog.group_members(group_id,user_id,status,invited_by) VALUES($1,'owner','member','owner')", [groupId]);
 await database.query("INSERT INTO scenelog.group_shares(id,group_id,author_id,movie) VALUES($1,$2,'owner',$3::jsonb)", ['20000000-0000-4000-8000-000000000001',groupId,JSON.stringify(normalizeMovie(movies[0]))]);
 await applyMigrations(pool, migrations);
 await database.query("INSERT INTO moviemo.group_shares(id,group_id,author_id,movie) VALUES($1,$2,'owner',$3::jsonb)", ['20000000-0000-4000-8000-000000000002',groupId,JSON.stringify(normalizeMovie(movies[1]))]);
 const shares = await database.query<{movie_category:string}>('SELECT movie_category FROM moviemo.group_shares ORDER BY id');
 assert.deepEqual(shares.rows.map(share => share.movie_category), ['recommendation','recommendation']);
});

test("group photos use a shared default and private per-member overrides", async (context) => {
  const database = new PGlite();
  context.after(() => database.close());
  const pool: DatabasePool = { async connect() { return {
    async query<T>(sql: string, values?: unknown[]) {
      if (values) return database.query<T>(sql, values);
      const results = await database.exec(sql);
      return { rows: (results.at(-1)?.rows ?? []) as T[] };
    },
    release() {},
  }; } };
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  await database.query("INSERT INTO moviemo.profiles(user_id,display_name) VALUES ('owner','그룹장'),('friend','친구'),('outsider','다른 사람')");
  await database.query("INSERT INTO moviemo.friendships(requester_id,recipient_id,status) VALUES ('owner','friend','accepted')");
  const groups = createGroupRepository(() => pool);
  const defaultPhoto = Buffer.from("shared-photo");
  const personalPhoto = Buffer.from("personal-photo");
  const created = await groups.applyAction("owner", { action: "create", name: "사진 모임", invitees: ["friend"] }, defaultPhoto);
  const groupId = (created as { id: string }).id;
  assert.deepEqual(Buffer.from(await groups.readPhoto("owner", groupId)), defaultPhoto);
  await assert.rejects(groups.readPhoto("friend", groupId), denied);
  await groups.applyAction("friend", { action: "accept", groupId });
  assert.deepEqual(Buffer.from(await groups.readPhoto("friend", groupId)), defaultPhoto);
  await groups.applyAction("friend", { action: "setPersonalPhoto", groupId, photoBase64: "cA==" }, personalPhoto);
  assert.deepEqual(Buffer.from(await groups.readPhoto("friend", groupId)), personalPhoto);
  assert.deepEqual(Buffer.from(await groups.readPhoto("owner", groupId)), defaultPhoto);
  await assert.rejects(groups.readPhoto("outsider", groupId), denied);
  await assert.rejects(groups.applyAction("outsider", { action: "setPersonalPhoto", groupId, photoBase64: null }, null), denied);
  await groups.applyAction("friend", { action: "setPersonalPhoto", groupId, photoBase64: null }, null);
  assert.deepEqual(Buffer.from(await groups.readPhoto("friend", groupId)), defaultPhoto);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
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
test('group invites require friendship, accept before access, and private list access ends with sharing',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 const pool:DatabasePool={async connect(){return{async query<T>(sql:string,values?:unknown[]){if(values)return db.query<T>(sql,values);const results=await db.exec(sql);return{rows:(results.at(-1)?.rows??[]) as T[]};},release(){}};}};
 await applyMigrations(pool,await loadMigrations(migrationsDirectory));
 await db.query("INSERT INTO scenelog.profiles(user_id,display_name) VALUES ('owner','그룹장'),('friend','친구'),('other','다른 사람')");
 await db.query("INSERT INTO scenelog.friendships(requester_id,recipient_id,status) VALUES ('owner','friend','accepted')");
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
 const list=await lists.create('owner',{title:'비공개',description:'',visibility:'private',items:[{movie:normalizeMovie(movies[0]),note:''}]});
 await assert.rejects(lists.read(list.id,'friend'),denied);
 await groups.applyAction('owner',{action:'list',groupId:id,listId:list.id,note:'추천'});
 await assert.rejects(groups.applyAction('owner',{action:'list',groupId:id,listId:list.id,note:''}),(e:unknown)=>e instanceof ApiError&&e.status===409);
 assert.equal((await groups.sharedList('friend',id,list.id) as {id:string}).id,list.id);
 await lists.update('owner',list.id,{title:'수정된 원본',description:'',visibility:'private',items:list.items},list.revision);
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
 await db.query('DELETE FROM scenelog.group_members WHERE group_id=$1 AND user_id=$2',[id,'friend']);
 await assert.rejects(groups.detail('friend',id),denied);
 await assert.rejects(groups.detail('other',id),denied);
});

test('members have one changeable vote per group and moving a film clears its votes', async context => {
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
 await database.query("INSERT INTO scenelog.profiles(user_id,display_name) VALUES ('owner','그룹장'),('friend','친구'),('outsider','다른 사람')");
 await database.query("INSERT INTO scenelog.friendships(requester_id,recipient_id,status) VALUES ('owner','friend','accepted')");
 const groupRepository = createGroupRepository(() => pool);
 const group = await groupRepository.applyAction('owner', { action:'create', name:'투표 모임', invitees:['friend'] });
 const groupId = (group as { id:string }).id;
 await groupRepository.applyAction('friend', { action:'accept', groupId });
 await groupRepository.applyAction('owner', { action:'movie', groupId, movie:normalizeMovie(movies[0]), note:'', category:'watchlist' });
 await groupRepository.applyAction('friend', { action:'movie', groupId, movie:normalizeMovie(movies[1]), note:'', category:'watchlist' });
 let detail = await groupRepository.detail('owner', groupId);
 const candidates = detail.shares as { id:string; voteCount:number; myVote:boolean; movieCategory:string }[];
 const firstCandidate = candidates[0].id;
 const secondCandidate = candidates[1].id;
 await assert.rejects(groupRepository.applyAction('outsider', { action:'vote', groupId, shareId:firstCandidate }), denied);
 await groupRepository.applyAction('owner', { action:'vote', groupId, shareId:firstCandidate });
 await groupRepository.applyAction('friend', { action:'vote', groupId, shareId:firstCandidate });
 detail = await groupRepository.detail('owner', groupId);
 let first = (detail.shares as typeof candidates).find(share => share.id === firstCandidate);
 assert.equal(first?.voteCount, 2);
 assert.equal(first?.myVote, true);
 await groupRepository.applyAction('owner', { action:'vote', groupId, shareId:secondCandidate });
 detail = await groupRepository.detail('owner', groupId);
 first = (detail.shares as typeof candidates).find(share => share.id === firstCandidate);
 const second = (detail.shares as typeof candidates).find(share => share.id === secondCandidate);
 assert.equal(first?.voteCount, 1);
 assert.equal(first?.myVote, false);
 assert.equal(second?.voteCount, 1);
 assert.equal(second?.myVote, true);
 await groupRepository.applyAction('owner', { action:'vote', groupId, shareId:null });
 await groupRepository.applyAction('friend', { action:'setMovieCategory', groupId, shareId:firstCandidate, category:'watched' });
 detail = await groupRepository.detail('owner', groupId);
 first = (detail.shares as typeof candidates).find(share => share.id === firstCandidate);
 assert.equal(first?.movieCategory, 'watched');
 assert.equal(first?.voteCount, 0);
 await assert.rejects(groupRepository.applyAction('owner', { action:'vote', groupId, shareId:firstCandidate }), denied);
 await assert.rejects(groupRepository.applyAction('outsider', { action:'setMovieCategory', groupId, shareId:secondCandidate, category:'watched' }), denied);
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
 await database.query("INSERT INTO scenelog.group_shares(id,group_id,author_id,movie) VALUES($1,$2,'owner',$3::jsonb)", ['20000000-0000-4000-8000-000000000002',groupId,JSON.stringify(normalizeMovie(movies[1]))]);
 const shares = await database.query<{movie_category:string}>('SELECT movie_category FROM scenelog.group_shares ORDER BY id');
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
  await database.query("INSERT INTO scenelog.profiles(user_id,display_name) VALUES ('owner','그룹장'),('friend','친구'),('outsider','다른 사람')");
  await database.query("INSERT INTO scenelog.friendships(requester_id,recipient_id,status) VALUES ('owner','friend','accepted')");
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

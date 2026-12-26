import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrationsDirectory } from "../scripts/workspace-paths";
import { applyMigrations, loadMigrations } from "../src/server/db/migrate";
import type { DatabasePool } from "../src/server/db/pool";
import { readSocialProfile } from "../src/server/social/repository";

async function createDatabase(context: { after: (callback: () => Promise<void>) => void }) {
  const database = new PGlite();
  const pool: DatabasePool = {
    async connect() {
      return {
        async query<T>(sql: string, values?: unknown[]) {
          if (values) return database.query<T>(sql, values);
          const results = await database.exec(sql);
          return { rows: (results.at(-1)?.rows ?? []) as T[] };
        },
        release() {},
      };
    },
  };
  const globalDatabase = globalThis as typeof globalThis & { moviemoPool?: unknown };
  const previousPool = globalDatabase.moviemoPool;
  globalDatabase.moviemoPool = pool;
  context.after(async () => {
    globalDatabase.moviemoPool = previousPool;
    await database.close();
  });
  await applyMigrations(pool, await loadMigrations(migrationsDirectory));
  return database;
}

async function recordFilm(
  database: PGlite,
  input: { userId: string; movieId: string; title: string; genres: string[]; rating: number; position: number },
) {
  const metadata = JSON.stringify({ id: input.movieId, title: input.title, genres: input.genres });
  await database.query(`INSERT INTO moviemo.archive_owners (user_id) VALUES ($1) ON CONFLICT DO NOTHING`, [input.userId]);
  await database.query(
    `INSERT INTO moviemo.archive_movies (user_id, movie_id, position, metadata) VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT DO NOTHING`,
    [input.userId, input.movieId, input.position, metadata],
  );
  await database.query(
    `INSERT INTO moviemo.viewing_logs (user_id, id, movie_id, position, rating_tenths, review, themes, spoiler, created_at)
     VALUES ($1, $2, $3, $4, $5, '', '{}'::jsonb, false, now())`,
    [input.userId, `${input.userId}-${input.movieId}-${input.position}`, input.movieId, input.position, Math.round(input.rating * 10)],
  );
}

test("친구의 취향 요약은 많이 본 장르, 평균 별점, 최고 별점 영화, 함께 기록한 영화 수를 준다", async context => {
  const database = await createDatabase(context);
  await database.exec(`
    INSERT INTO moviemo.profiles (user_id, display_name, collection_visibility) VALUES
      ('viewer', '나', 'private'), ('friend', '친구', 'friends'), ('stranger', '남', 'friends');
    INSERT INTO moviemo.friendships (requester_id, recipient_id, status) VALUES ('viewer', 'friend', 'accepted');
  `);
  await recordFilm(database, { userId: "friend", movieId: "1", title: "공포A", genres: ["공포", "스릴러"], rating: 4, position: 0 });
  await recordFilm(database, { userId: "friend", movieId: "2", title: "공포B", genres: ["공포"], rating: 3, position: 1 });
  await recordFilm(database, { userId: "friend", movieId: "3", title: "코미디C", genres: ["코미디"], rating: 2, position: 2 });
  await recordFilm(database, { userId: "viewer", movieId: "2", title: "공포B", genres: ["공포"], rating: 5, position: 0 });
  await recordFilm(database, { userId: "viewer", movieId: "9", title: "다른 영화", genres: ["드라마"], rating: 5, position: 1 });

  const { taste, profile } = await readSocialProfile("viewer", "friend");
  assert.equal(profile.canViewCollection, true);
  assert.deepEqual(taste, {
    favouriteGenres: ["공포", "스릴러"],
    averageRating: 3,
    topRated: { title: "공포A", rating: 4 },
    sharedCount: 1,
  });
});

test("기록을 볼 수 없는 사람의 취향 요약은 내려주지 않는다", async context => {
  const database = await createDatabase(context);
  await database.exec(`
    INSERT INTO moviemo.profiles (user_id, display_name, collection_visibility) VALUES
      ('viewer', '나', 'private'), ('hidden', '비공개', 'private'), ('stranger', '남', 'friends');
  `);
  await recordFilm(database, { userId: "hidden", movieId: "1", title: "숨긴 영화", genres: ["공포"], rating: 4, position: 0 });
  await recordFilm(database, { userId: "stranger", movieId: "1", title: "숨긴 영화", genres: ["공포"], rating: 4, position: 0 });

  for (const target of ["hidden", "stranger"]) {
    const result = await readSocialProfile("viewer", target);
    assert.equal(result.taste, null);
    assert.deepEqual(result.records, []);
  }
});

test("기록이 없으면 취향 요약은 비어 있다", async context => {
  const database = await createDatabase(context);
  await database.exec(`INSERT INTO moviemo.profiles (user_id, display_name, collection_visibility) VALUES ('viewer', '나', 'private')`);
  const { taste } = await readSocialProfile("viewer", "viewer");
  assert.deepEqual(taste, { favouriteGenres: [], averageRating: null, topRated: null, sharedCount: null });
});

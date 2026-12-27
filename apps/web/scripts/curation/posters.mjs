// 영화 목록이 바뀌었을 때만 실행한다. 이미지 파일과 API 키는 저장하지 않는다.
import { readFile, writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const directory = new URL("../../src/data/film-lists/", import.meta.url);
const output = new URL("posters.json", directory);
const token = process.env.TMDB_READ_ACCESS_TOKEN?.trim();
if (!token) throw new Error("TMDB_READ_ACCESS_TOKEN이 필요합니다.");

const read = async name => JSON.parse(await readFile(new URL(name, directory), "utf8"));
const catalog = await read("posters.json");
const lists = [...await read("directors.json"), ...await read("awards.json")];
const movieIds = [...new Set(lists.flatMap(list => list.items.map(item => item.movieId)))];
const pendingIds = movieIds.filter(movieId => !catalog[movieId] || process.argv.includes("--refresh"));
const failures = [];

async function fetchPoster(movieId) {
  if (!/^[1-9]\d*$/.test(movieId)) throw new Error("올바르지 않은 영화 ID");
  for (let attempt = 1; attempt <= 3; attempt++) {
    const response = await fetch("https://api.themoviedb.org/3/movie/" + movieId + "?language=ko-KR", {
      headers: { Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(12000),
    });
    if (response.status === 429 || response.status >= 500) {
      await wait(1000 * attempt);
      continue;
    }
    if (!response.ok) throw new Error("TMDB 응답 " + response.status);
    const movie = await response.json();
    if (String(movie.id) !== movieId) throw new Error("영화 ID 불일치");
    const path = movie.poster_path;
    const hasPoster = typeof path === "string" && /^\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(path);
    return { title: movie.title, path: hasPoster ? path : null };
  }
  throw new Error("TMDB 응답 지연");
}

for (let offset = 0; offset < pendingIds.length; offset += 4) {
  await Promise.all(pendingIds.slice(offset, offset + 4).map(async movieId => {
    try {
      catalog[movieId] = await fetchPoster(movieId);
    } catch (error) {
      failures.push([movieId, error.message]);
    }
  }));
  await wait(200);
}

const rows = movieIds.filter(movieId => catalog[movieId]).sort((a,b) => Number(a) - Number(b));
const lines = rows.map(movieId => '  "' + movieId + '": ' + JSON.stringify(catalog[movieId]));
await writeFile(output, "{\n" + lines.join(",\n") + "\n}\n");
console.log("등록한 영화", rows.length, "포스터 없음", rows.filter(id => !catalog[id].path).length);
if (failures.length) {
  console.error("재확인 필요", failures);
  process.exitCode = 1;
}

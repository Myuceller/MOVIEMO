import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// 로컬 npm 명령은 apps/web에서, 배포 검사는 저장소 루트에서 실행된다.
export const webDirectory = fileURLToPath(new URL("../", import.meta.url));
export const repositoryRoot = resolve(webDirectory, "../..");
export const migrationsDirectory = join(repositoryRoot, "db", "migrations");

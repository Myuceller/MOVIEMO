import { spawnSync } from "node:child_process";
import { devCommand } from "./worktree.mjs";

const { args, env } = devCommand(process.cwd(), process.argv[2], process.env);
const result = spawnSync("npm", args, { stdio: "inherit", env });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

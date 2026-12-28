import { preparePorts } from "./worktree.mjs";

const ports = await preparePorts(process.cwd());
console.log("무비모 Worktree 준비 완료");
console.log("웹 http://127.0.0.1:" + ports.web + " · Metro " + ports.metro);

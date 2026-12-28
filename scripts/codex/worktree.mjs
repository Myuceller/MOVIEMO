import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { createServer } from "node:net";
import { join } from "node:path";
import { parseEnv } from "node:util";

const portFile = ".local/codex-ports.json";
const loopback = "127.0.0.1";

function isPort(value) {
  return Number.isInteger(value) && value > 0 && value <= 65535;
}

export function readPorts(root) {
  const path = join(root, portFile);
  if (!existsSync(path)) return null;

  const { web, metro } = JSON.parse(readFileSync(path, "utf8"));
  if (!isPort(web) || !isPort(metro) || web === metro) {
    throw new Error(portFile + "의 웹과 Metro 포트는 서로 다른 1~65535 정수여야 합니다.");
  }
  return { web, metro };
}

export async function preparePorts(root) {
  const existing = readPorts(root);
  if (existing) return existing;

  // 두 포트를 동시에 확보한 뒤 저장한다. 이후 실행에도 같은 API 주소를 쓴다.
  const web = createServer();
  const metro = createServer();
  try {
    web.listen(0, loopback);
    await once(web, "listening");
    metro.listen(0, loopback);
    await once(metro, "listening");
    const ports = { web: web.address().port, metro: metro.address().port };
    mkdirSync(join(root, ".local"), { recursive: true });
    writeFileSync(join(root, portFile), JSON.stringify(ports) + "\n", { flag: "wx" });
    return ports;
  } finally {
    web.close();
    metro.close();
  }
}

function hasMobileApi(root) {
  const envFiles = [".env.development.local", ".env.local", ".env.development", ".env"];
  return envFiles.some(file => {
    const path = join(root, "apps/mobile", file);
    return existsSync(path) && Boolean(parseEnv(readFileSync(path, "utf8")).EXPO_PUBLIC_API_URL?.trim());
  });
}

export function devCommand(root, target, env) {
  if (target !== "web" && target !== "mobile") throw new Error("대상은 web 또는 mobile입니다.");
  const args = ["run", "dev:" + target];
  const ports = readPorts(root);
  if (!ports) return { args, env };

  if (target === "web") {
    args.push("--", "--hostname", loopback, "--port", String(ports.web));
    return { args, env };
  }

  args.push("--", "--port", String(ports.metro));
  if (env.EXPO_PUBLIC_API_URL?.trim() || hasMobileApi(root)) return { args, env };

  args.push("--localhost");
  const apiUrl = "http://" + loopback + ":" + ports.web;
  return { args, env: { ...env, EXPO_PUBLIC_API_URL: apiUrl } };
}

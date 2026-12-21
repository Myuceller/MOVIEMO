import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const productionHost = "moviemo-app.vercel.app";

export async function promoteDeployment(env, request = fetch, delay = (ms) => wait(ms)) {
  const {
    VERCEL_ORG_ID: teamId,
    VERCEL_PROJECT_ID: projectId,
    VERCEL_TOKEN: token,
    DEPLOYMENT_URL: deploymentUrl,
  } = env;
  if (!teamId || !projectId || !token || !/^https:\/\/[a-z0-9.-]+\.vercel\.app$/i.test(deploymentUrl)) {
    throw new Error("Missing Vercel settings or invalid staged deployment URL.");
  }

  async function vercelRequest(path, operation, method = "GET") {
    const url = new URL(path, "https://api.vercel.com");
    url.searchParams.set("teamId", teamId);
    const response = await request(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`${operation} failed (HTTP ${response.status}).`);
    return response;
  }

  async function getDeployment(hostname) {
    const response = await vercelRequest(`/v13/deployments/${hostname}`, `Deployment lookup for ${hostname}`);
    return response.json();
  }

  const candidate = await getDeployment(new URL(deploymentUrl).hostname);
  if (
    candidate.projectId !== projectId ||
    candidate.target !== "production" ||
    candidate.readyState !== "READY" ||
    !/^dpl_[a-z0-9]+$/i.test(candidate.id)
  ) {
    throw new Error("Expected a ready production deployment in the configured Vercel project.");
  }

  await vercelRequest(`/v10/projects/${encodeURIComponent(projectId)}/promote/${candidate.id}`, "Promotion", "POST");

  // Vercel can accept the request before the production domain has switched.
  for (let attempt = 0; attempt < 24; attempt++) {
    if (attempt > 0) await delay(5_000);
    const live = await getDeployment(productionHost);
    if (live.id === candidate.id && live.projectId === projectId) {
      console.log(`Verified production domain ${productionHost} on ${candidate.id}.`);
      return;
    }
  }
  throw new Error(`Promotion requested but could not verify ${productionHost} in time. Check Vercel before retrying.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  promoteDeployment(process.env).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

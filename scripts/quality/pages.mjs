// Fresh guest navigation per sample. Requires Node 22.19+, Chrome and the isolated audit dependencies.
import { createRequire } from 'node:module';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { pageRoutes } from './routes.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const { values: options } = parseArgs({ options: {
  base: { type: 'string' }, routes: { type: 'string' }, devices: { type: 'string', default: 'mobile,desktop' },
  runs: { type: 'string' }, out: { type: 'string' }, tools: { type: 'string' },
  'movie-id': { type: 'string' }, 'person-id': { type: 'string' }, 'list-id': { type: 'string' },
  'tier-list-id': { type: 'string' },
  list: { type: 'boolean' }, check: { type: 'boolean' },
} });

const budgets = {
  performance: { min: 90 }, accessibility: { min: 95 }, 'best-practices': { min: 95 }, seo: { min: 95 },
  lcpMs: { max: 2500 }, cls: { max: 0.1 }, tbtMs: { max: 200 },
};
const categories = ['performance', 'accessibility', 'best-practices', 'seo'];
const metrics = { lcpMs: 'largest-contentful-paint', cls: 'cumulative-layout-shift', tbtMs: 'total-blocking-time', speedIndexMs: 'speed-index' };
const routes = pageRoutes({
  movieId: options['movie-id'],
  personId: options['person-id'],
  listId: options['list-id'],
  tierListId: options['tier-list-id'],
});
const templatePaths = new Set(routes.map(route => route.template ?? route.path));
const appDirectory = join(root, 'apps/web/src/app');
const pageFiles = globSync('**/page.{js,jsx,ts,tsx}', { cwd: appDirectory });
if (!pageFiles.length) throw new Error('No web pages found in ' + appDirectory);
const missingTemplates = pageFiles
  .map(file => {
    const directory = dirname(file);
    return directory === '.' ? '/' : '/' + directory.replaceAll('\\', '/');
  })
  .filter(template => !templatePaths.has(template));
if (missingTemplates.length) throw new Error('Add route states to scripts/quality/routes.mjs for ' + missingTemplates.join(', '));

function selectValues(value, allowed) {
  const items = [...new Set(value.split(',').map(item => item.trim()))];
  for (const item of items) {
    if (!allowed.includes(item)) throw new Error(`Unknown value "${item}". Choose from ${allowed.join(', ')}`);
  }
  return items;
}

function median(numbers) {
  const sorted = [...numbers].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarizeSamples(samples, route) {
  if (samples.some(sample => sample.error)) return { status: 'invalid', samples };
  if (route.diagnostic) return { status: 'state-verified', samples };
  const medians = {};
  for (const metric of [...categories, ...Object.keys(metrics)]) {
    const values = samples.map(sample => sample.scores[metric]);
    if (values.every(Number.isFinite)) medians[metric] = median(values);
  }
  const missedBudgets = Object.entries(budgets).filter(([key, limit]) => {
    if (key === 'seo' && route.noindex) return false;
    const score = medians[key];
    return !Number.isFinite(score) || score < (limit.min ?? -Infinity) || score > (limit.max ?? Infinity);
  }).map(([key]) => key);
  return { status: missedBudgets.length ? 'below-budget' : 'pass', medians, missedBudgets, samples };
}

async function readRenderedState(page, route) {
  const element = await page.waitForSelector(route.selector, { visible: true, timeout: 6000 });
  await element.dispose();
  return page.evaluate(() => ({
    url: location.href,
    heading: document.querySelector('main h1')?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    robots: [...document.querySelectorAll('meta[name="robots" i]')].map(meta => meta.content).join(','),
  }));
}

async function runSample(browser, lighthouse, desktopConfig, url, device, route, rawPath) {
  const context = await browser.createBrowserContext();
  const expectedDocument = new URL(url);
  expectedDocument.hash = '';
  try {
    const page = await context.newPage();
    let documentStatus;
    let robotsHeader = '';
    page.on('response', response => {
      const request = response.request();
      if (documentStatus !== undefined || !request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
      const responseDocument = new URL(response.url());
      responseDocument.hash = '';
      if (responseDocument.href !== expectedDocument.href) return;
      documentStatus = response.status();
      robotsHeader = response.headers()['x-robots-tag'] ?? '';
    });
    const scores = {};
    let browserVersion;
    let warnings;
    if (route.diagnostic) {
      await page.setViewport(device === 'mobile' ? { width: 390, height: 844, isMobile: true } : { width: 1350, height: 940 });
      await page.goto(url, { waitUntil: 'domcontentloaded' });
    } else {
      const { lhr } = await lighthouse(url, { onlyCategories: categories, logLevel: 'error' }, device === 'desktop' ? desktopConfig : undefined, page);
      await writeFile(rawPath, JSON.stringify(lhr));
      if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
      const measuredDocument = new URL(lhr.mainDocumentUrl);
      measuredDocument.hash = '';
      if (measuredDocument.href !== expectedDocument.href) throw new Error('Lighthouse measured a different document');
      // The browser can attach the client-side fragment to its request event. Lighthouse records the actual document without it.
      const requests = lhr.audits['network-requests']?.details?.items ?? [];
      const mainRequest = requests.find(request => request.resourceType === 'Document' && request.url === measuredDocument.href);
      documentStatus ??= mainRequest?.statusCode;
      browserVersion = lhr.environment.hostUserAgent;
      warnings = lhr.runWarnings;
      for (const category of categories) {
        const score = lhr.categories[category]?.score;
        scores[category] = Number.isFinite(score) ? Math.round(score * 100) : null;
      }
      for (const [key, audit] of Object.entries(metrics)) scores[key] = lhr.audits[audit]?.numericValue ?? null;
    }
    if (documentStatus !== (route.status ?? 200)) throw new Error('Unexpected document HTTP status ' + documentStatus);
    const rendered = await readRenderedState(page, route);
    if (rendered.url !== url) throw new Error('Final URL differs from requested route or hash');
    if (route.heading && !rendered.heading.includes(route.heading)) throw new Error('Expected view heading was missing');
    const noindex = /\b(noindex|none)\b/i.test(rendered.robots + ',' + robotsHeader);
    if (!route.diagnostic && noindex !== Boolean(route.noindex)) throw new Error('Unexpected robots indexing directive');
    return { http: documentStatus, noindex, scores, browserVersion, warnings };
  } catch (error) {
    return { error: error.message };
  } finally {
    await context.close();
  }
}

async function audit() {
  const selectedIds = options.routes ? selectValues(options.routes, routes.map(route => route.id)) : routes.map(route => route.id);
  const selected = routes.filter(route => selectedIds.includes(route.id));
  if (options.list) {
    console.table(selected.map(route => ({ id: route.id, target: route.path || route.template, scope: route.diagnostic ? 'HTTP + DOM' : 'Lighthouse', needs: route.path ? '' : route.fixture })));
    return;
  }
  if (!options.base) throw new Error('Pass --base=http://127.0.0.1:3046 or the production origin (see --list).');
  const base = new URL(options.base);
  if (!['http:', 'https:'].includes(base.protocol) || base.href !== base.origin + '/') throw new Error('--base must be an HTTP(S) origin without credentials or a path');
  const devices = selectValues(options.devices, ['mobile', 'desktop']);
  const runs = Number(options.runs ?? (options.check ? 3 : 1));
  if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs must be a positive integer');

  const toolsDirectory = resolve(options.tools ?? join(root, '.local/quality-tools'));
  const requireTools = createRequire(join(toolsDirectory, 'package.json'));
  const lighthousePath = requireTools.resolve('lighthouse/package.json');
  const version = JSON.parse(readFileSync(lighthousePath, 'utf8')).version;
  if (version !== '13.5.0') throw new Error('Run npm run quality:setup to install Lighthouse 13.5.0');
  const requireLighthouse = createRequire(lighthousePath);
  const { default: lighthouse, desktopConfig } = await import(pathToFileURL(requireTools.resolve('lighthouse')));
  const { default: puppeteer } = await import(pathToFileURL(requireLighthouse.resolve('puppeteer-core')));
  const { getChromePath } = await import(pathToFileURL(requireLighthouse.resolve('chrome-launcher')));
  const startedAt = new Date().toISOString();
  const timestamp = startedAt.replaceAll(':', '-');
  const directory = resolve(options.out ?? join(root, '.local/quality-audits', timestamp));
  if (existsSync(join(directory, 'summary.json'))) throw new Error('Choose a new --out directory to preserve the previous samples');
  await mkdir(directory, { recursive: true });
  const summary = { startedAt, origin: base.origin, lighthouseVersion: version, devices, runs, budgets, results: [] };
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || getChromePath(), headless: true });
  try {
    for (const route of selected) {
      if (!route.path) {
        summary.results.push({ route: route.id, status: 'missing-fixture', needs: route.fixture });
        console.log(route.id, 'missing-fixture', route.fixture);
        continue;
      }
      const url = new URL(route.path, base).href;
      for (const device of devices) {
        const samples = [];
        for (let run = 1; run <= (route.diagnostic ? 1 : runs); run++) {
          const file = `${route.id}-${device}-${run}.json`;
          const rawPath = join(directory, file);
          const sample = await runSample(browser, lighthouse, desktopConfig, url, device, route, rawPath);
          samples.push({ run, ...sample, ...(existsSync(rawPath) && { file }) });
          if (sample.error) console.error(route.id, device, sample.error);
        }
        const result = summarizeSamples(samples, route);
        summary.results.push({ route: route.id, path: route.path, device, ...result });
        console.log(route.id, device, result.status, result.missedBudgets?.join(', ') ?? '');
        await writeFile(join(directory, 'summary.json'), JSON.stringify(summary, null, 2));
      }
    }
  } finally {
    await browser.close();
    await writeFile(join(directory, 'summary.json'), JSON.stringify(summary, null, 2));
  }
  console.log('Results:', directory);
  const failed = summary.results.some(row => row.status === 'invalid' || (options.check && !['pass', 'state-verified'].includes(row.status)));
  if (failed) process.exitCode = 1;
}

await audit();

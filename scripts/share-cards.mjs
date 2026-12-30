// Run npm run quality:setup once, then node scripts/share-cards.mjs from the repo root.
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const requireTools = createRequire(join(root, '.local/quality-tools/package.json'));
const requireLighthouse = createRequire(requireTools.resolve('lighthouse/package.json'));
const { default: puppeteer } = await import(pathToFileURL(requireLighthouse.resolve('puppeteer-core')));
const { getChromePath } = await import(pathToFileURL(requireLighthouse.resolve('chrome-launcher')));

const directory = join(root, 'apps/web/public/share');
await mkdir(directory, { recursive: true });
const browser = await puppeteer.launch({ executablePath: getChromePath(), headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630 });
  await page.goto(new URL('./share-cards.html', import.meta.url).href);
  await page.evaluate(async () => {
    await document.fonts.ready;
    if (!document.fonts.check('800 80px Pretendard')) throw new Error('Missing Pretendard');
    await Promise.all(Array.from(document.images, image => image.decode()));
  });
  for (const locale of ['ko', 'en']) {
    await page.evaluate(async language => {
      document.documentElement.lang = language;
      await document.fonts.ready;
    }, locale);
    const suffix = locale === 'en' ? '-en' : '';
    for (const card of await page.$$('section')) {
      const name = await card.evaluate(element => element.id);
      await card.screenshot({ path: join(directory, name + suffix + '.jpg'), quality: 94 });
    }
  }
} finally {
  await browser.close();
}

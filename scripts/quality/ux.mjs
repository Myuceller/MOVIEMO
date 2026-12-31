// Read-only guest flows in Chrome. Install the shared audit tools with npm run quality:setup.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { pageRoutes } from './routes.mjs';
import { checkArchiveLayout, checkCollectionEntry } from '../../apps/web/tests/archive-layout.browser.mjs';
import { checkGuestSettingsLayout, checkLoginFeedback } from '../../apps/web/tests/auth-layout.browser.mjs';
import { checkDiscoveryEntry, checkTabCodeLoading, checkTastePreview } from '../../apps/web/tests/discovery-entry.browser.mjs';
import { checkLanguageLoading } from '../../apps/web/tests/language-loading.browser.mjs';
import { checkListDiscovery, checkListLoginResume, checkMemberListDiscovery, checkWithdrawnList } from '../../apps/web/tests/list-discovery.browser.mjs';
import { checkGuestGlobalSearch, checkMovieSearchRequests } from '../../apps/web/tests/movie-search.browser.mjs';
import { checkMemberMovie } from '../../apps/web/tests/member-movie.browser.mjs';
import { checkEntryFonts } from '../../apps/web/tests/entry-fonts.browser.mjs';
import { checkThemeEntry } from '../../apps/web/tests/theme-entry.browser.mjs';
import { checkTierMobile } from '../../apps/web/tests/tier-mobile.browser.mjs';
import { checkGuestFriendsLayout } from '../../apps/web/tests/friends-layout.browser.mjs';
import { checkDelayedMemberDirectory } from '../../apps/web/tests/member-directory.browser.mjs';
import { checkSocialSkeletonLayout } from '../../apps/web/tests/skeleton-layout.browser.mjs';
import { checkDeferredWorkspaceAuth } from '../../apps/web/tests/workspace-auth.browser.mjs';
import { checkMovieProvidersLayout } from '../../apps/web/tests/movie-providers.browser.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const { values: options } = parseArgs({ options: {
  base: { type: 'string' }, tools: { type: 'string' }, devices: { type: 'string', default: 'desktop,mobile' },
  'member-fixture': { type: 'boolean' },
} });
if (!options.base) throw new Error('Pass --base=http://127.0.0.1:3046 or the production origin.');
const base = new URL(options.base);
if (!['http:', 'https:'].includes(base.protocol) || base.href !== base.origin + '/') {
  throw new Error('--base must be an HTTP(S) origin without credentials or a path');
}
const devices = [...new Set(options.devices.split(',').map(item => item.trim()))];
if (devices.some(device => !['desktop', 'mobile'].includes(device))) throw new Error('Choose desktop and/or mobile for --devices.');

const requireTools = createRequire(join(resolve(options.tools ?? join(root, '.local/quality-tools')), 'package.json'));
const requireLighthouse = createRequire(requireTools.resolve('lighthouse/package.json'));
const { default: puppeteer } = await import(pathToFileURL(requireLighthouse.resolve('puppeteer-core')));
const { getChromePath } = await import(pathToFileURL(requireLighthouse.resolve('chrome-launcher')));
const nav = 'nav[aria-label="주 메뉴"]';

async function openView(page, view) {
  await page.goto(new URL('/app#' + view, base).href, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector(nav + ' a[aria-current="page"][href="#' + view + '"]', { visible: true });
}

async function activate(page, selector, device) {
  await page.waitForSelector(selector, { visible: true });
  if (device === 'mobile') {
    try {
      await page.tap(selector);
    } catch (error) {
      throw new Error('Could not tap ' + selector + ': ' + error.message);
    }
  } else {
    await page.focus(selector);
    await page.keyboard.press('Enter');
  }
}

async function checkGuestRecommendations(page, device) {
  const { selector } = pageRoutes().find(route => route.id === 'themes');
  await openView(page, 'themes');
  await page.waitForSelector(selector, { visible: true });
  const action = 'main header + button[type="button"]';
  await page.waitForSelector(action, { visible: true });
  await activate(page, action, device);
  await page.waitForSelector('dialog[open] input[autocomplete="current-password"]', { visible: true });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

async function waitForMenuHighlight(page) {
  // Check the painted pill, including its final position after the slide.
  await page.waitForFunction(selector => {
    const menu = document.querySelector(selector);
    const selected = menu?.querySelector('a[aria-current="page"]');
    const highlight = menu?.querySelector(':scope > span[aria-hidden="true"]');
    if (!selected || !highlight || !highlight.checkVisibility({ opacityProperty: true })) return false;
    const link = selected.getBoundingClientRect();
    const pill = highlight.getBoundingClientRect();
    return ['left', 'top', 'width', 'height'].every(key => Math.abs(link[key] - pill[key]) <= 1);
  }, {}, nav);
}

// The loading header can be replaced between locating a link and dispatching a tap.
// Tap the original screen coordinates so a moving target still fails the test.
async function tapMenuPosition(page, selector) {
  const center = await page.$eval(selector, link => {
    const { x, y, width, height } = link.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  await page.touchscreen.tap(center.x, center.y);
}

async function checkNavigation(page, device) {
  await openView(page, 'discover');
  // The entry shell and the live workspace each render their own menu.
  await page.waitForSelector('main:not([aria-busy])');
  await waitForMenuHighlight(page);
  const initialHistoryLength = await page.evaluate(() => history.length);
  for (const view of ['diary', 'collection', 'collection']) {
    const link = nav + ' a[href="#' + view + '"]';
    if (device === 'mobile') await tapMenuPosition(page, link);
    else await activate(page, link, device);
    await page.waitForSelector(link + '[aria-current="page"]');
  }
  assert.equal(await page.evaluate(() => history.length) - initialHistoryLength, 2, 'Changing views adds one entry per distinct view');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector(nav + ' a[href="#diary"][aria-current="page"]');
  await page.goForward({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector(nav + ' a[href="#collection"][aria-current="page"]');
  await waitForMenuHighlight(page);
  await page.setViewport({ ...page.viewport(), width: device === 'mobile' ? 430 : 1024 });
  await waitForMenuHighlight(page);
}

async function checkTabScroll(page, device) {
  await page.goto(new URL('/app?collection=tier#collection', base).href, { waitUntil: 'domcontentloaded' });
  await activate(page, 'main button:has(strong)', device);
  await page.waitForSelector('main [aria-label="영화를 담을 등급"]', { visible: true });

  const target = nav + ' a[href="#themes"]';
  const initialScrollY = await page.$eval(target, link => {
    // Focus before scrolling so the desktop keyboard check cannot scroll the menu into view.
    link.focus({ preventScroll: true });
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    return window.scrollY;
  });
  assert.ok(initialScrollY > 0, 'The tier editor must be scrolled down before switching tabs');
  if (device === 'mobile') await page.tap(target);
  else await page.keyboard.press('Enter');

  // Check the first active frame, before a smooth scroll could finish.
  await page.waitForSelector(target + '[aria-current="page"]');
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'The new tab starts at the top');
  await waitForMenuHighlight(page);
  assert.equal(await page.evaluate(() => window.scrollY), 0, 'The page stays at the top after the transition');
}

const movieDialog = 'dialog[open][data-history-key="moviemoMovie"]';
const loginDialog = 'dialog[open][data-history-key="moviemoLogin"]';

async function waitForDialogTransition(page, selector) {
  await page.waitForSelector(selector, { visible: true });
  await page.$eval(selector, dialog =>
    Promise.allSettled(dialog.getAnimations().map(animation => animation.finished)));
}

async function closeLinkedDialog(page, selector, device) {
  await waitForDialogTransition(page, selector);
  const closeButton = selector + ' button[aria-label="닫기"]';
  if (device === 'mobile') await activate(page, closeButton, device);
  else await page.click(closeButton);
  await page.waitForSelector(selector, { hidden: true });
}

async function checkDiscoveryAfterDismissal(page, expectedUrl) {
  // The dialog unmounts before history.back() completes.
  await page.waitForFunction(() =>
    !document.querySelector('dialog[open]') && !history.state?.moviemoMovie && !history.state?.moviemoLogin);
  assert.equal(page.url(), expectedUrl.href, 'Closing a linked movie clears only the movie and action parameters');
}

async function checkMovieLinkDismissal(page, device) {
  await page.goto(new URL('/app?source=community&movie=interstellar#discover', base).href, { waitUntil: 'domcontentloaded' });
  await closeLinkedDialog(page, movieDialog, device);
  await checkDiscoveryAfterDismissal(page, new URL('/app?source=community#discover', base));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('main:not([aria-busy])');
  await waitForMenuHighlight(page);
  assert.equal(await page.$('dialog[open]'), null, 'Reloading does not reopen the dismissed movie');
}

async function checkRecordLinkDismissal(page, device) {
  const url = new URL('/app?movie=interstellar&action=record#discover', base);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await closeLinkedDialog(page, loginDialog, device);
  await waitForDialogTransition(page, movieDialog);
  assert.equal(page.url(), new URL('/app?movie=interstellar#discover', base).href);
  assert.equal(await page.$eval(movieDialog + ':not([data-closing]) h2', title => title.textContent), '인터스텔라');
  assert.ok(await page.evaluate(() => history.state?.moviemoMovie && !history.state?.moviemoLogin),
    'Dismissing login leaves only the movie in the current history entry');
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await checkDiscoveryAfterDismissal(page, new URL('/app#discover', base));
}

async function checkDialogBack(page, device) {
  await openView(page, 'diary');
  await page.waitForSelector('main:not([aria-busy])');
  await activate(page, nav + ' a[href="#discover"]', device);
  const poster = 'article button[aria-label$=" 기록 열기"]';
  await activate(page, poster, device);
  await waitForDialogTransition(page, movieDialog);
  await activate(page, movieDialog + ' ::-p-aria([name="로그인하고 기록하기"][role="button"])', device);
  await page.waitForSelector('dialog[open] input[autocomplete="current-password"]');
  for (const remaining of [1, 0]) {
    await page.goBack({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(count => document.querySelectorAll('dialog[open]').length === count, {}, remaining);
    assert.equal(new URL(page.url()).hash, '#discover', 'Back closes one dialog while staying on the same tab');
    if (remaining) assert.ok(await page.$(movieDialog));
  }
  assert.ok(await page.$eval(poster, button => button === document.activeElement));
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector(nav + ' a[href="#diary"][aria-current="page"]');
}

async function checkMenuAndSkipLink(page) {
  await openView(page, 'collection');
  const links = await page.$$eval(nav + ' a', items => items.map(item => ({
    label: item.innerText.trim(), href: item.href,
  })));
  for (const { label, href } of links) {
    const namedLink = await page.$('::-p-aria([name="' + label + '"][role="link"])');
    assert.ok(namedLink, 'A menu link has the accessible name ' + label);
    assert.equal(await namedLink.evaluate(el => el.href), href, 'The visible label names the intended link: ' + label);
  }
  await page.focus('a.skip-link');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.activeElement.id === 'main');
  assert.equal(new URL(page.url()).hash, '#collection', 'Skipping the menu preserves the selected view');
  await page.waitForSelector(nav + ' a[href="#collection"][aria-current="page"]');
}

async function checkCatalogPagingFromTop(page, device) {
  const list = 'section[aria-label="영화 목록"]';
  const pager = 'nav[aria-label="영화 목록 페이지"]';
  let pendingPage;
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  page.on('request', async request => {
    const url = new URL(request.url());
    if (url.pathname !== '/api/movies') return request.continue();
    const pageNumber = Number(url.searchParams.get('page'));
    if (pendingPage) await pendingPage.promise;
    const data = Array.from({ length: pageNumber === 1 ? 20 : 2 }, (_, index) => ({
      id: String(pageNumber * 100 + index), title: `검사 영화 ${pageNumber}-${index + 1}`,
      originalTitle: '', genres: [], rating: null, poster: null, description: '', source: 'tmdb', year: 2025,
    }));
    await request.respond({ contentType: 'application/json', body: JSON.stringify({
      data, pagination: { page: pageNumber, totalPages: 2, totalResults: 22 },
    }) });
  });

  async function startPageChange(button) {
    await page.$eval(button, element => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
    pendingPage = Promise.withResolvers();
    await activate(page, button, device);
    const skeleton = list + '[aria-busy="true"] [data-skeleton="visible"]';
    await page.waitForSelector(skeleton, { visible: true });
    const layout = await page.$eval('section[aria-labelledby="discover-title"]', section => {
      const title = section.querySelector('#discover-title');
      const filters = section.querySelectorAll('button[aria-pressed]');
      const controls = [
        title.previousElementSibling, title, section.querySelector('input[aria-label="영화 검색"]'),
        ...filters,
      ];
      const poster = section.querySelector('[data-skeleton="visible"] > :first-child > :first-child');
      const posterBounds = poster.getBoundingClientRect();
      return {
        sectionTop: section.getBoundingClientRect().top,
        firstPosterTop: posterBounds.top,
        firstPosterInView: posterBounds.bottom <= innerHeight && posterBounds.height > 0,
        eyebrowText: title.previousElementSibling.textContent.trim(),
        controlsInView: filters.length > 0 && controls.every(control => {
          const { top, bottom, height } = control.getBoundingClientRect();
          return top >= 0 && bottom <= innerHeight && height > 0;
        }),
      };
    });
    assert.ok(Math.abs(layout.sectionTop) <= 1, `Discovery section opened at ${layout.sectionTop}px after activating ${button}`);
    assert.equal(layout.eyebrowText, '01 / FIND YOUR NEXT SCENE');
    assert.ok(layout.controlsInView && layout.firstPosterInView, 'Heading, search, filters and first poster are visible together');
    assert.ok(await page.$eval(list, region => region === document.activeElement), 'Focus moves to the movie list');
    return layout.firstPosterTop;
  }
  async function showPage(pageNumber) {
    pendingPage.resolve();
    const firstPoster = list + ' button[aria-label="검사 영화 ' + pageNumber + '-1 기록 열기"]';
    await page.waitForSelector(firstPoster, { visible: true });
    return page.$eval(firstPoster, poster => poster.getBoundingClientRect().top);
  }
  try {
    await openView(page, 'discover');
    await page.waitForSelector(pager);
    const loadingTop = await startPageChange(pager + ' button:last-child');
    const posterTop = await showPage(2);
    const sectionTop = await page.$eval('section[aria-labelledby="discover-title"]', section => section.getBoundingClientRect().top);
    console.log('SHORT_PAGE', device, { loadingTop, posterTop, sectionTop });
    assert.ok(Math.abs(posterTop - loadingTop) <= 1, 'The first poster replaces the skeleton in place');
    assert.ok(Math.abs(sectionTop) <= 1, 'The heading remains at the viewport top after the last page loads');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), '영화 목록');
    if (device === 'desktop') {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), '검사 영화 2-1 기록 열기');
    }
    const lastPosterBottom = await page.$eval(list + ' article:last-child', card => card.getBoundingClientRect().bottom);
    const pagerTop = await page.$eval(pager, navigation => navigation.getBoundingClientRect().top);
    assert.ok(pagerTop >= lastPosterBottom && pagerTop - lastPosterBottom < 100, 'The pager follows the short final row');

    await startPageChange(pager + ' button:first-child');
    const readerPosition = await page.evaluate(() => {
      window.scrollBy({ top: 140, behavior: 'instant' });
      return window.scrollY;
    });
    await showPage(1);
    assert.ok(Math.abs(await page.evaluate(() => window.scrollY) - readerPosition) <= 1, 'The response preserves scrolling during loading');
  } finally {
    pendingPage?.resolve();
  }
}

async function measureMovieOpen(page, device, poster, movieTitle) {
  const inputType = device === 'mobile' ? 'pointerdown' : 'keydown';
  await page.$eval(poster, (button, { inputType, movieTitle }) => {
    performance.clearMeasures('qa-movie-open');
    button.addEventListener(inputType, event => {
      if (!event.isTrusted || (event.type === 'keydown' && event.key !== 'Enter')) return;
      const inputTime = event.timeStamp;
      function waitForVisibleTitle() {
        const dialog = document.querySelector('dialog[open]');
        const heading = dialog?.querySelector('h2');
        if (heading?.textContent === movieTitle) {
          const bounds = heading.getBoundingClientRect();
          if (bounds.height > 0 && bounds.top < innerHeight && bounds.bottom > 0 && Number(getComputedStyle(dialog).opacity) > 0) {
            requestAnimationFrame(() => performance.measure('qa-movie-open', { start: inputTime, end: performance.now() }));
            return;
          }
        }
        requestAnimationFrame(waitForVisibleTitle);
      }
      requestAnimationFrame(waitForVisibleTitle);
    }, { once: true, capture: true });
  }, { inputType, movieTitle });
  await activate(page, poster, device);
  const elapsed = await page.waitForFunction(() => performance.getEntriesByName('qa-movie-open', 'measure')[0]?.duration);
  return Math.round(await elapsed.jsonValue());
}

async function checkMovieLoginAndFocus(page, device) {
  await openView(page, 'discover');
  const poster = 'article button[aria-label$=" 기록 열기"]';
  await page.waitForSelector(poster, { visible: true });
  const movieTitle = await page.$eval(poster, el => el.getAttribute('aria-label').replace(/ 기록 열기$/, ''));
  const firstOpenMs = await measureMovieOpen(page, device, poster, movieTitle);
  // The mobile sheet slides in from below. A touch needs the button inside
  // the visual viewport, not just attached to the open dialog.
  await waitForDialogTransition(page, 'dialog[open]');
  const loginButton = 'dialog[open] ::-p-aria([name="로그인하고 기록하기"][role="button"])';
  await activate(page, loginButton, device);
  await page.waitForFunction(() => document.activeElement.closest('dialog')?.querySelector('h2')?.textContent === '로그인하고 별점 남기기');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 1);
  assert.equal(await page.$eval('dialog[open] h2', el => el.textContent), movieTitle);
  assert.ok(await page.$eval(loginButton, el => el === document.activeElement), 'Focus returns to the record button');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.ok(await page.$eval(poster, el => el === document.activeElement), 'Focus returns to the original movie poster');
  const reopenMs = await measureMovieOpen(page, device, poster, movieTitle);
  console.log('MOVIE_OPEN', device, JSON.stringify({ firstOpenMs, reopenMs }), 'input to visible title + next frame (ms). Detail API completion and INP require separate measurements.');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

// 한글 접근성 이름으로 검사하므로 실행 기기의 브라우저 언어에 의존하지 않는다.
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || getChromePath(),
  headless: true,
  args: ['--accept-lang=ko-KR'],
});
try {
  for (const device of devices) {
    const context = await browser.createBrowserContext();
    for (const [name, check] of [
      ['Load English translations only for English visits and language switches', page => checkLanguageLoading(page, base)],
      ['Start each catalog page at the discovery heading', checkCatalogPagingFromTop],
      ['Request only the new search when leaving page two', page => checkMovieSearchRequests(page, base)],
      ['Guest global search and public profile navigation', page => checkGuestGlobalSearch(page, base)],
      ['First movie open, login gate and focus on dismissal', checkMovieLoginAndFocus],
      ['Back through login and movie before changing tabs', checkDialogBack],
      ['Dismiss a direct movie link and reload without reopening it', checkMovieLinkDismissal],
      ['Dismiss a record-link login prompt and return through the movie', checkRecordLinkDismissal],
      ['Back and Forward through workspace tabs', checkNavigation],
      ['Start themes at the top after scrolling in the tier editor', checkTabScroll],
      ...(device === 'mobile' ? [['Edit ranks, keep search filters and drag a poster while scrolling', page => checkTierMobile(page, base)]] : []),
      ['Visible menu names and skip to current content', checkMenuAndSkipLink],
      ['Guest recommendation prompt opens sign-in', checkGuestRecommendations],
      ['Theme heading before and after hydration', page => checkThemeEntry(page, base)],
      ['Landing and document layout during font loading', page => checkEntryFonts(page, base)],
      ['Responsive discovery artwork before hydration', page => checkDiscoveryEntry(page, base)],
      ['Head tap, sample card entrance and reduced motion', page => checkTastePreview(page, base)],
      ['Load the active tab code once and defer the character until discovery', page => checkTabCodeLoading(page, base)],
      ['Keep the collection stable while loading fonts and check search', page => checkCollectionEntry(page, base)],
      ['Guest settings during session and poster loading', page => checkGuestSettingsLayout(page, base)],
      ['Guest friends and group login destinations without public records', page => checkGuestFriendsLayout(page, base)],
      ['Print and collection while their editors load', page => checkArchiveLayout(page, base)],
      ['Stable record action during provider lookup', page => checkMovieProvidersLayout(page, base)],
    ]) {
      const page = await context.newPage();
      try {
        const mobile = device === 'mobile';
        await page.setViewport({ width: mobile ? 390 : 1280, height: mobile ? 844 : 900, isMobile: mobile, hasTouch: mobile });
        page.setDefaultTimeout(15000);
        await check(page, device);
        console.log('PASS', device, name);
      } catch (error) {
        process.exitCode = 1;
        console.error('FAIL', device, name, error.message);
      } finally {
        await page.close();
      }
    }
    await context.close();
    if (options['member-fixture']) {
      const mobile = device === 'mobile';
      const viewport = { width: mobile ? 390 : 1280, height: mobile ? 844 : 900, isMobile: mobile, hasTouch: mobile };
      await checkMemberMovie(browser, base, viewport);
      console.log('PASS', device, 'Member movie details, watchlist updates and viewing history without a full archive read');
      await checkListDiscovery(browser, base, viewport);
      await checkListLoginResume(browser, base, viewport);
      console.log('PASS', device, 'Cancel login, then save the selected list once across login and reload');
      await checkMemberListDiscovery(browser, base, viewport);
      await checkWithdrawnList(browser, base, viewport);
      console.log('PASS', device, 'List browsing, viewing progress, bookmarks and withdrawn publications');
      await checkDeferredWorkspaceAuth(browser, base, viewport);
      console.log('PASS', device, 'Deferred guest auth, login modal and signup consent across tabs');

      for (const [name, check] of [
        ['Stable sign-in form during validation, requests and failures', checkLoginFeedback],
        ['Delayed member requests and group invitations', checkDelayedMemberDirectory],
        ['Social loading, navigation, record editor and image export controls', checkSocialSkeletonLayout],
      ]) {
        const memberContext = await browser.createBrowserContext();
        try {
          const page = await memberContext.newPage();
          await page.setViewport(viewport);
          await check(page, base);
          console.log('PASS', device, name);
        } finally {
          await memberContext.close();
        }
      }
    }
  }
} finally {
  await browser.close();
}

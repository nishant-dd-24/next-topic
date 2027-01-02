// The whole built app in Chrome, with a made-up GitHub and a made-up tutor. Run: node tools/ui/whole.mjs [--see]
// Nothing leaves this computer: every request is answered here, and one to any other address counts as a failure.
// --see: with a visible window, slowly. This file was written without a browser at hand. In step 41 it may be repaired,
// and each repair is named in handover/41.md. After step 41 it isn't changed any more.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { KEY, services, TOKEN } from './services.mjs';

const flat = (node, path = '') => Object.entries(node).flatMap(([key, value]) => (typeof value === 'string' ? [[path + key, value]] : flat(value, path + key + '.')));
const TEXTS = Object.fromEntries([...flat(JSON.parse(readFileSync('copy/strings.json', 'utf8'))), ...flat(JSON.parse(readFileSync('copy/plan.json', 'utf8')))]);
const t = (id) => { if (TEXTS[id] === undefined) throw new Error('No text ' + id); return TEXTS[id]; };
const ATTACK = '<img src=x onerror="window.hacked=1"><script>window.hacked=2</script> javascript:alert(1) \u202Eabc';
const see = process.argv.includes('--see');
const URL_HERE = 'http://127.0.0.1:4199/';

let failed = 0;
const check = (name, ok, seen = '') => { console.log((ok ? 'ok    ' : 'FAIL  ') + name + (ok || seen === '' ? '' : '\n      ' + String(seen).slice(0, 400))); if (!ok) failed += 1; };
await build({ logLevel: 'error' });
const server = await preview({ preview: { port: 4199, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' });
const browser = await chromium.launch({ channel: process.env.CHANNEL ?? 'chrome', headless: !see, slowMo: see ? 400 : 0 });

/** A made-up service on this computer, with a certificate of its own. Chrome itself decides here what a page may ask and read.
 *  /open lets every page read, /closed answers but lets none, /moved sends on to /open */
const SERVICE = 'https://127.0.0.1:4198';
const SERVICE_KEY = 'FALSE.key/of+any~format=';
/** Chrome itself reports a reply that it keeps from the page. At these two addresses that is wanted */
const refused = (words) => ['/closed/', '/moved/'].some((path) => words.startsWith("Access to fetch at '" + SERVICE + path));
function ownService() {
  const there = mkdtempSync(join(tmpdir(), 'made-up-service-'));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=127.0.0.1', '-keyout', join(there, 'key'), '-out', join(there, 'cert')], { stdio: 'ignore' });
  const [key, cert] = ['key', 'cert'].map((name) => readFileSync(join(there, name)));
  rmSync(there, { recursive: true });
  const asked = [];
  const server = createServer({ key, cert }, (request, response) => {
    let body = '';
    request.on('data', (more) => { body += more; });
    request.on('end', () => {
      asked.push({ method: request.method, path: request.url, key: request.headers.authorization ?? null, body });
      const open = request.url.startsWith('/open/') ? { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization, content-type' } : {};
      if (request.url.startsWith('/moved/')) { response.writeHead(307, { location: request.url.replace('/moved/', '/open/'), 'access-control-allow-origin': '*' }).end(); return; }
      if (request.method === 'OPTIONS') { response.writeHead(204, open).end(); return; }
      const right = request.headers.authorization === 'Bearer ' + SERVICE_KEY;
      const reply = right ? { model: 'tutor-large-2', choices: [{ finish_reason: 'stop', message: { content: 'Right.\n## 1+' } }], usage: { prompt_tokens: 1000, completion_tokens: 60 } } : { error: { message: 'wrong key' } };
      response.writeHead(right ? 200 : 401, { 'content-type': 'application/json', ...open }).end(JSON.stringify(reply));
    });
  });
  return { asked, open: () => new Promise((done) => { server.listen(4198, '127.0.0.1', done); }), close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }) };
}

/** A fresh browser with nothing stored. s: what the services do */
async function person(options = {}) {
  const s = services();
  const context = await browser.newContext({ viewport: { width: 411, height: 915 }, permissions: ['clipboard-read', 'clipboard-write'], ...options });
  const wrong = [];
  await context.route('**/*', async (route) => {
    const request = route.request();
    if (request.url().startsWith(URL_HERE) || request.url().startsWith('data:') || (options.ignoreHTTPSErrors && request.url().startsWith(SERVICE))) { await route.continue(); return; }
    const reply = await s.answer(request.method(), request.url(), request.headers(), request.postData());
    if (reply === null) { wrong.push('asked for ' + request.url()); await route.abort(); } else if (reply === 'gone') await route.abort('internetdisconnected');
    else await route.fulfill(reply).catch(() => undefined); // the page was closed meanwhile
  });
  const open = async () => {
    const page = await context.newPage();
    page.on('pageerror', (error) => { wrong.push('error: ' + error.message); });
    page.on('console', (line) => { if (line.type() === 'error' && !/Failed to load resource/.test(line.text()) && !refused(line.text())) wrong.push('console: ' + line.text()); });
    await page.goto(URL_HERE);
    await page.waitForFunction(() => ['ready', 'elsewhere', 'failed'].includes(document.documentElement.dataset.app ?? ''), undefined, { timeout: 20_000 });
    return page;
  };
  return { s, context, wrong, open };
}
const tab = (page, id) => page.locator('nav.tabs button', { hasText: t('nav.' + id) }).click();
const row = (page, words) => page.locator('button.row', { hasText: words }).first().click();
const press = (page, words) => page.getByRole('button', { name: words, exact: true }).first().click();
const screen = (page) => page.locator('.app').getAttribute('data-screen');
const until = (page, words) => page.getByText(words, { exact: false }).first().waitFor({ timeout: 15_000 });
const later = (days) => { const day = new Date(performance.timeOrigin + days * 86_400_000); return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
/** The signal of one page, on and off. Both are said to Chrome outright. context.setOffline(false) only ends the pretending: on a computer
 *  without a network, Chrome then rightly says that there is no signal. A wait of 1 ms makes Chrome use "on" instead of the computer's own state.
 *  navigator.onLine and the events online and offline still come from Chrome itself */
async function signalOf(context, page) {
  const chrome = await context.newCDPSession(page);
  await chrome.send('Network.enable');
  return (on) => chrome.send('Network.emulateNetworkConditions', { offline: !on, latency: 1, downloadThroughput: 100_000_000, uploadThroughput: 100_000_000 });
}
const online = (page) => page.evaluate(() => navigator.onLine);
async function connect(page) {
  await tab(page, 'settings');
  await row(page, t('settings.connection'));
  const field = (label) => page.locator('label.field', { hasText: t(label) }).locator('input');
  const form = async (key, fields) => {
    await page.locator('.row', { hasText: t(key) }).getByRole('button', { name: t('connect.paste') }).click();
    if ((await page.locator('label.field').count()) !== fields) throw new Error(t(key) + ' opens other fields too');
  };
  await form('connect.ai', 1);
  await field('connect.ai').fill(KEY);
  await press(page, t('connect.saveKey'));
  await form('connect.github', 2);
  await field('connect.github').fill(TOKEN);
  await field('connect.until').fill(later(80));
  await press(page, t('connect.save'));
  await page.locator('.row', { hasText: t('connect.github') }).getByText(t('connect.saved'), { exact: true }).waitFor({ timeout: 15_000 });
  await tab(page, 'now');
}
const lessons = (s) => Object.entries(s.github.files()).filter(([path]) => path.startsWith('lessons/')).map(([, text]) => JSON.parse(text)).filter((file) => file.kind === 'lesson');
async function part(name, work, options) {
  console.log('\n' + name);
  const who = await person(options);
  try { await work(who); } catch (error) { check(name, false, error.message); }
  check('nothing else was asked for, and no error came', who.wrong.length === 0, who.wrong.join('\n      '));
  await who.context.close();
}

await part('First start, keys, a lesson', async ({ s, open }) => {
  const page = await open();
  check('the app is ready and shows Now', (await screen(page)) === 'now');
  await connect(page);
  const html = await page.content();
  const local = await page.evaluate(() => JSON.stringify(localStorage));
  check('no key stands in the page or in the open storage', ![html, local].some((text) => text.includes(KEY) || text.includes(TOKEN)));
  await page.locator('#answer').click();
  await page.keyboard.type('too few decimals', { delay: 30 });
  await page.locator('[data-screen=lesson]').waitFor();
  check('typing on Now opens the lesson, and nothing typed is lost', (await page.locator('#answer').inputValue()) === 'too few decimals', await page.locator('#answer').inputValue());
  check('the box keeps the focus, so the keyboard stays', await page.evaluate(() => document.activeElement?.id === 'answer'));
  s.replies = ['Not yet. "too few decimals" isn\'t the reason. What does the machine keep?\n## 1- 2- 3-'];
  await press(page, t('lesson.check'));
  await until(page, 'What does the machine keep?');
  check('the quoted words are marked in their answer', (await page.locator('.mine mark').textContent()) === 'too few decimals');
  check('the tutor\'s question is the large one', (await page.locator('[data-ui=ask]').innerText()).includes('What does the machine keep?'));
  await page.keyboard.press('Escape');
  await page.locator('[data-screen=now]').waitFor();
  await page.waitForFunction(() => true);
  for (let i = 0; i < 40 && lessons(s).length === 0; i++) await page.waitForTimeout(250);
  check('one lesson file with one answer lies on GitHub', lessons(s).length === 1 && lessons(s)[0].turns.length === 1, JSON.stringify(lessons(s)).slice(0, 300));
});

await part('Closed while the reply is on its way', async ({ s, open }) => {
  let page = await open();
  await connect(page);
  let release = () => undefined;
  s.held = new Promise((done) => { release = done; });
  await page.locator('#answer').fill('the nearest value');
  await page.locator('[data-screen=lesson]').waitFor();
  await press(page, t('lesson.check'));
  await page.locator('.waiting').waitFor();
  await page.close();
  s.held = null;
  release();
  s.replies = ['Not yet. Nearest to what?\n## 1- 2- 3-'];
  page = await open();
  if ((await screen(page)) === 'now') await page.locator('#answer, .choices .btn').first().click();
  if ((await screen(page)) === 'now') await page.keyboard.type(' ');
  await until(page, 'Nearest to what?');
  await page.keyboard.press('Escape');
  for (let i = 0; i < 40 && lessons(s).length === 0; i++) await page.waitForTimeout(250);
  const said = lessons(s).flatMap((file) => file.turns).filter((turn) => turn.said === 'the nearest value');
  check('the answer is there exactly once', said.length === 1, JSON.stringify(lessons(s)).slice(0, 300));
});

await part('Foreign text stays text', async ({ s, open }) => {
  const page = await open();
  await connect(page);
  s.replies = ['Not yet. ' + ATTACK + ' What is kept?\n## 1- 2- 3-'];
  await page.locator('#answer').fill(ATTACK);
  await page.locator('[data-screen=lesson]').waitFor();
  await press(page, t('lesson.check'));
  await until(page, 'What is kept?');
  check('nothing in it ran', (await page.evaluate(() => window.hacked)) === undefined);
  check('it stands there as text, without signs that turn the writing round', await page.evaluate(() => document.body.innerText.includes('<img src=x') && !document.body.innerText.includes('\u202E')));
  check('no picture and no script came into the page', (await page.locator('.app img, .app script').count()) === 0);
  await tab(page, 'now').catch(async () => { await page.keyboard.press('Escape'); });
  await tab(page, 'topics');
  await page.locator('[data-ui=find]').fill(ATTACK);
  check('nor in the search', (await page.evaluate(() => window.hacked)) === undefined && (await page.locator('.app img').count()) === 0);
});

await part('No signal, and signal again', async ({ s, open, context }) => {
  const page = await open();
  const signal = await signalOf(context, page);
  await signal(true);
  await connect(page);
  check('with signal, Chrome says so and Now doesn\'t speak of it', (await online(page)) && (await page.getByText(t('notice.offline')).count()) === 0);
  s.offline = true;
  await signal(false);
  check('without signal, Chrome says so', !(await online(page)));
  await until(page, t('notice.offline'));
  await page.locator('#answer').fill('the nearest value');
  await page.locator('[data-screen=lesson]').waitFor();
  await press(page, t('lesson.check'));
  await until(page, t('lesson.saved'));
  check('the answer is saved and waits', s.asked.length === 0, s.asked.length);
  s.offline = false;
  await signal(true);
  check('signal is back, and Chrome says so', await online(page));
  await until(page, 'What does the machine keep?');
  check('it goes out by itself when signal is back', s.asked.length === 1, s.asked.length);
});

await part('Now: question and box stand still', async ({ s, open, context }) => {
  const page = await open();
  // On a computer without a network, the notice "No signal" would stand above the question
  await (await signalOf(context, page))(true);
  await connect(page);
  const places = () => page.evaluate(() => { const top = (q) => Math.round(document.querySelector(q)?.getBoundingClientRect().top ?? -1); return { question: top('[data-ui=ask]'), box: top('.card') < 0 ? top('.box') : top('.card'), field: top('#answer') }; });
  const near = (a, b) => Object.keys(a).every((key) => Math.abs(a[key] - b[key]) <= 1);
  const inView = (words) => page.getByRole('button', { name: words, exact: true }).first().evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; });
  for (const theme of ['Charcoal', 'Rosewood', 'Gold']) {
    await page.setViewportSize({ width: 381, height: 821 });
    await tab(page, 'settings');
    await row(page, t('settings.look'));
    await page.locator('label.tile', { hasText: theme }).click();
    await tab(page, 'now');
    const before = await places();
    await page.locator('#answer').click();
    // The keyboard: the page gets lower while the field has the focus
    await page.setViewportSize({ width: 381, height: 500 });
    await page.waitForFunction(() => document.documentElement.dataset.typing !== undefined);
    // Android's web view brings a field that was tapped to the middle of the page by itself. Chrome on a laptop doesn't
    await page.evaluate(() => { document.querySelector('.scroll').scrollTop += 120; });
    await page.waitForTimeout(150);
    const tapped = await places();
    check(theme + ': a tap on the box moves neither question nor box', near(before, tapped), JSON.stringify([before, tapped]));
    await page.keyboard.type('t');
    await page.locator('[data-screen=lesson]').waitFor();
    const typed = await places();
    check(theme + ': nor does the first letter', near(before, typed), JSON.stringify([before, typed]));
    check(theme + ': and the question is still whole', await page.evaluate(() => [...document.querySelectorAll('.pinned, .card .ask')].every((el) => el.scrollHeight <= el.clientHeight + 1)));
    await page.keyboard.type('he machine keeps the nearest value it has, and that is a little above or below. '.repeat(4));
    check(theme + ': the button is in view while a long answer is typed', await inView(t('lesson.check')));
    check(theme + ': the keyboard closes, and the lesson stands as always', await (async () => { await page.setViewportSize({ width: 381, height: 821 }); await page.waitForTimeout(150); return page.evaluate(() => Math.abs(document.querySelector('.foot').getBoundingClientRect().bottom - innerHeight) < 60); })());
    await page.locator('#answer').fill('');
    await page.keyboard.press('Escape');
    await page.locator('[data-screen=now]').waitFor();
  }
  check('nothing was asked', s.asked.length === 0, s.asked.length);
});

await part('Another service', async ({ s, open, context }) => {
  const service = ownService();
  await service.open();
  try {
    const page = await open();
    // This computer may have no network, and then the app rightly asks nobody
    await (await signalOf(context, page))(true);
    await connect(page);
    const field = (label) => page.locator('label.field', { hasText: t(label) }).locator('input').first();
    const form = async (last) => {
      await tab(page, 'settings');
      await row(page, t('settings.models'));
      await press(page, t('models.service'));
      if (last !== undefined) await row(page, last);
    };
    const test = async (path, key, words) => {
      await field('add.serviceAddress').fill(SERVICE + path);
      await field('add.serviceKey').fill(key);
      await press(page, t('add.test'));
      await until(page, words);
    };
    await form();
    await field('add.serviceName').fill('Made-up AI');
    await field('add.id').fill('tutor-large-2');
    await field('add.in').fill('0.6');
    await field('add.out').fill('2.2');
    await test('/closed/v1', SERVICE_KEY, t('add.noPages'));
    check('a service that lets no app read its replies is named as that', true);
    service.asked.length = 0;
    await test('/moved/v1', SERVICE_KEY, t('add.noPages'));
    check('a key follows no redirect', !service.asked.some((one) => one.path.startsWith('/open/') && one.key !== null), JSON.stringify(service.asked));
    await test('/open/v1', 'FALSE-wrong', t('add.wrongKey'));
    check('a refused key is named as that', true);
    check('nothing can be saved before it answered', (await page.getByRole('button', { name: t('add.serviceSave') }).count()) === 0);
    await test('/open/v1/', SERVICE_KEY, t('add.works').split('{')[0]);
    await press(page, t('add.serviceSave'));
    await until(page, t('add.serviceSaved').replace('{name}', 'Made-up AI'));
    await form('Made-up AI');
    check('it is saved, with its address and without a sign of its key', (await field('add.serviceAddress').inputValue()) === SERVICE + '/open/v1' && !(await page.content()).includes(SERVICE_KEY));
    service.asked.length = 0;
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.app === 'ready');
    await form('Made-up AI');
    await press(page, t('add.test'));
    await until(page, t('add.works').split('{')[0]);
    check('after a restart its key is still there, and goes to this address', service.asked.some((one) => one.path === '/open/v1/chat/completions' && one.key === 'Bearer ' + SERVICE_KEY));
    for (let i = 0; i < 100 && !JSON.stringify(s.github.files()).includes(SERVICE); i++) await page.waitForTimeout(100);
    const sent = JSON.stringify(s.github.files());
    check('the service is in the files, its key is not', sent.includes(SERVICE + '/open/v1') && !sent.includes(SERVICE_KEY));
    await field('add.serviceAddress').fill(SERVICE + '/closed/v1');
    await until(page, t('add.keyAgain'));
    service.asked.length = 0;
    await press(page, t('add.test'));
    await until(page, t('add.badKey'));
    check('another address never gets the old key', service.asked.length === 0, JSON.stringify(service.asked));
  } finally { await service.close(); }
}, { ignoreHTTPSErrors: true });

await part('Two tabs', async ({ open }) => {
  const one = await open();
  const two = await open();
  check('the second tab only offers to take over', (await screen(two)) === 'elsewhere');
  await press(two, t('connect.hereDo'));
  await two.locator('[data-screen=now]').waitFor({ timeout: 20_000 });
  await one.locator('[data-screen=elsewhere]').waitFor({ timeout: 10_000 });
  check('now the second one works and the first one offers', true);
});

await part('Look, sheet, keyboard, wide screen', async ({ open }) => {
  const page = await open();
  await tab(page, 'settings');
  await row(page, t('settings.look'));
  await page.locator('label.tile', { hasText: 'Gold' }).click();
  check('a theme counts at once', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'gold');
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => document.body !== null);
  check('and from the first moment after a restart', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'gold');
  await page.waitForFunction(() => document.documentElement.dataset.app === 'ready');
  await page.getByRole('button', { name: t('do.menu') }).first().click();
  check('the sheet has the focus, and the page behind it can\'t be reached', await page.evaluate(() => document.querySelector('[role=dialog]')?.contains(document.activeElement) === true && document.querySelector('.app')?.inert === true));
  await page.keyboard.press('Escape');
  check('Esc closes it', (await page.locator('[role=dialog]').count()) === 0);
  for (const id of ['now', 'topics', 'notebook', 'settings']) {
    await tab(page, id);
    const { violations } = await new AxeBuilder({ page }).analyze();
    check('nothing against the rules for access on ' + id, violations.length === 0, violations.map((one) => one.id + ': ' + one.nodes[0]?.html).join('\n      '));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await tab(page, 'now');
  check('on a wide screen the bar stands on the left', await page.evaluate(() => { const bar = document.querySelector('nav.tabs').getBoundingClientRect(); return bar.height > bar.width; }));
});

await browser.close();
await server.close();
console.log('\n' + (failed === 0 ? 'whole app: ok' : 'whole app: ' + String(failed) + ' FAILED'));
process.exit(failed === 0 ? 0 : 1);

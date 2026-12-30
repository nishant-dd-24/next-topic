// Compares every state of the app with the reference, element by element: tags, classes, names, texts, values, order.
//   node tools/ui/same.cjs --url http://localhost:5199/states.html [--only lesson,quick] [--kind page]
// --only: states whose names begin so. --kind: only list pages (page), Now (now) or lessons (lesson)
// The reference is ui/ui/index.html in the plan's folder. Another place: REFERENCE=/path/to/ui/ui/index.html
const fs = require('fs'), os = require('os'), path = require('path');
const arg = (name) => { const i = process.argv.indexOf('--' + name); return i < 0 ? null : process.argv[i + 1]; };
const reference = process.env.REFERENCE || path.join(os.homedir(), 'Code/JS/next-topic-plan/ui/ui/index.html');
const url = arg('url'), only = arg('only')?.split(',') ?? null, kind = arg('kind');

// Runs inside both pages. What a person or a screen reader notices, and nothing else
function tree(place) {
  const KEEP = new Set(['role', 'data-ui', 'data-screen', 'data-theme', 'data-light', 'data-small', 'tabindex', 'href', 'placeholder', 'title', 'viewBox', 'd', 'x', 'y', 'width', 'height', 'rx']);
  const walk = (el) => {
    const attributes = [...el.attributes].filter((a) => KEEP.has(a.name) || (a.name.startsWith('aria-') && a.name !== 'aria-labelledby')).map((a) => a.name + '=' + a.value).sort();
    const classes = String(el.getAttribute('class') || '').split(/\s+/).filter(Boolean).sort().join('.');
    const style = ['--fill', '--tick'].map((name) => el.style?.getPropertyValue(name)).filter(Boolean).map((v) => v.replace(/(\.\d{3})\d+/, '$1'));
    const value = el.matches('textarea, input:not([type=radio])') ? ['value=' + el.value] : el.matches('input[type=radio]') ? ['checked=' + el.checked] : [];
    const kids = [];
    for (const node of el.matches('textarea') ? [] : el.childNodes) {
      if (node.nodeType === 1) kids.push(walk(node));
      else if (node.nodeType === 3 && node.data !== '') { if (typeof kids[kids.length - 1] === 'string') kids[kids.length - 1] += node.data; else kids.push(node.data); }
    }
    return { name: el.tagName.toLowerCase() + (classes ? '.' + classes : ''), has: [...attributes, ...style, ...value], kids };
  };
  return [...document.querySelector(place).children].map(walk);
}
/** The first place where they differ, or null */
function differ(a, b, where) {
  if (typeof a === 'string' || typeof b === 'string' || a === undefined || b === undefined) {
    if (a === b) return null;
    const show = (x) => (x === undefined ? 'nothing' : typeof x === 'string' ? JSON.stringify(x) : '<' + x.name + '>');
    return where + '\n      reference: ' + show(a) + '\n      app:       ' + show(b);
  }
  const here = where + ' > ' + a.name;
  if (a.name !== b.name) return where + '\n      reference: <' + a.name + '>\n      app:       <' + b.name + '>';
  if (a.has.join('|') !== b.has.join('|')) return here + '\n      reference: ' + a.has.join('  ') + '\n      app:       ' + b.has.join('  ');
  for (let i = 0; i < Math.max(a.kids.length, b.kids.length); i++) { const found = differ(a.kids[i], b.kids[i], here); if (found) return found; }
  return null;
}
module.exports = { tree, differ };
if (require.main === module) (async () => {
  if (!url) { console.error('--url is missing'); process.exit(2); }
  if (!fs.existsSync(reference)) { console.log('SKIPPED: the reference is not here (' + reference + '). Nothing was compared.'); process.exit(process.env.CI ? 0 : 3); }
  const { chromium } = require('playwright');
  const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
  let count = 0; const bad = [];
  const looks = [['charcoal', 411, 915], ['rosewood', 411, 915], ['gold', 411, 915], ['charcoal', 1440, 900], ['rosewood', 1440, 900]];
  await Promise.all(looks.map(async ([theme, width, height]) => {
    const context = await browser.newContext({ viewport: { width, height } });
    const [there, here] = [await context.newPage(), await context.newPage()];
    here.on('pageerror', (error) => bad.push('script error: ' + String(error).slice(0, 300)));
    await there.goto('file://' + reference); await here.goto(url); await here.waitForFunction('window.APP !== undefined');
    const [a, b] = await Promise.all([there, here].map((page) => page.evaluate(() => [...window.APP.states.keys()])));
    const missing = a.filter((id) => !b.includes(id)), extra = b.filter((id) => !a.includes(id));
    if (missing.length || extra.length) bad.push('other states: missing ' + missing.join(', ') + '; extra ' + extra.join(', '));
    const kinds = await here.evaluate((look) => Object.fromEntries([...window.APP.states].map(([id, state]) => [id, state.make(look).is])), { theme, light: 'night', wide: width >= 900 });
    for (const id of a.filter((each) => b.includes(each) && (!only || only.some((begin) => each.startsWith(begin))) && (!kind || kinds[each] === kind))) {
      for (const page of [there, here]) await page.evaluate(([state, options]) => window.APP.look(state, options), [id, { theme, light: 'night', kb: false }]);
      const [x, y] = [await there.evaluate(tree, '#app'), await here.evaluate(tree, '#root')];
      const found = differ({ name: '', has: [], kids: x }, { name: '', has: [], kids: y }, '');
      count += 1;
      if (found) bad.push(id + ', ' + theme + ', ' + width + ' wide\n     ' + found);
    }
    await context.close();
  }));
  await browser.close();
  for (const each of bad.slice(0, 40)) console.log(each);
  console.log(count === 0 ? 'NOTHING COMPARED: is the name after --only right?' : count + ' screens compared, ' + (bad.length ? bad.length + ' differ' : 'all the same'));
  process.exit(count === 0 || bad.length ? 1 : 0);
})();

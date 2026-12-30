// The gate. Run: node tools/gate.mjs 07          checks step 07 and everything before it
//               node tools/gate.mjs 07 --red    before the code: the new tests must fail
//               node tools/gate.mjs 07 --quick  while writing: types, rules and only this step's tests, with what each failure says. Decides nothing
// checks/parked.json names what waits for the owner. Only the program that runs the build without a person writes it.
// Nothing in this file may be changed during the build. Its checksum is in checks/protected.sha256.
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';

const step = process.argv[2] ?? '';
const red = process.argv.includes('--red');
const quick = process.argv.includes('--quick');
if (!/^\d\d[a-d]?$/.test(step)) stop('Give the step as its page names it: node tools/gate.mjs 07');
if (process.version !== 'v' + readFileSync('.nvmrc', 'utf8').trim()) stop('Node ' + process.version + ' runs here, the plan needs v' + readFileSync('.nvmrc', 'utf8').trim() + '. See step 01');
const ZONES = ['UTC', 'Asia/Kolkata', 'America/Los_Angeles'];
const log = [];
let failed = 0;

function stop(text) {
  console.error('STOP: ' + text);
  process.exit(2);
}
function check(label, problems) {
  const list = Array.isArray(problems) ? problems : problems ? [String(problems)] : [];
  const line = (list.length === 0 ? 'ok    ' : 'FAIL  ') + label;
  console.log(line);
  log.push(line);
  for (const each of list.slice(0, 20)) {
    console.log('      ' + each);
    log.push('      ' + each);
  }
  if (list.length > 0) failed += 1;
}
function run(command, args, env = {}, timeout = 900_000) {
  return new Promise((done) => {
    execFile(command, args, { env: { ...process.env, ...env }, maxBuffer: 1 << 26, timeout }, (error, out, err) => {
      done({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, text: out + err });
    });
  });
}
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).split('\n').filter(Boolean);
function files(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path.split(sep).join('/')];
  });
}
const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const every = readdirSync('checks').filter((n) => /^\d\d[a-d]?\.json$/.test(n)).map((n) => n.slice(0, -5)).sort();
if (!every.includes(step)) stop('checks/' + step + '.json is missing');
// A step counts as finished when its gate has passed. This one is on trial, so it counts too
const passed = (n) => existsSync('handover/' + n + '-gate.txt') && /^PASSED/m.test(readFileSync('handover/' + n + '-gate.txt', 'utf8'));
const finished = every.filter((n) => n === step || passed(n));
const all = finished.map((n) => read('checks/' + n + '.json'));
const now = read('checks/' + step + '.json');

// 0. What is parked, and what waits for it
const needs = read('checks/needs.json');
const lines = read('checks/red-lines.json');
const parked = existsSync('checks/parked.json') ? read('checks/parked.json').items : [];
const parkedSteps = parked.filter((item) => item.kind === 'step').map((item) => item.step);
const parkedTests = new Set(parked.filter((item) => item.kind === 'test').flatMap((item) => item.tests));
const newest = finished[finished.length - 1];
check('every step before step ' + step + ' is finished, parked, or waits for a parked one', every.filter((n) => n < step && !finished.includes(n) && !parkedSteps.includes(n) && !needs[n].some((m) => parkedSteps.includes(m))).map((n) => 'step ' + n + ' was left out'));
check('what step ' + step + ' stands on is finished', needs[step].filter((n) => !finished.includes(n)).map((n) => 'step ' + n + ' is missing'));
check('nothing is parked that may not be', [
  ...parked.filter((item) => item.kind === 'test').flatMap((item) => item.tests.filter((t) => lines.steps.includes(item.step) || lines.tests.includes(t) || !(read('checks/' + item.step + '.json').tests ?? []).includes(t)).map((t) => 'step ' + item.step + ': ' + t)),
  ...(parkedTests.size > 5 ? [parkedTests.size + ' tests are parked, five are the most'] : []),
]);

// 1. Files that came with the plan are unchanged
const changed = readFileSync('checks/protected.sha256', 'utf8').split('\n').filter(Boolean).flatMap((line) => {
  const [sum, path] = line.split(/\s+/);
  if (!existsSync(path)) return [path + ' is missing'];
  return createHash('sha256').update(readFileSync(path)).digest('hex') === sum ? [] : [path + ' was changed'];
});
check('files of the plan are unchanged', changed);

// 2. Only the files of this step were touched
// Counted from the last step that was finished or parked, whichever that was
const tagged = await run('git', ['describe', '--tags', '--abbrev=0', '--match', 'step-*', '--match', 'parked-*']);
const before = tagged.code === 0 ? tagged.text.trim() : '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const touched = [...new Set([...git('diff', '--name-only', before), ...git('ls-files', '--others', '--exclude-standard')])];
const fits = (path, list) => list.some((f) => f === '*' || (f.endsWith('/') ? path.startsWith(f) : path === f));
// A repair names its files in a note of its own, handover/fix-01.md: "Files: src/core/time.ts, tests/found/04-zone.test.ts".
// A change of the plan by the owner does the same in handover/plan-01.md, and may name any file
const REPAIRS = ['src/', 'tests/found/', 'tools/phone.ts', 'tools/laptop/', 'version.properties', 'signing-cert.sha256'];
const noted = touched.filter((p) => /^handover\/(fix|plan)-\d\d[a-d]?\.md$/.test(p) && existsSync(p)).flatMap((note) => {
  const named = (/^Files: (.+)$/m.exec(readFileSync(note, 'utf8'))?.[1] ?? '').split(',').map((f) => f.trim()).filter(Boolean);
  if (named.length === 0) check(note + ' names its files', ['a line "Files: a, b" is missing']);
  return note.includes('/plan-') ? named : named.filter((f) => fits(f, REPAIRS));
});
check('only files of step ' + step + ' were touched', touched.filter((p) => !p.startsWith('handover/') && p !== 'checks/parked.json' && !fits(p, now.files) && !fits(p, noted)));

// 3. No shortcuts in the code
const BANNED = [
  [/\b(TODO|FIXME|XXX|HACK)\b/, 'open end'], [/not (yet )?implemented|placeholder (code|for|until)|simplified version/i, 'part left out'], [/\bfor now\b/, 'part left out'],
  [/@ts-(ignore|expect-error|nocheck)|eslint-disable/, 'check switched off'], [/\bas (any|never|unknown as)\b/, 'type forced'],
  [/catch\s*(\([^)]*\))?\s*\{\s*(\/\/[^\n]*\s*)?\}/, 'error swallowed'],
];
const TEST_BANNED = [[/\.(skip|only|todo|fails|skipIf|runIf)\b/, 'test switched off'], [/vi\.mock\(|toMatch(Inline)?Snapshot/, 'not allowed in tests']];
const scan = (list, rules) => list.flatMap((path) => {
  const text = readFileSync(path, 'utf8');
  return rules.flatMap(([pattern, why]) => {
    const hit = pattern.exec(text);
    return hit ? [path + ':' + text.slice(0, hit.index).split('\n').length + ' ' + why + ': ' + hit[0].slice(0, 60)] : [];
  });
});
check('no shortcuts in the code', scan([...files('src').filter((p) => /\.tsx?$/.test(p)), 'tools/phone.ts', ...files('tools/laptop')], BANNED));
// core decides and touches nothing outside, io reaches outside, app joins them, ui shows. Nobody reaches upwards
const LAYERS = { 'src/core/': /from '(?!\.\/|zod'|\.\.\/\.\.\/data\/[a-z-]+\.txt\?raw')/, 'src/io/': /from '(\.\.\/(app|ui)|react)/, 'src/app/': /from '(\.\.\/ui|react)/, 'src/': /from '[^']*(states|tests)\// };
check('nobody reaches into a layer above', Object.entries(LAYERS).flatMap(([folder, pattern]) => scan(files(folder.slice(0, -1)).filter((p) => /\.tsx?$/.test(p)), [[pattern, 'not allowed here']])));
// Colours, sizes and type come from tokens/ and the two style sheets, every word from copy/ through t()
const FREE = /\/(generated|look|known|blocks|start|inner|state|format)\.tsx?$/;
check('no look and no words of its own in the screens', scan(files('src/ui').filter((p) => /\.tsx?$/.test(p) && !FREE.test(p)), [
  [/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsl/, 'a colour'], [/fontFamily|fontSize|font-family/, 'type'], [/style=\{(?!\{ ('--|touchAction))/, 'a style'],
  [/'[A-Z][a-z]+( [a-z]+)+[^'\n]*'(?!: write)|>\s*[A-Z][a-z]+( [a-z]+)+[^<{\n]*</, 'words that belong into copy/'],
].map(([pattern, why]) => [pattern, why])));
// The prepared files hold "STEP 08: write this" until step 08 has filled them
check('nothing prepared is left unwritten', [...files('src'), ...files('tools')].filter((p) => /\.tsx?$/.test(p)).flatMap((path) => {
  const open = [...readFileSync(path, 'utf8').matchAll(/STEP (\d\d[a-d]?): write this/g)].map((m) => m[1]);
  const late = open.filter((n) => finished.includes(n) && !(red && n === step));
  return late.length === 0 ? [] : [path + ': ' + late.length + ' functions still to write'];
}));
check('no test is switched off', scan(files('tests').filter((p) => p.endsWith('.test.ts')), [...TEST_BANNED, ...BANNED.slice(2, 3)]));

// 4. From step 40 on, nothing is there that nobody uses. A function without a caller is usually a wire that was never connected
const source = new Map([...files('src'), ...files('tools')].filter((p) => /\.tsx?$/.test(p)).map((p) => [p, readFileSync(p, 'utf8')]));
const idle = red || newest < '40' || every.some((n) => n < '40' && !finished.includes(n)) ? [] : [...source].flatMap(([path, text]) =>
  [...text.matchAll(/^export (?:async )?(?:function|const|class) (\w+)/gm)].map((m) => m[1])
    .filter((name) => [...source].reduce((sum, [other, t]) => sum + (t.replace(/\/\/.*|\/\*[^]*?\*\//g, '').match(new RegExp('\\b' + name + '\\b', 'g'))?.length ?? 0) - (other === path ? 1 : 0), 0) === 0)
    .map((name) => name + ' in ' + path + ' is used nowhere'));
check('everything written is used', idle.filter((line) => !(now.idle ?? []).some((name) => line.startsWith(name + ' '))));

// 5. Tests
const work = join(tmpdir(), 'gate-' + process.pid);
mkdirSync(work, { recursive: true });
async function tests(label, env, only = []) {
  const out = join(work, label.replaceAll('/', '-') + '.json');
  const result = await run('npx', ['vitest', 'run', '--reporter=json', '--outputFile=' + out, ...only], env);
  const seen = new Map();
  const why = new Map(); // test file to everything it said when it failed
  const each = new Map(); // the same for each test
  if (!existsSync(out)) return { text: result.text, seen, why, each };
  for (const file of JSON.parse(readFileSync(out, 'utf8')).testResults) {
    const said = [file.message ?? ''];
    for (const one of file.assertionResults) {
      seen.set(one.fullName, one.status);
      said.push(...(one.failureMessages ?? []));
      if (one.status !== 'passed') each.set(one.fullName, (one.failureMessages ?? []).join('\n'));
    }
    why.set(file.name.split(sep).pop(), said.join('\n'));
  }
  return { text: result.text, seen, why, each, code: result.code };
}
// What a failed test says, short enough to be read: for those who can't run a test by themselves
const colours = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');
const tell = (each, most) => [...each].slice(0, most).flatMap(([name, said]) => ['FAILED: ' + name, ...said.replace(colours, '').split('\n').filter((l) => !/node_modules|node:internal/.test(l)).slice(0, 25).map((l) => '    ' + l.slice(0, 400))]);
// tests/found holds tests for faults that a review found. They have no fixed list, but all of them must pass
const testFiles = quick ? [...(now.testFiles ?? []), ...files('tests/found').filter((p) => p.endsWith('.test.ts'))] : [...all.flatMap((s) => s.testFiles ?? []), ...files('tests/found').filter((p) => p.endsWith('.test.ts'))];
const named = (list) => list.flatMap((s) => s.tests ?? []).filter((n) => !parkedTests.has(n));
if (red) {
  // Every new test file must fail because the functions of this step are empty. A few of its tests may pass already
  const { why, text } = await tests('red', { TZ: 'Asia/Kolkata' }, now.testFiles);
  // A few test files check what came with the plan. They pass from the start
  check('the new tests fail before the code exists', now.testFiles.filter((path) => !(now.given ?? []).includes(path)).flatMap((path) => {
    const said = why.get(path.split('/').pop());
    if (said === undefined) return [path + ' did not run. ' + text.slice(-300)];
    return said.includes('STEP ' + step + ': write this') ? [] : [path + ' does not fail for want of step ' + step];
  }));
} else if (quick) {
  const [types, lint] = await Promise.all([run('npx', ['tsc', '-p', '.']), run('npx', ['eslint', '.', '--max-warnings=0'])]);
  check('types', types.code ? types.text.split('\n').filter(Boolean) : []);
  check('rules for the code', lint.code ? lint.text.split('\n').filter(Boolean) : []);
  if (testFiles.length > 0) {
    const { seen, each, text } = await tests('quick', { TZ: 'Asia/Kolkata' }, testFiles);
    const bad = [...named([now]).filter((n) => seen.get(n) !== 'passed'), ...[...seen].filter(([n, s]) => s !== 'passed' && !parkedTests.has(n)).map(([n]) => n)];
    check('the tests of step ' + step + ' (' + seen.size + ')', seen.size === 0 ? ['they did not start', ...text.replace(colours, '').split('\n').filter(Boolean).slice(-15)] : [...new Set(bad)]);
    console.log(tell(each, 8).join('\n'));
  }
} else {
  // In three rounds, so that a small laptop doesn't run out of memory
  const [types, lint, build] = await Promise.all([
    run('npx', ['tsc', '-p', '.']),
    run('npx', ['eslint', '.', '--max-warnings=0']),
    run('npx', ['vite', 'build', '--logLevel=error']),
  ]);
  // Tests of later steps still fail, so only those up to this step run
  const zones = testFiles.length === 0 ? [] : await Promise.all(ZONES.map((zone) => tests(zone, { TZ: zone }, testFiles)));
  check('types', types.code ? types.text.split('\n').filter(Boolean) : []);
  check('rules for the code', lint.code ? lint.text.split('\n').filter(Boolean) : []);
  check('build', build.code ? build.text.split('\n').filter(Boolean) : []);
  if (!build.code) {
    const made = files('dist');
    const inside = made.filter((p) => /\.(js|css|html)$/.test(p)).filter((p) => readFileSync(p, 'utf8').includes('made-up-lessons'));
    check('no made-up lessons and no page with states in the build', [...inside, ...made.filter((p) => /states/.test(p) || p.endsWith('.map'))]);
    const size = made.filter((p) => p.endsWith('.js')).reduce((sum, p) => sum + statSync(p).size, 0);
    check('the code stays under 900 KB', size > 900_000 ? Math.round(size / 1000) + ' KB. Something large came in: look at the imports' : []);
  }
  if (newest >= '41') {
    const whole = await run('node', ['tools/ui/whole.mjs'], {}, 900_000);
    check('the whole app in Chrome', whole.code === 0 ? [] : whole.text.split('\n').filter((line) => /FAIL|Error|error/.test(line)).slice(-19));
  }
  if (finished.includes('32')) {
    const texts = await run('node', ['tools/ui/texts.mjs', '--check']);
    check('texts, icons and themes are the ones in copy/ and tokens/', texts.code ? texts.text.split('\n').filter(Boolean) : []);
  }
  // The screens in a real browser: the same as the reference, nothing cut off, everything readable and large enough
  const passed35 = finished.includes('35');
  const DRAWING = /^(src\/ui\/(parts|screen|look|generated|t)\.|src\/ui\/[a-z]+\.css|states|tokens\/|copy\/|fonts\/|tools\/ui\/)/;
  if ((process.env.CI !== undefined || ['35', '41', '42', '44'].includes(step) || touched.some((p) => DRAWING.test(p))) && passed35) {
    const screens = await run('node', ['tools/ui/screens.mjs'], {}, 1_800_000);
    const missing = screens.code === 3 && process.env.CI === undefined;
    check('all screens in a browser', screens.code === 0 || (screens.code === 3 && !missing) ? [] : [...(missing ? ['the reference was not found, see step 35'] : []), ...screens.text.split('\n').filter(Boolean).slice(-19)]);
  }
  zones.forEach(({ seen, text, code, each }, i) => {
    const bad = named(all).filter((n) => seen.get(n) !== 'passed').map((n) => (seen.has(n) ? 'fails: ' : 'did not run: ') + n);
    const others = [...seen].filter(([n, s]) => s !== 'passed' && !parkedTests.has(n) && !bad.some((b) => b.endsWith(n))).map(([n]) => 'fails: ' + n);
    check('tests as if in ' + ZONES[i] + ' (' + seen.size + ')', seen.size === 0 ? ['no result: the time ran out, or the tests did not start. AGENTS.md, "When something fails", says what to do', ...text.split('\n').filter(Boolean).slice(-15)] : [...bad, ...others, ...(code && !bad.length && !others.length && ![...parkedTests].some((n) => seen.has(n) && seen.get(n) !== 'passed') ? [text.slice(-300)] : [])]);
    if (i === 0 && process.env.CI === undefined) console.log(tell(new Map([...each].filter(([n]) => !parkedTests.has(n))), 4).join('\n'));
  });

  // 6. Faults built in on purpose must be noticed
  const faults = all.flatMap((s) => s.faults ?? []);
  const unnoticed = [];
  for (let i = 0; i < faults.length; i += 3) {
    await Promise.all(faults.slice(i, i + 3).map(async ({ id, noticedBy, files: only }) => {
      const { seen, text } = await tests('fault-' + id, { TZ: 'Asia/Kolkata', FAULT: id }, only);
      if (seen.size === 0) unnoticed.push(id + ': tests did not run. ' + text.slice(-200));
      else for (const name of noticedBy) if (!parkedTests.has(name) && seen.get(name) !== 'failed') unnoticed.push(id + ' was not noticed by: ' + name);
      // A fault that breaks everything shows nothing: then the fault itself is broken
      if (seen.size > 3 && [...seen.values()].every((s) => s === 'failed')) unnoticed.push(id + ' turned every test red, so it proves nothing');
    }));
  }
  check('built-in faults are noticed (' + faults.length + ')', unnoticed);
}

if (quick) {
  console.log(failed === 0 ? 'QUICK LOOK: nothing found. The whole gate decides' : 'QUICK LOOK: ' + failed + ' things to repair');
  process.exit(failed === 0 ? 0 : 1);
}
mkdirSync('handover', { recursive: true });
const waiting = every.filter((n) => n < newest && !finished.includes(n)).length;
const verdict = failed > 0 ? 'FAILED: ' + failed : parked.length + waiting === 0 ? 'PASSED' : 'PASSED, WITH ' + parked.length + ' PARKED AND ' + waiting + ' STEPS WAITING. NO RELEASE UNTIL THAT IS EMPTY';
// GitHub's machines read here which step is the newest
if (!red && failed === 0) writeFileSync('handover/now.txt', step + '\n');
writeFileSync('handover/' + step + (red ? '-red' : '') + '-gate.txt', [...log, verdict, ''].join('\n'));
console.log(verdict);
process.exit(failed === 0 ? 0 : 1);

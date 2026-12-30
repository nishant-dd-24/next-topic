// Starts the page with all states and runs both checks on it: same.cjs (is it what the reference shows?) and check.cjs (does it fit, can it be read and tapped?).
//   node tools/ui/screens.mjs                 everything
//   node tools/ui/screens.mjs --only lesson   states whose names begin so, several with a comma
//   node tools/ui/screens.mjs --kind page     only list pages (page), Now (now) or lessons (lesson), and only the comparison
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 5199, strictPort: true, host: '127.0.0.1' }, logLevel: 'error', clearScreen: false });
await server.listen();
const url = 'http://127.0.0.1:5199/states.html';
const given = (name) => { const at = process.argv.indexOf(name); return at < 0 ? [] : [name, process.argv[at + 1]]; };
const run = (file, more) => new Promise((done) => { spawn(process.execPath, [file, '--url', url, ...more], { stdio: 'inherit' }).on('close', (code) => { done(code ?? 1); }); });
const kind = given('--kind');
const same = await run('tools/ui/same.cjs', [...given('--only'), ...kind]);
let fits = 0;
if (kind.length === 0) {
  const parts = (given('--only')[1] ?? '').split(',');
  for (const part of parts) fits += await run('tools/ui/check.cjs', part === '' ? [] : ['--only', part]);
}
await server.close();
console.log('same: ' + (same === 0 ? 'ok' : same === 3 ? 'NOT COMPARED' : 'FAILED') + ', check: ' + (kind.length > 0 ? 'not asked for' : fits === 0 ? 'ok' : 'FAILED'));
// 3: everything fits, but there was no reference to compare with
process.exit(fits !== 0 || (same !== 0 && same !== 3) ? 1 : same);

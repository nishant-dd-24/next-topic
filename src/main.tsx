// The trial page of steps 01 to 03. It answers five questions on the real phone before anything is built on it: does typing
// work, is it still there after a restart, can keys be saved, do the services answer from here, and do bars, keyboard,
// text size and opening screen behave? Step 40 replaces this file and deletes trial.css.
import { openDB } from 'idb';
import services from '../services.txt?raw';
import { devicePhone, phoneError } from './io/phone.ts';
import { setTextScale, watchKeyboard } from './ui/look.ts';
import './trial.css';

const phone = devicePhone();
const root = document.getElementById('root');
if (root === null) throw new Error('root');

function add<K extends keyof HTMLElementTagNameMap>(name: K, text = ''): HTMLElementTagNameMap[K] {
  const made = document.createElement(name);
  made.textContent = text;
  root?.append(made);
  return made;
}
async function start(): Promise<void> {
  const database = await openDB('trial', 1, { upgrade: (db) => { db.createObjectStore('text'); } });
  add('h1', 'Next Topic, trial');
  const facts = add('p', 'Build ' + __BUILD_ID__.slice(0, 7));
  // The whole commit must stand in the page: the check before signing looks for it
  document.documentElement.dataset['build'] = __BUILD_ID__;
  const result = add('pre');
  result.setAttribute('role', 'status');
  const say = (line: string) => { result.textContent += line + '\n'; };

  const ask = add('button', 'Ask the services');
  ask.addEventListener('click', () => {
    result.textContent = '';
    for (const line of services.split('\n').filter((l) => l.includes('|') && !l.startsWith('#'))) {
      const [name = '', address = ''] = line.split('|').map((part) => part.trim());
      // Without a key most of them refuse. That is fine: an answer of any kind means that the way there is open
      fetch(address + (name === 'github' ? '/zen' : '/models'), { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }).then(
        (answer) => { say(name + ': answers (' + String(answer.status) + ')'); },
        () => { say(name + ': NO ANSWER'); },
      );
    }
  });
  const save = add('button', 'Save a false key');
  save.addEventListener('click', () => {
    if (phone === null) { say('Keys: only on the phone'); return; }
    phone.keyPut({ name: 'google', value: 'FALSE-KEY-1234' }).then(() => phone.keyGet({ name: 'google' })).then(
      (key) => { say('Key: ' + (key.state === 'ok' && key.value === 'FALSE-KEY-1234' ? 'saved and read back' : key.state)); },
      (error: unknown) => { say('Key: ' + phoneError(error).code); },
    );
  });
  let look = 0;
  const change = add('button', 'Change the look');
  change.addEventListener('click', () => {
    look += 1;
    const next = look % 2 === 1 ? { theme: 'rosewood', light: 'day' } : { theme: 'charcoal', light: 'night' };
    phone?.setLook(next).then(() => { say('Look: ' + next.theme + ', ' + next.light + '. It counts for the next start'); }, (error: unknown) => { say('Look: ' + phoneError(error).code); });
  });
  const measures = add('p');
  const box = add('textarea');
  box.setAttribute('aria-label', 'Type something');
  box.placeholder = 'Type here, close the app from the recent apps, open it again';
  box.value = String((await database.get('text', 'typed')) ?? '');
  box.addEventListener('input', () => { database.put('text', box.value, 'typed').catch(() => { say('NOT SAVED'); }); });

  // The numbers behind bars, keyboard and text size. The page's lowest line stands right above whatever covers it
  const page = document.documentElement.style;
  const measure = (): void => {
    const seen = getComputedStyle(document.body);
    measures.textContent = 'top bar ' + seen.paddingTop + ', lower bar ' + seen.paddingBottom + ', keyboard ' + (page.getPropertyValue('--keyboard') || '0px') + ', text ' + (page.getPropertyValue('--text-scale') || '1');
  };
  const scale = (): void => { phone?.info().then(({ fontScale }) => { setTextScale(fontScale); measure(); }, (error: unknown) => { say('Text size: ' + phoneError(error).code); }); };
  watchKeyboard();
  measure();
  scale();
  window.visualViewport?.addEventListener('resize', () => { setTimeout(measure, 100); });
  document.addEventListener('visibilitychange', scale);
  window.addEventListener('resize', scale);

  if (phone !== null) {
    const info = await phone.info();
    document.documentElement.dataset['webview'] = info.webView.split('.')[0] ?? '';
    facts.textContent += ', web view ' + info.webView;
    const key = await phone.keyGet({ name: 'google' });
    say('Key at the start: ' + key.state);
    const launch = await phone.takeLaunch();
    if (launch.kind === 'share') say('Shared: ' + launch.text.slice(0, 200));
  }
  document.documentElement.dataset['app'] = 'ready';
}
start().catch((error: unknown) => {
  document.documentElement.dataset['app'] = 'failed';
  add('p', 'The trial page failed: ' + (error instanceof Error ? error.name : 'unknown'));
});

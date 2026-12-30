// The page with all states: states.html?s=lesson.miss&theme=gold&light=day&text=2&kb=1. Part of the plan: never change this file.
// tools/ui/check.cjs and tools/ui/same.cjs use window.APP. The word made-up-lessons in this file must never turn up in dist/.
import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '../tokens/tokens.css';
import '../src/ui/app.css';
import '../src/ui/own.css';
import type { Act, Look, Theme, View } from '../src/ui/blocks.ts';
import { paint, typing } from '../src/ui/look.ts';
import { Screen } from '../src/ui/screen.tsx';
import { get, states } from './index.ts';

interface Options { theme?: Theme; light?: 'night' | 'day' | 'auto'; text?: number; kb?: boolean }
interface Shown { id: string; look: Look; count: number }
declare global { interface Window { APP: { states: typeof states; look: (id: string, options?: Options) => void } } }

const root = document.documentElement;
const query = new URLSearchParams(location.search);
const wide = (): boolean => matchMedia('(min-width: 900px)').matches;
const first: Look = { theme: (query.get('theme') ?? 'charcoal') as Theme, light: query.get('light') === 'day' ? 'day' : 'night', wide: wide() };
let shown: Shown = { id: query.get('s') ?? 'now.open', look: first, count: 0 };
let before: string[] = [];
const listeners = new Set<() => void>();
const viewOf = ({ id, look, count }: Shown): View => {
  const { kb: _kb, ...sample } = get(id, look);
  return { ...sample, id, key: 'made-up-lessons ' + id + ' ' + String(count) } as View;
};
function look(id: string, options: Options = {}): void {
  const next: Look = { theme: options.theme ?? 'charcoal', light: options.light ?? 'night', wide: wide() };
  shown = { id, look: next, count: shown.count + 1 };
  paint(next);
  root.style.setProperty('--text-scale', String(options.text ?? 1));
  root.style.setProperty('--inset-top', next.wide ? '0px' : '28px');
  root.style.setProperty('--inset-bottom', next.wide ? '0px' : '48px');
  flushSync(() => { for (const each of listeners) each(); });
  const open = options.kb ?? (get(id, next).kb === true && !next.wide);
  root.style.setProperty('--keyboard', open ? '348px' : '0px');
  typing(open);
  document.title = id + ': ' + (states.get(id)?.about ?? '');
}
const act = (what: Act): void => {
  const again: Options = { theme: shown.look.theme, light: shown.look.light };
  if (what.do === 'see' && states.has(what.state)) { before.push(shown.id); look(what.state, again); }
  else if (what.do === 'back' || what.do === 'close') { look(before.pop() ?? 'now.open', again); }
  else if (what.do === 'theme') look(shown.id, { ...again, theme: what.theme });
  else if (what.do === 'light') look(shown.id, { ...again, light: what.light });
};
function Page() {
  const now = useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => shown);
  return <Screen view={viewOf(now)} look={now.look} act={act} />;
}
const place = document.getElementById('root');
if (place === null) throw new Error('states.html has no root');
flushSync(() => { createRoot(place).render(<Page />); });
window.APP = { states, look };
before = [];
look(shown.id, { theme: first.theme, light: first.light, text: Number(query.get('text') ?? 1), ...(query.has('kb') ? { kb: query.get('kb') === '1' } : {}) });

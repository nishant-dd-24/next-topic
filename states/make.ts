// Puts the samples together. Same names as ui/js/app.js in the reference.
import * as B from '../src/ui/blocks.ts';
import { act, btn, group, meter, notice, row, seg, section, sheet, to, toggle, topBack } from './u.ts';
import { t } from '../src/ui/t.ts';

type Bare<T> = T extends B.View ? Omit<T, 'id' | 'key'> : never;
export type Sample = Bare<B.View> & { kb?: boolean };
export const states = new Map<string, { about: string; make: (look: B.Look) => Sample }>();
export const S = (id: string, about: string, make: (look: B.Look) => Sample): void => {
  if (states.has(id)) throw new Error('twice: ' + id);
  states.set(id, { about, make });
};
export const get = (id: string, look: B.Look): Sample => {
  const found = states.get(id);
  if (found === undefined) throw new Error('No state ' + id);
  return found.make(look);
};
export const now = (o: { name: string; state?: string | undefined; q?: string; why?: string; code?: string; box: B.Foot; notice?: B.Block; others: { name: string; why: string }[] | null; quick?: boolean; kb?: boolean }): Sample => ({
  is: 'now', name: o.name, parts: o.state ?? '', ...(o.q === undefined ? {} : { question: o.q }), quick: o.quick ?? false, box: o.box, menu: to('now.menu'), ...(o.kb === undefined ? {} : { kb: o.kb }),
  others: o.others === null ? null : o.others.map(({ name, why }) => ({ topic: name, name, why })),
  ...(o.why === undefined ? {} : { why: o.why }), ...(o.code === undefined ? {} : { code: o.code }), ...(o.notice?.is === 'notice' ? { notice: o.notice } : {}),
});
export const lesson = (o: { part: string; state?: string; main?: string | null; open?: boolean; q?: string; kind?: string; code?: string; turns?: (B.Turn | B.Said)[]; say?: string; box: B.Foot; notice?: B.Block; head?: B.Block; menu?: string; kb?: boolean }): Sample => ({
  is: 'lesson', title: o.part, main_open: o.open ?? false, turns: o.turns ?? [], foot: o.box, menu: to(o.menu ?? 'lesson.menu'),
  ...(o.state === undefined ? {} : { parts: o.state }), ...(o.main === undefined || o.main === null ? {} : { main: o.main }), ...(o.q === undefined ? {} : { question: o.q }),
  ...(o.kind === undefined ? {} : { kind: o.kind }), ...(o.code === undefined ? {} : { code: o.code }), ...(o.say === undefined ? {} : { say: o.say }), ...(o.head === undefined ? {} : { head: o.head }),
  ...(o.notice?.is === 'notice' ? { notice: o.notice } : {}), ...(o.kb === undefined ? {} : { kb: o.kb }),
});
interface Scroll { is: 'scroll'; kids: B.Block[] }
interface AtFoot { is: 'foot'; kid: B.Foot }
type Kid = B.Block | Kid[] | null | undefined | false;
const flat = (kids: Kid[]): B.Block[] => (kids.flat(9) as Kid[]).filter((k): k is B.Block => k !== null && k !== undefined && k !== false);
export const scroll = (...kids: Kid[]): Scroll => ({ is: 'scroll', kids: flat(kids) });
export const foot = (kid: B.Foot): AtFoot => ({ is: 'foot', kid });
const isTop = (x: B.Top | Scroll | AtFoot | B.Block): x is B.Top => x.is === 'open' || x.is === 'back';
export const page = (tab: B.Tab | null, ...items: (B.Top | Scroll | AtFoot | B.Block)[]): Sample => {
  const top = items.find(isTop);
  const scrolls = items.find((x): x is Scroll => x.is === 'scroll');
  const low = items.find((x): x is AtFoot => x.is === 'foot');
  const loose = items.filter((x): x is B.Block => !isTop(x) && x.is !== 'scroll' && x.is !== 'foot');
  return { is: 'page', body: scrolls?.kids ?? loose, ...(tab === null ? {} : { tab }), ...(top === undefined ? {} : { top }), ...(scrolls === undefined ? { still: true as const } : {}), ...(low === undefined ? {} : { foot: low.kid }) };
};
export const bare = (...items: (B.Top | Scroll | AtFoot | B.Block)[]): Sample => page(null, ...items);
export const sub = (tab: B.Tab, title: string, back: string, ...kids: Kid[]): Sample => page(tab, topBack({ title, back }), scroll(...kids));
/** The sheet Model and level, as it is and with everything paused */
export const pickSheet = (paused = false): B.Sheet => {
  const pick = (a: string, b: string, on = false): B.Row => B.pick('m', a, b, to('lesson.model'), on);
  return {
    ...sheet(t('pick.title'),
      section('Ember'), group(paused ? row('High', t('pick.paused', { date: '1 January' })) : [pick('Medium', t('pick.unmeasured')), pick('High', t('pick.cost', { cost: '₹0.08', s: 6 }), true), pick('Extra high', t('pick.cost', { cost: '₹0.09', s: 8 })), pick('Max', t('pick.cost', { cost: '₹0.10', s: 14 }))]),
      section('Hydrogen'), group(paused ? row('High', t('pick.again', { time: '13:30' })) : [pick('High', t('pick.free', { s: 12 })), pick('Extra high', t('pick.free', { s: 38 }))])),
    bottom: paused
      ? [B.choices(btn(t('menu.other'), 'chat.opened'), act(t('pick.manage'), 'models.main'))]
      : [section(t('pick.hold')), seg('hold', t('pick.hold'), [['n', t('pick.next')], ['l', t('pick.lesson')], ['a', t('pick.always')]], 'l'), B.choices(btn(t('pick.use', { model: 'Ember', level: 'High' }), 'back'), act(t('pick.manage'), 'models.main'))],
  };
};
export { meter, notice, toggle };

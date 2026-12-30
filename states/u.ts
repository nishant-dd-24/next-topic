// The functions of the reference's ui/js/parts.js, but they give data instead of nodes. Only for the samples in states/.
import * as B from '../src/ui/blocks.ts';

const to = (state: string): B.Act => ({ do: 'see', state });
type RowMore = { go?: string; end?: { parts: string } | B.Action; chev?: boolean; kind?: 'plain' | 'slim plain' };
type Kid = B.Row | Kid[] | null | undefined | false;
const deep = (kids: Kid[]): B.Row[] => (kids.flat(9) as Kid[]).filter((k): k is B.Row => k !== null && k !== undefined && k !== false);
export const act = (label: string, go = 'now.open', small?: string | false, more: { title?: string } = {}): B.Action => B.act(label, to(go), small === false ? undefined : small, more);
export const btn = (label: string, go: string): B.Button => B.btn(label, to(go));
export const row = (a: string, b?: B.Under | null, o: RowMore = {}): B.Row => B.row(a, b, { ...(o.go === undefined ? {} : { go: to(o.go) }), ...(o.end === undefined ? {} : { end: o.end }), ...(o.chev === false ? { chev: false as const } : {}), ...(o.kind === undefined ? {} : { kind: o.kind }) });
export const pick = (name: string, a: string, b?: string, o: { on?: boolean } = {}): B.Row => B.pick(name, a, b, to('now.open'), o.on ?? false);
export const toggle = (a: string, b: string | null, on: boolean, id: string): B.Row => B.toggle(id, a, b ?? undefined, on, to('now.open'));
export const seg = (name: string, label: string, items: string[][], on: string): B.Block => B.seg(name, label, items.map(([v = '', words = '', go = 'now.open']) => [v, words, to(go)]), on);
export const group = (...kids: Kid[]): B.Block => B.group(deep(kids));
export const parts = (state: string): { parts: string } => ({ parts: state });
export const field = (name: B.FieldName, label: string, v?: string, o: { bad?: string; area?: boolean; type?: string; ph?: string } = {}): B.Row =>
  B.field(name, label, v ?? '', { ...(o.area === true ? { type: 'area' as const } : o.type === 'date' ? { type: 'date' as const } : o.type === 'password' ? { type: 'password' as const } : {}), ...(o.ph === undefined ? {} : { ph: o.ph }), ...(o.bad === undefined ? {} : { bad: o.bad }) });
export const box = (o: { value?: string; place?: string; label?: string; left?: B.Action | null; right?: B.Button | null; note?: string; calm?: boolean; field?: B.FieldName } = {}, place = 'Answer roughly, or ask back'): B.Box => {
  const value = o.value ?? '';
  const right = o.right ?? null;
  return { is: 'box', key: 'sample', field: o.field ?? 'answer', value, place: o.place ?? place, ...(o.label === undefined ? {} : { label: o.label }), ...(o.left === undefined || o.left === null ? {} : { left: o.left }),
    ...(right === null ? {} : { right: value.length > 2_000 ? { ...right, off: true as const } : right }), ...(o.note === undefined ? {} : { note: o.note }), ...(o.calm === true ? { calm: true as const } : {}) };
};
export const topOpen = (name: string, state: string | null, menu = 'now.menu'): B.Top => B.topOpen(name, state, to(menu));
export const topBack = (o: { title: string; state?: string; back?: string; menu?: string }): B.Top => B.topBack(o.title, { ...(o.state === undefined ? {} : { parts: o.state }), ...(o.menu === undefined ? {} : { menu: to(o.menu) }) });
export const toast = (words: string, label?: string, go = 'now.open'): B.Toast => ({ words, ...(label === undefined ? {} : { act: act(label, go) }) });
export const meter = (head: string, used: number, limit: number, tick: number | undefined, words: string): B.Row => ({ is: 'meter', head, used, limit, words, ...(tick === undefined ? {} : { tick }) });
export const drawing = (pairs: [string, string][]): B.Said => ({ is: 'drawing', pairs });
export const name = (words: string, arrive = false): B.Said => ({ is: 'name', words, ...(arrive ? { arrive: true as const } : {}) });
export const points = (list: string[]): B.Said => ({ is: 'points', points: list });
export const problemLine = (words: string): B.Under => ({ problem: words });
export const sheet = (head: string, ...kids: B.Block[]): B.Sheet => ({ head, kids, bottom: [] });
export const { value, turn, mine, reply, waiting, choices, find, notice, plainNotice, title, head, section, says, empty, bones, pair, past, block, push } = B;
export { to };

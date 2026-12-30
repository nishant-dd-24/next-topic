import { afterAll, describe, expect, it } from 'vitest';
import type { AppState } from '../src/app/app.ts';
import type { Entry } from '../src/core/types.ts';
import type { Place, View } from '../src/ui/blocks.ts';
import { viewOf } from '../src/ui/show/index.ts';
import { pagesIn } from './expected.ts';
import { change, life, write } from './life.ts';
import { connect, make, pageOf, uiOf } from './made.ts';
import type { Made } from './made.ts';

const { same, names, used } = pagesIn('37a');
type More = Parameters<typeof uiOf>[2];
const drawn = (w: Made, change_it: (s: AppState) => Partial<AppState>, place: Place, more: More = {}): View => viewOf({ ...w.app.state(), ...change_it(w.app.state()) }, uiOf(w, place, more));
const lived = async (more: Record<string, string> = {}): Promise<Made> => { const w = await make(life(more)); await connect(w); return w; };
const mine: Place = { page: 'topics', list: 'mine' };
afterAll(() => { expect(names.filter((name) => !used.has(name))).toEqual([]); });

describe('topics', () => {
  it('both lists, and the search', async () => {
    const w = await lived();
    same('topics: my list', pageOf(w, mine));
    same('topics: all subjects', pageOf(w, { page: 'topics', list: 'all' }));
    same('topics: a subject', pageOf(w, { page: 'subject', name: 'Memory' }));
    same('topics: found', pageOf(w, mine, { text: { find: 'page' } }));
    same('topics: found a hidden one', pageOf(w, mine, { text: { find: 'swapping' } }));
    same('topics: nothing found', pageOf(w, mine, { text: { find: ' zfs ' } }));
    same('topics: change the order', pageOf(w, { page: 'move' }));
    same('topics: changed on both devices', pageOf(w, { page: 'compare', topic: 'net.dns' }));
    same('topics: changed on both devices, the other one chosen', pageOf(w, { page: 'compare', topic: 'net.dns' }, { version: 'other' }));
    same('topics: after the first start', pageOf(await make({}, null, false), mine));
    same('topics: nothing on the list', drawn(w, (s) => ({ knowledge: { ...s.knowledge, list: { ...s.knowledge.list, order: [], conflicts: [] } } }), mine));
  });
  it('one topic', async () => {
    const w = await lived(write('phone', change('ccccc7', '2026-12-27T11:00:00+05:30', { do: 'edit', topic: 'new-ccccc3', was: { title: 'Why VLANs exist' }, now: { title: 'What a VLAN is for' } })));
    const at = (id: string, more: More = {}): View => pageOf(w, { page: 'topic', id }, more);
    for (const id of ['os.paging', 'os.tables', 'os.swap', 'os.nice', 'os.signals', 'net.dns', 'net.tcp']) same('topic: ' + id, at(id));
    same('topic: added by the person, renamed', at('new-ccccc3'));
    same('topic: not on the list', at('os.mmap'));
    same('topic: a question was wrong', drawn(w, (s) => {
      const { states } = s.knowledge;
      const old = states['os.tables'];
      return old === undefined ? {} : { knowledge: { ...s.knowledge, states: { ...states, 'os.tables': { ...old, parts: old.parts.map((part) => ({ ...part, ends_as: 'key wrong' as const })) } } } };
    }, { page: 'topic', id: 'os.tables' }));
    const part = (change_it: Record<string, unknown>) => (s: AppState): Partial<AppState> => { const old = s.knowledge.states['os.tables']; return old === undefined ? {} : { knowledge: { ...s.knowledge, states: { ...s.knowledge.states, 'os.tables': { ...old, parts: old.parts.map((one) => ({ ...one, ...change_it })) } } } }; };
    const only = (view: View): View => ({ is: 'page', id: 'x', key: 'x', body: view.is === 'page' ? view.body.filter((one) => one.is === 'group').slice(1, 2) : [] });
    same('part: checked by another model', only(drawn(w, part({ checked: true, due: '2027-01-08' }), { page: 'topic', id: 'os.tables' })));
    same('part: confirmed at the laptop', only(drawn(w, part({ ends_as: 'confirmed', due: '2027-01-08' }), { page: 'topic', id: 'os.tables' })));
    same('part: explained', only(drawn(w, part({ ends_as: 'explained', due: '2026-12-28' }), { page: 'topic', id: 'os.tables' })));
    same('part: judged by the person', only(drawn(w, part({ ends_as: 'got it', due: '2027-01-08' }), { page: 'topic', id: 'os.tables' })));
    same('topic: the sheet', at('os.paging', { sheet: { is: 'menu' } }));
    same('topic: the sheet of one that is new', at('new-ccccc3', { sheet: { is: 'menu' } }));
    same('topic: the sheet of one that is not on the list', at('os.mmap', { sheet: { is: 'menu' } }));
    same('topic: edit', pageOf(w, { page: 'edit topic', id: 'new-ccccc3' }));
    same('topic: edit, something is typed', pageOf(w, { page: 'edit topic', id: 'new-ccccc3' }, { text: { 'topic name': 'VLANs', 'topic note': '' } }));
  });
});

describe('the notebook', () => {
  it('by day, searched, and older months', async () => {
    const w = await lived();
    const place: Place = { page: 'notebook' };
    same('notebook', pageOf(w, place));
    same('notebook: found', pageOf(w, place, { text: { find: 'table own' } }));
    same('notebook: nothing found', pageOf(w, place, { text: { find: 'zfs' } }));
    same('notebook: this month', pageOf(w, { page: 'month' }));
    same('notebook: empty', pageOf(await make(), place));
    // The laptop has put August away into one file of its own, so its texts are no longer on this device
    const put_away = (one: AppState): Partial<AppState> => ({ knowledge: { ...one.knowledge, known: { ...one.knowledge.known, entries: one.knowledge.known.entries.map((entry): Entry => (entry.file.kind !== 'lesson' || !entry.path.includes('/2026-08/') ? entry : { ...entry, old: true, file: { ...entry.file, turns: entry.file.turns.map(({ asked: _a, said: _s, reply: _r, ...rest }) => rest) } })) } } });
    const end = (view: View): View => ({ is: 'page', id: 'x', key: 'x', body: view.is === 'page' ? view.body.slice(-3) : [] });
    same('notebook: August is not here', end(drawn(w, put_away, place)));
    same('notebook: nothing found in the months that are here', drawn(w, put_away, place, { text: { find: 'zfs' } }));
    same('notebook: August could not be fetched', end(drawn(w, put_away, place, { older: { entries: [], months: [], wanted: '2026-08', failed: true } })));
    const { entries } = await w.app.month('2026-08');
    same('notebook: August was fetched', end(drawn(w, put_away, place, { older: { entries, months: ['2026-08'], wanted: null, failed: false } })));
  });
});


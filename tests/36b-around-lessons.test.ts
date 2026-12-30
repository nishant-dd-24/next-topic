import { afterAll, describe, expect, it } from 'vitest';
import type { AppState } from '../src/app/app.ts';
import { cards } from '../src/app/practice.ts';
import type { Pasted } from '../src/app/practice.ts';
import type { Place, View } from '../src/ui/blocks.ts';
import { viewOf } from '../src/ui/show/index.ts';
import type { UiState } from '../src/ui/state.ts';
import { pagesIn } from './expected.ts';
import { life } from './life.ts';
import { connect, make, pageOf, uiOf } from './made.ts';
import type { Made } from './made.ts';

const { same, names, used } = pagesIn('36b');
const FLOATS = 'start.numbers.floats';
type More = Parameters<typeof uiOf>[2];
/** The state of the app with something changed by hand, for what is hard to bring about */
const drawn = (w: Made, change: (s: AppState) => Partial<AppState>, place: Place, more: More = {}): View => viewOf({ ...w.app.state(), ...change(w.app.state()) }, uiOf(w, place, more));
const lived = async (more: Record<string, string> = {}): Promise<Made> => { const w = await make(life(more)); await connect(w); return w; };
/** Someone in a lesson: does one thing after the other, and page() shows it as it stands */
async function inLesson(w: Made, topic = FLOATS) {
  const session = await w.app.lesson(topic);
  const seen = (more: Partial<UiState['lesson']> = {}, other: More = {}): View => pageOf(w, { page: 'lesson', topic }, { ...other, lesson: { view: session.view(), ...more } });
  const say = async (text: string, reply: string): Promise<void> => { w.ai.script = [reply]; await session.send(text); await w.rest(); };
  return { session, seen, say };
}
afterAll(() => { expect(names.filter((name) => !used.has(name))).toEqual([]); });

describe('the break and corrections', () => {
  it('first in their own words, then three ways on', async () => {
    const w = await lived();
    const place: Place = { page: 'break', topic: 'os.tables' };
    const { session } = await inLesson(w, 'os.tables');
    same('break: say it back', pageOf(w, place, { lesson: { view: { ...session.view(), phase: 'done' } } }));
    same('break: say it back, in the middle of a topic', pageOf(w, place, { lesson: { view: session.view() }, text: { answer: 'It translates.' } }));
    same('break: the ways on', pageOf(w, place, { break_asked: true, lesson: { view: session.view(), sitting: 47 * 60_000 }, toast: { words: 'Saved to your notebook. Nobody marks this one.', undo: false } }));
    same('break: with a quick check, nothing wrong', drawn(w, (s) => ({ corrections: [], quick_check: ['a', 'b', 'c'], shown_all: false, suggestions: s.suggestions }), place, { break_asked: true }));
  });
  it('a quick check ends with the new dates', async () => {
    const w = await lived();
    same('quick check: the end', pageOf(w, { page: 'quick end' }, { quick: { topics: ['net.tcp', 'os.tables', 'net.dns'], at: 2 } }));
  });
  it('one page for each kind, before and after it is decided', async () => {
    const w = await lived();
    same('fixes', pageOf(w, { page: 'fixes' }));
    for (const { kind, n, lesson: code } of w.app.state().corrections) {
      same('fix: ' + kind, pageOf(w, { page: 'fix', lesson: code, n, kind }));
      for (const [by, verdict] of [['you', 'right'], ['laptop', 'right'], ['laptop', 'not yet'], ['laptop', 'void']] as const) {
        const settled = { settled: [{ at: '2026-12-28T06:30:00+05:30', lesson: code, n, what: kind === 'statement' ? 'statement' as const : 'answer' as const, verdict, by }] };
        const view = drawn(w, (s) => ({ knowledge: { ...s.knowledge, known: { ...s.knowledge.known, settled: { v: 1, ...settled } } } }), { page: 'fix', lesson: code, n, kind });
        same('fix: ' + kind + ', ' + by + ' said ' + verdict, { ...view, body: view.is === 'page' ? view.body.slice(2) : [] } as View);
      }
    }
  });
});

describe('from memory, sharing, other chat apps', () => {
  it('practice', async () => {
    const w = await lived();
    const { list, states } = w.app.state().knowledge;
    const all = cards(list, states, w.app.state().today, null);
    const at = (n: number, shown: 'question' | 'hint' | 'points'): View => pageOf(w, { page: 'practise', topic: null }, { practise: { cards: all, at: n, shown } });
    same('practise: the question', at(0, 'question'));
    same('practise: the hint', at(0, 'hint'));
    same('practise: the key points', at(0, 'points'));
    same('practise: the end', at(all.length, 'question'));
    w.online = false;
    same('practise: the end without signal', at(all.length, 'question'));
  });
  it('sharing', async () => {
    const w = await make();
    const shared = (title: string, text: string, cut = false): View => drawn(w, () => ({ shared: { title, text, cut } }), { page: 'share' });
    same('share: a page', shared('Why VLANs exist', 'https://example.org/vlans'));
    same('share: a text', shared('', 'https://example.org/a\n\nWhat a VLAN really is\nmore'));
    same('share: a long line', shared('', 'A switch without VLANs sends every broadcast to every port and so to every machine in the whole house'));
    same('share: too long', shared('T', 'x', true));
  });
  it('another chat app', async () => {
    const w = await lived();
    const chat = { topic: 'os.paging', code: 'aaaab2', prompt: 'p' };
    const place: Place = { page: 'chat', topic: 'os.paging' };
    same('chat: opened', pageOf(w, place, { chat: { ...chat, opened: true } }));
    same('chat: only copied, and an empty clipboard', pageOf(w, place, { chat: { ...chat, opened: false }, paste: { is: 'empty' } }));
    const item = (n: number, topic: string | null, more: Partial<Pasted['block']> = {}, saved = false): Pasted => ({ topic, saved, block: { code: 'aaaab2', topic, whole: true, stopped: null, shaky: null, text: 'notes', answers: Array.from({ length: n }, (_, i) => ({ said: 'answer ' + String(i + 1) })) as Pasted['block']['answers'], ...more } });
    const read = (items: Pasted[], chosen: Record<number, string> = {}): View => pageOf(w, { page: 'paste' }, { paste: { is: 'read', items, chosen }, chat: null });
    same('paste: empty', pageOf(w, { page: 'paste' }, { paste: { is: 'empty' } }));
    same('paste: no notes in it', pageOf(w, { page: 'paste' }, { paste: { is: 'nothing', text: 'Buy milk' } }));
    same('paste: two answers', read([item(2, 'os.paging')]));
    same('paste: one answer, broken off', read([item(1, 'os.paging', { whole: false })]));
    same('paste: saved already', read([item(2, 'os.paging', {}, true)]));
    same('paste: which topic', read([item(2, null)]));
    same('paste: which topic, chosen', read([item(2, null)], { 0: 'net.tcp' }));
    same('paste: several lessons', read([item(2, 'os.paging'), item(1, 'net.tcp', {}, true), item(3, 'os.swap')]));
  });
});

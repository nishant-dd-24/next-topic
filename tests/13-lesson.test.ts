import { describe, expect, it } from 'vitest';
import { openLesson, ownPoints, SAY_BACK_QUESTION, step } from '../src/core/lesson.ts';
import type { LessonEvent, LessonState, NewTurn } from '../src/core/lesson.ts';
import type { ListedTopic } from '../src/core/list.ts';
import type { PartState, TopicState } from '../src/core/types.ts';

const question = (id: string, name: string) => ({ ask: `${name}?`, key: [`${name} one`, `${name} two`], key_id: id, was: {}, hide: [`${name} secret`], hint: `${name} hint` });
const topic: ListedTopic = {
  id: 'a.b', title: 'Topic', note: '', subject: 'S', needs: [], checked: true, added: null, hidden_until: null,
  parts: ['A', 'B'].map((name, i) => ({ name, first: question(`${String(i)}aaaaa`, name + ' first'), then: question(`${String(i)}bbbbb`, name + ' then') })),
};
const bare: ListedTopic = { ...topic, parts: [] };
const TODAY = '2026-12-31';
const part = (more: Partial<PartState> = {}): PartState => ({
  name: 'A', asks: 'first', open: null, ends_as: null, due: null, gap: null, checked: false, judged_by: null, model: null, explained_in_a_row: 0, skipped: false, then_skipped: false, last: null, ...more });
const known = (...parts: PartState[]): TopicState => ({ id: 'a.b', parts, due: null, last: null, begun: true, in_the_middle: parts.some((p) => p.open !== null || p.ends_as === null) });
const judged = (result: 'right' | 'not yet' | 'explained' | 'unclear' | 'question' | 'objection', more: { marks?: string; text?: string; show_hint?: boolean } = {}): LessonEvent => ({
  type: 'judged', said: 'my words', judgement: { do: 'take', result, marks: more.marks ?? '1+ 2+', text: more.text ?? 'Tutor says.', show_hint: more.show_hint ?? false } });
/** Plays events one after the other */
function play(events: LessonEvent[], start = openLesson(topic, null, TODAY), on = topic) {
  const turns: (NewTurn | null)[] = [];
  let state: LessonState = start;
  for (const event of events) {
    const next = step(state, event, on);
    state = next.state;
    turns.push(next.turn);
  }
  return { state, turns };
}

describe('opening a lesson', () => {
  it('begins a new topic with the first question of its first part, word for word', () => {
    expect(openLesson(topic, null, TODAY)).toMatchObject({
      queue: [1], need: 'answer', on_table: 'A first?', asked: { part: 0, question: 'first', key_id: '0aaaaa', try: 1, hint_shown: false, skip_offered: false } });
  });
  it('carries on with the open question at its try, then the untouched parts', () => {
    const state = known(part(), part({ open: { question: 'then', try: 3, hint_shown: true }, asks: 'then' }));
    expect(openLesson(topic, state, TODAY)).toMatchObject({ queue: [0], on_table: 'B then?', asked: { part: 1, question: 'then', try: 3, hint_shown: true } });
  });
  it('a revision asks only the parts that are due, each as its last result says', () => {
    const state = known(part({ ends_as: 'with help', due: '2026-12-30', asks: 'then' }), part({ ends_as: 'without help', due: '2027-01-10', asks: 'again' }));
    expect(openLesson(topic, state, TODAY)).toMatchObject({ queue: [], on_table: 'A then?', asked: { part: 0, question: 'then', try: 1 } });
  });
  it('a part that was got before needs a new question from the tutor first', () => {
    const state = known(part({ ends_as: 'without help', due: TODAY, asks: 'again' }), part({ ends_as: 'got it', due: TODAY, asks: 'again' }));
    expect(openLesson(topic, state, TODAY)).toMatchObject({ need: 'question', on_table: '', queue: [1], asked: { part: 0, question: 'again', hint: 'A first hint' } });
  });
  it('opened by hand although nothing is due: all parts', () => {
    const state = known(part({ ends_as: 'got it', due: '2027-01-10', asks: 'then' }), part({ ends_as: 'got it', due: '2027-01-10', asks: 'then' }));
    expect(openLesson(topic, state, TODAY)).toMatchObject({ queue: [1], asked: { part: 0, question: 'then' } });
  });
  it('leaves out parts with nothing left to ask', () => {
    expect(openLesson(topic, known(part({ asks: null, skipped: true }), part()), TODAY)).toMatchObject({ queue: [], asked: { part: 1 } });
    expect(openLesson(topic, known(part({ asks: null, skipped: true }), part({ asks: null, skipped: true })), TODAY)).toMatchObject({ need: 'nothing', asked: null });
  });
  it('a part without anything to ask doesn\'t hide one that is due', () => {
    const state = known(part({ ends_as: 'with help', due: '2026-12-30', asks: 'then' }), part({ asks: null, skipped: true, then_skipped: true }));
    expect(openLesson(topic, state, TODAY)).toMatchObject({ need: 'answer', on_table: 'A then?' });
  });
  it('a changed case that was skipped before doesn\'t come back after the first question', () => {
    const state = known(part({ ends_as: 'with help', due: '2026-12-30', asks: 'first', then_skipped: true }), part({ ends_as: 'without help', due: '2027-02-10', asks: 'again' }));
    const open = openLesson(topic, state, TODAY);
    expect(open).toMatchObject({ on_table: 'A first?', no_then: [0] });
    expect(play([judged('right')], open).state).toMatchObject({ need: 'nothing' });
  });
  it('a topic without key points waits for a question of the tutor or of the person', () => {
    expect(openLesson(bare, null, TODAY)).toMatchObject({ need: 'question', asked: { part: null, question: 'own', key: [], points: [] } });
  });
});

describe('one question from start to end', () => {
  it('right: the changed case, word for word, with a fresh count', () => {
    const { state, turns } = play([judged('right')]);
    expect(state).toMatchObject({ need: 'answer', on_table: 'A then?', queue: [1], asked: { question: 'then', key_id: '0bbbbb', try: 1, hint: 'A then hint' } });
    expect(turns[0]).toEqual({ asked: 'A first?', said: 'my words', reply: 'Tutor says.', about: 'A', question: 'first', key_id: '0aaaaa', try: 1, marks: '1+ 2+', result: 'right', judged_by: 'tutor' });
  });
  it('first miss: the tutor\'s question stands there, try 2', () => {
    const { state } = play([judged('not yet', { marks: '1+ 2-', text: 'Not yet: "they share" stops halfway. Who writes?' })]);
    expect(state).toMatchObject({ need: 'answer', on_table: 'Who writes?', asked: { question: 'first', try: 2, hint_shown: false } });
    // No question in it: the one before stays
    expect(play([judged('not yet', { text: 'Not yet.' })]).state).toMatchObject({ on_table: 'A first?', asked: { try: 2 } });
  });
  it('second miss: the hint, try 3, and the file says so', () => {
    const { state, turns } = play([judged('not yet'), judged('not yet', { text: 'Not yet.', show_hint: true })]);
    expect(state).toMatchObject({ on_table: 'Hint: A first hint', asked: { try: 3, hint_shown: true } });
    expect(turns[1]).toMatchObject({ asked: 'A first?', try: 2, result: 'not yet', then_shown: 'hint' });
    expect(turns[0]?.then_shown).toBeUndefined();
  });
  it('the app\'s own "Not yet." on try 1 shows the hint too, so the next answer is try 3', () => {
    expect(play([judged('not yet', { text: 'Not yet.', show_hint: true })]).state).toMatchObject({ asked: { try: 3, hint_shown: true } });
  });
  it('third miss: explained, then say it back, then the next part. The changed case waits', () => {
    const { state, turns } = play([judged('not yet'), judged('not yet', { show_hint: true }), judged('explained')]);
    expect(state).toMatchObject({ need: 'say back', asked: { question: 'first' } });
    expect(turns[2]).toMatchObject({ try: 3, result: 'explained' });
    const after = step(state, { type: 'said back', said: 'they share', reply: 'Yes.' }, topic);
    expect(after.turn).toMatchObject({ said: 'they share', reply: 'Yes.', question: 'first', key_id: '0aaaaa', result: 'said back', judged_by: 'tutor' });
    expect(after.turn?.try).toBeUndefined();
    expect(after.state).toMatchObject({ need: 'answer', on_table: 'B first?', queue: [], asked: { part: 1, try: 1 } });
  });
  it('the hint button: try 3 at once, and nothing goes into the lesson', () => {
    const { state, turns } = play([{ type: 'hint' }]);
    expect(turns).toEqual([null]);
    expect(state).toMatchObject({ on_table: 'Hint: A first hint', asked: { try: 3, hint_shown: true } });
    expect(play([{ type: 'hint' }, judged('right')]).turns[1]).toMatchObject({ try: 3, result: 'right' });
    // A second tap changes nothing
    expect(play([{ type: 'hint' }, { type: 'hint' }]).state).toEqual(state);
  });
  it('the explain button: a turn without words, at the try it was', () => {
    const { state, turns } = play([judged('not yet'), { type: 'explained', reply: 'Here is how it works: x.' }]);
    expect(turns[1]).toEqual({ asked: 'A first?', said: '', reply: 'Here is how it works: x.', about: 'A', question: 'first', key_id: '0aaaaa', try: 2, result: 'explained', judged_by: 'tutor' });
    expect(state.need).toBe('say back');
  });
  it('unclear: no try used, remembered for this question only', () => {
    const { state, turns } = play([judged('unclear', { marks: '1+ 2?', text: 'What is "it"?' })]);
    expect(turns[0]).toMatchObject({ result: 'unclear', try: 1 });
    expect(state).toMatchObject({ on_table: 'What is "it"?', asked: { try: 1, unclear_before: true } });
    expect(play([judged('unclear'), judged('right')]).state.asked).toMatchObject({ question: 'then', unclear_before: false });
  });
  it('a question of theirs: answered, and the open question comes back', () => {
    const { state, turns } = play([judged('question', { text: 'A page is 4 KB.' })]);
    expect(turns[0]).toMatchObject({ result: 'question', try: 1 });
    expect(turns[0]?.marks).toBeUndefined();
    expect(state).toMatchObject({ need: 'answer', on_table: 'A first?', asked: { try: 1, skip_offered: false } });
    // Even if the tutor asks something against the rules
    expect(play([judged('question', { text: 'A page is 4 KB. Clear?' })]).state.on_table).toBe('A first?');
  });
  it('the box for any question: nothing stands there yet, so the question at the end of the reply does', () => {
    const start = { ...openLesson(bare, null, TODAY), need: 'answer' as const };
    const { state } = step(start, judged('question', { text: 'It lives in memory. What would it cost to keep it?' }), bare);
    expect(state).toMatchObject({ need: 'answer', on_table: 'What would it cost to keep it?' });
  });
  it('an objection offers to skip the question', () => {
    const { state } = play([judged('objection')]);
    expect(state).toMatchObject({ on_table: 'A first?', asked: { skip_offered: true, try: 1 } });
    const { state: next, turn } = step(state, { type: 'skip' }, topic);
    expect(turn).toEqual({ asked: 'A first?', said: '', about: 'A', question: 'first', key_id: '0aaaaa', try: 1, result: 'skipped', judged_by: 'you' });
    expect(next).toMatchObject({ on_table: 'A then?', asked: { question: 'then', skip_offered: false } });
  });
  it('the end of the last part: nothing more to ask', () => {
    const { state } = play([judged('right'), judged('right'), judged('right'), judged('right')]);
    expect(state).toMatchObject({ need: 'nothing', asked: null, queue: [], on_table: '' });
  });
});

describe('questions the tutor makes', () => {
  const again = known(part({ ends_as: 'without help', due: TODAY, asks: 'again' }), part({ ends_as: 'without help', due: '2027-02-01', asks: 'again' }));
  it('for a revision: the points of the first question of that part only', () => {
    const start = openLesson(topic, again, TODAY);
    expect(ownPoints(start, topic).map((p) => p.id)).toEqual(['0aaaaa.1', '0aaaaa.2']);
    const { state } = play([{ type: 'question made', text: 'What if?', points: [2] }], start);
    expect(state).toMatchObject({ need: 'answer', on_table: 'What if?', asked: { question: 'again', key: ['A first two'], points: ['0aaaaa.2'], hide: ['A first secret'], try: 1 } });
    const { turns, state: end } = play([judged('right', { marks: '1+' })], state);
    expect(turns[0]).toMatchObject({ question: 'again', points: ['0aaaaa.2'], marks: '1+', try: 1 });
    expect(turns[0]?.key_id).toBeUndefined();
    expect(end.need).toBe('nothing');
  });
  it('numbers that don\'t exist are left out, and none at all means every point', () => {
    const start = openLesson(topic, again, TODAY);
    expect(play([{ type: 'question made', text: 'Q', points: [2, 9, 2] }], start).state.asked?.points).toEqual(['0aaaaa.2']);
    expect(play([{ type: 'question made', text: 'Q', points: [] }], start).state.asked?.points).toEqual(['0aaaaa.1', '0aaaaa.2']);
  });
  it('More: all points of the topic, no prepared hint, and it ends without a changed case', () => {
    const done = play([judged('right'), judged('right'), judged('right'), judged('right')]).state;
    const { state } = play([{ type: 'more' }], done);
    expect(state).toMatchObject({ need: 'question', asked: { part: null, question: 'own', hint: null } });
    expect(ownPoints(state, topic)).toHaveLength(8);
    const made = play([{ type: 'question made', text: 'Q', points: [3, 5] }], state).state;
    expect(made.asked).toMatchObject({ key: ['A then one', 'B first one'], points: ['0bbbbb.1', '1aaaaa.1'], hide: ['A then secret', 'B first secret'] });
    expect(play([judged('right')], made).state).toMatchObject({ need: 'nothing', asked: null });
  });
  it('a topic without key points gets questions without points', () => {
    const { state } = play([{ type: 'question made', text: 'Q', points: [1] }], openLesson(bare, null, TODAY), bare);
    expect(state.asked).toMatchObject({ key: [], points: [], hide: [] });
    const { turns } = play([{ type: 'judged', said: 's', judgement: { do: 'take', result: 'right', marks: null, text: 'Yes.', show_hint: false } }], state, bare);
    expect(turns[0]).toEqual({ asked: 'Q', said: 's', reply: 'Yes.', question: 'own', points: [], try: 1, result: 'right', judged_by: 'tutor' });
  });
});

describe('the end of a topic', () => {
  it('Say it back is kept as it is and changes nothing', () => {
    const done = play([judged('right'), judged('right'), judged('right'), judged('right')]).state;
    const { state, turn } = step(done, { type: 'said topic', said: 'Pages are shared.' }, topic);
    expect(turn).toEqual({ asked: SAY_BACK_QUESTION, said: 'Pages are shared.', question: 'topic', result: 'said back', judged_by: 'you' });
    expect(state).toEqual(done);
  });
  it('an event that doesn\'t fit is a fault of the app, never silently ignored', () => {
    const start = openLesson(topic, null, TODAY);
    expect(() => step(start, { type: 'said back', said: 'x', reply: 'y' }, topic)).toThrow('BUG');
    expect(() => step(start, { type: 'question made', text: 'Q', points: [] }, topic)).toThrow('BUG');
    const done = play([judged('right'), judged('right'), judged('right'), judged('right')]).state;
    expect(() => step(done, judged('right'), topic)).toThrow('BUG');
    expect(() => step(done, { type: 'hint' }, topic)).toThrow('BUG');
  });
  it('never changes the state it was given', () => {
    const start = openLesson(topic, null, TODAY);
    const copy = structuredClone(start);
    step(start, judged('not yet'), topic);
    step(start, { type: 'hint' }, topic);
    expect(start).toEqual(copy);
  });
});

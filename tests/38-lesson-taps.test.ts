import { beforeEach, describe, expect, it, vi } from 'vitest';
import { answer, connected, EMBER, HYDROGEN, page, starter, tap, type, words, world } from './hands.ts';
import type { World } from './hands.ts';
import { life } from './life.ts';

const RIGHT = 'Right. The nearest value is kept.\n## 1+ 2+ 3+';
const MISS = 'Not yet. "too few decimals" isn\'t the reason. What does the machine keep?\n## 1- 2- 3-';
let w: World;
const view = () => w.driver.view();
const first = starter.topics[0];
beforeEach(async () => { w = await world(); });

describe('from Now into a lesson', () => {
  it('the first question stands on Now, and what is typed there goes along', async () => {
    const question = first?.parts[0]?.first.ask ?? '';
    expect(view()).toMatchObject({ is: 'now', name: first?.title, question, parts: 'ee', quick: false });
    await type(w, 'too few');
    await tap(w, 'the box');
    expect(view()).toMatchObject({ is: 'lesson', title: 'Part 1 of 2', question, turns: [], foot: { is: 'box', value: 'too few', right: { label: 'Check my answer' } } });
    expect(view()).not.toHaveProperty('main');
  });
  it('another topic can take the first place', async () => {
    const other = starter.topics[1]?.title ?? '';
    await tap(w, other);
    expect(view()).toMatchObject({ is: 'now', name: other });
  });
  it('a miss: the tutor\'s question is the large one, the prepared one folds, and the quoted words are marked', async () => {
    await tap(w, 'the box');
    await answer(w, 'It has too few decimals', MISS);
    expect(view()).toMatchObject({ question: 'What does the machine keep?', main: first?.parts[0]?.first.ask, turns: [{ kids: [{ is: 'mine', said: 'It has too few decimals', quoted: 'too few decimals' }, { is: 'reply', words: 'Not yet. "too few decimals" isn\'t the reason.' }] }], foot: { value: '', left: { label: 'Hint', small: 'Back in 3 days' } } });
    expect(w.did).toContain('keyboard closed');
  });
  it('the hint, the explanation and saying it back', async () => {
    await tap(w, 'the box');
    await tap(w, 'Hint');
    expect(view()).toMatchObject({ kind: 'Hint', question: first?.parts[0]?.first.hint, foot: { left: { label: 'Explain' } } });
    w.ai.script = ['The machine keeps binary digits. Say it back.\ndraw: decimal -> binary\n## explained'];
    await tap(w, 'Explain');
    expect(view()).toMatchObject({ say: 'Say it back in your own words', foot: { is: 'box', place: 'In your own words, without looking up' }, turns: [{ kids: [{ words: 'Here is how it works' }, { is: 'reply', read: true }, { is: 'drawing', pairs: [['decimal', 'binary']] }] }] });
    expect(view()).not.toHaveProperty('question');
  });
});

describe('after a right answer', () => {
  it('the result stays until Next question, then the new case, then the part is told, then the end', async () => {
    await tap(w, 'the box');
    await answer(w, 'the nearest value', RIGHT);
    expect(view()).toMatchObject({ foot: { is: 'choices', kids: [{ label: 'Next question' }] }, turns: [{ kids: [{ is: 'mine' }, { is: 'reply', read: true }] }] });
    expect(view()).not.toHaveProperty('question');
    await tap(w, 'Next question');
    expect(view()).toMatchObject({ kind: 'The same idea, in a new case', question: first?.parts[0]?.then.ask, turns: [] });
    await answer(w, 'the same', RIGHT);
    const name = first?.parts[0]?.name ?? '';
    expect(page(w)).toContain('You got it: ' + name);
    expect(page(w)).toContain('Comes back on 11 January.');
    expect(view()).toMatchObject({ title: 'Part 1 of 2', parts: 'fe', foot: { kids: [{ label: 'Next part' }] } });
    await tap(w, 'Next part');
    expect(view()).toMatchObject({ title: 'Part 2 of 2', question: first?.parts[1]?.first.ask });
    await answer(w, 'a', RIGHT);
    await tap(w, 'Next question');
    await answer(w, 'b', RIGHT);
    expect(view()).toMatchObject({ parts: 'ff', foot: { kids: [{ label: 'Finish' }, { label: 'One more question' }] } });
    await tap(w, 'Finish');
    expect(view()).toMatchObject({ is: 'lesson', question: 'Without looking: what is this about, in two sentences?', head: { head: 'That was the whole topic' } });
    await type(w, 'Numbers with a point are kept in binary. Most are only near.');
    await tap(w, 'Save my sentences');
    expect(page(w)).toContain('Saved to your notebook. Nobody marks this one.');
    expect(page(w)).toContain('Stop here');
    await tap(w, 'Stop here');
    expect(view()).toMatchObject({ is: 'now' });
    expect(view()).not.toMatchObject({ name: first?.title });
  });
  it('a break after 45 minutes, only between two questions', async () => {
    await tap(w, 'the box');
    for (let i = 0; i < 6; i++) { await w.clock.move(8 * 60_000); await answer(w, 'try ' + String(i), 'It is a fair question. What else?\n## question'); }
    expect(view()).toMatchObject({ is: 'lesson', foot: { is: 'box' } });
    await answer(w, 'the nearest value', RIGHT);
    await tap(w, 'Next question');
    expect(page(w)).toContain('A good place to stop');
    expect(page(w)).toMatch(/This sitting: 4\d min/);
    w.driver.back();
    expect(view()).toMatchObject({ is: 'lesson', kind: 'The same idea, in a new case' });
  });
});

describe('Undo', () => {
  it('a skipped question comes back', async () => {
    await tap(w, 'the box');
    await answer(w, 'this makes no sense', 'It is about how numbers are kept.\n## objection');
    expect(view()).toMatchObject({ turns: [{ kids: [{ is: 'mine' }, { is: 'reply', read: true }] }], foot: { left: { label: 'Skip this question' } } });
    await tap(w, 'Skip this question');
    expect(view()).toMatchObject({ toast: { words: 'Skipped. It counts for nothing and won\'t be asked again until it is changed.', act: { label: 'Undo' } } });
    expect(view()).not.toMatchObject({ question: first?.parts[0]?.first.ask });
    await tap(w, 'Undo');
    expect(view()).toMatchObject({ question: first?.parts[0]?.first.ask, title: 'Part 1 of 2' });
    expect(view()).not.toHaveProperty('toast');
  });
  it('a reply is marked as wrong, and not after all. The message goes after ten seconds', async () => {
    await tap(w, 'the box');
    await answer(w, 'x', MISS);
    await tap(w, 'More actions');
    await tap(w, 'This seems wrong');
    expect(view()).toMatchObject({ toast: { words: 'Marked. The weekly step checks it against a source.' } });
    expect(w.driver.ui().lesson.view?.turns[0]?.seems_wrong).toBe(true);
    await tap(w, 'Undo');
    expect(w.driver.ui().lesson.view?.turns[0]?.seems_wrong).toBe(false);
    await tap(w, 'More actions');
    await tap(w, 'This seems wrong');
    await w.clock.move(10_001);
    w.driver.tick();
    expect(view()).not.toHaveProperty('toast');
  });
});

describe('when something is in the way', () => {
  it('waiting is counted, and after 20 seconds there are two ways', async () => {
    let done: () => void = () => undefined;
    w.ai.script = [MISS];
    w.ai.onCall = () => new Promise<void>((resolve) => { done = resolve; });
    await tap(w, 'the box');
    await type(w, 'x');
    const sent = tap(w, 'Check my answer');
    await w.rest();
    await w.clock.move(6_000);
    w.driver.tick();
    expect(view()).toMatchObject({ turns: [{ kids: [{ is: 'mine', said: 'x' }] }], foot: { is: 'waiting', words: 'Thinking, 6 s' } });
    await w.clock.move(15_000);
    w.driver.tick();
    expect(view()).toMatchObject({ foot: { words: 'Still thinking, 21 s', acts: [{ label: 'Keep waiting' }, { label: 'Change model or level' }] } });
    await tap(w, 'Keep waiting');
    expect(view()).toMatchObject({ foot: { words: 'Thinking, 21 s', acts: [] } });
    done();
    await sent;
  });
  it.each([['AI_TIMEOUT', 'No reply after 90 seconds. Your answer is saved, and this didn\'t use a try.'], ['AI_CUT_OFF', 'The reply broke off. Your answer is saved, and this didn\'t use a try.']])('%s', async (error, sentence) => {
    await tap(w, 'the box');
    w.ai.script = Array.from({ length: 6 }, () => ({ error, wait_ms: null })) as typeof w.ai.script;
    await type(w, 'x');
    await tap(w, 'Check my answer');
    expect(page(w)).toContain(sentence);
    w.ai.script = [MISS];
    await tap(w, 'Ask again');
    expect(view()).toMatchObject({ question: 'What does the machine keep?' });
  });
  it('no signal: the answer waits, and goes out when signal is back', async () => {
    await tap(w, 'the box');
    w.online = false;
    w.driver.changed();
    await type(w, 'x');
    await tap(w, 'Check my answer');
    expect(view()).toMatchObject({ foot: { is: 'box', value: 'x', note: 'Saved. It goes to the tutor when you\'re online.', left: { label: 'Practise instead' } } });
    w.online = true;
    w.ai.script = [MISS];
    await w.app.resume();
    await w.rest();
    expect(view()).toMatchObject({ question: 'What does the machine keep?' });
  });
  it('a refused key: the next model answers and says so', async () => {
    await tap(w, 'the box');
    w.ai.script = [{ error: 'AI_KEY', wait_ms: null }, MISS];
    await type(w, 'x');
    await tap(w, 'Check my answer');
    expect(page(w)).toContain(`${EMBER}'s key was refused, so ${HYDROGEN} answers.`);
    await tap(w, 'Replace key');
    expect(view()).toMatchObject({ is: 'page', id: 'keys' });
    expect(w.did).toContain('secure');
  });
  it('without any key: another chat app is the main button', async () => {
    const bare = await world({}, null, false);
    expect(page(bare)).toContain('Nobody checks your answers yet. Connect a tutor, or judge them yourself.');
    await tap(bare, 'the box');
    expect(bare.driver.view()).toMatchObject({ foot: { is: 'box', right: { label: 'Go on in another chat app' }, left: { label: 'Practise instead' } } });
  });
  it('too long: grey, with the number of characters', async () => {
    await tap(w, 'the box');
    await type(w, 'x'.repeat(2_079));
    expect(view()).toMatchObject({ foot: { note: '79 characters over the limit of 2,000. Shorten it, and nothing gets lost.', right: { off: true } } });
    await type(w, 'x'.repeat(1_880));
    expect(view()).toMatchObject({ foot: { note: '120 characters left', calm: true } });
  });
});

describe('model and level', () => {
  it('the sheet has what each costs, and Next reply counts for one', async () => {
    await tap(w, 'the box');
    await tap(w, 'More actions');
    expect(words(view())).toContain(EMBER + ', High');
    await tap(w, 'Model and level');
    expect(page(w)).toContain('₹0.08 and 6 s a reply');
    await tap(w, 'Max');
    await tap(w, 'Next reply');
    await tap(w, `Use ${EMBER} on Max`);
    expect(view()).toMatchObject({ foot: { note: `${EMBER} on Max for the next reply` } });
    await answer(w, 'x', MISS);
    expect(w.ai.calls.at(-1)).toMatchObject({ thinking: 'max' });
    expect(words(view())).not.toContain('for the next reply');
  });
  it('From now on changes the order and the level', async () => {
    await tap(w, 'the box');
    await w.driver.act({ do: 'model sheet' });
    await w.driver.act({ do: 'pick model', model: HYDROGEN, level: 'xhigh' });
    await tap(w, 'From now on');
    await tap(w, `Use ${HYDROGEN} on Extra high`);
    expect(w.app.state().knowledge.settings).toMatchObject({ teach: [HYDROGEN, EMBER] });
    expect(w.app.state().knowledge.settings.models.find((one) => one.name === HYDROGEN)?.thinking).toBe('xhigh');
  });
});

describe('Back', () => {
  it('sheet, page, Now, and out without closing', async () => {
    await tap(w, 'the box');
    await tap(w, 'More actions');
    w.driver.back();
    expect(view()).toMatchObject({ is: 'lesson' });
    expect(view()).not.toHaveProperty('over');
    await tap(w, 'More actions');
    await tap(w, 'About this topic');
    expect(view()).toMatchObject({ is: 'page', id: 'topic' });
    w.driver.back();
    expect(view()).toMatchObject({ is: 'lesson' });
    w.driver.back();
    expect(view()).toMatchObject({ is: 'now' });
    w.driver.back();
    expect(w.did.at(-1)).toBe('minimize');
  });
  it('the screen stays on in a lesson, for five minutes after the last touch', async () => {
    await tap(w, 'the box');
    expect(w.did.filter((one) => one.startsWith('awake')).at(-1)).toBe('awake true');
    await w.clock.move(300_000);
    w.driver.tick();
    expect(w.did.filter((one) => one.startsWith('awake')).at(-1)).toBe('awake false');
  });
});

describe('ask something else', () => {
  it('a short lesson follows, and one tap keeps it as a topic', async () => {
    await w.driver.act({ do: 'go', to: { page: 'ask' } });
    await type(w, 'why is /tmp empty after a restart');
    w.ai.script = ['On many systems /tmp lives in memory. What would it cost to keep those files?\n## question'];
    await tap(w, 'Ask');
    expect(view()).toMatchObject({ title: 'Ask something else', question: 'What would it cost to keep those files?', turns: [{ kids: [{ is: 'mine', said: 'why is /tmp empty after a restart' }, { is: 'reply', read: true, words: 'On many systems /tmp lives in memory.' }] }], foot: { left: { label: 'Keep as a topic' } } });
    await tap(w, 'Keep as a topic');
    expect(view()).toMatchObject({ toast: { words: 'Kept as a topic', act: { label: 'Undo' } } });
    expect(Object.values(w.app.state().knowledge.list.topics).some((topic) => topic.title.startsWith('why is /tmp'))).toBe(true);
    await tap(w, 'Undo');
    expect(Object.values(w.app.state().knowledge.list.topics).some((topic) => topic.title.startsWith('why is /tmp'))).toBe(false);
  });
});

describe('after a while', () => {
  it('the app was closed while typing, and hours later the question stands again with the last answers', async () => {
    await tap(w, 'the box');
    await answer(w, 'too few decimals', MISS);
    await type(w, 'half a sen');
    await w.app.pause();
    const again = await world({}, w);
    again.ai.script = [];
    await tap(again, 'the box');
    expect(again.driver.view()).toMatchObject({ foot: { value: 'half a sen', note: 'Your unfinished answer is back.', calm: true } });
    await again.app.pause();
    await again.clock.move(3 * 3_600_000);
    const later = await world({}, again);
    expect(page(later)).toContain('Today you wrote “too few decimals”');
    await tap(later, 'the box');
    expect(page(later)).toContain('You stopped here this morning at 08:30.');
    expect(later.driver.view()).toMatchObject({ question: first?.parts[0]?.first.ask, turns: [{ kids: [{ is: 'mine', said: 'too few decimals' }, { is: 'reply' }] }] });
  });
});
describe('a quick check', () => {
  it('three topics, one question each, then the end', async () => {
    w = await connected(life());
    w.ai.script = ['What would a miss cost here?\n## asked 1', 'Right.\n## 1+ 2+'];
    const { state } = w.app;
    vi.spyOn(w.app, 'state').mockImplementation(() => ({ ...state(), quick_check: ['net.tcp', 'os.tables', 'net.dns'] }));
    w.driver.changed();
    await w.driver.act({ do: 'quick check' });
    await w.rest();
    for (const n of [1, 2, 3]) {
      expect(view()).toMatchObject({ is: 'lesson', title: `Quick check, ${String(n)} of 3` });
      if (page(w).includes('Thinking')) await w.rest();
      await answer(w, 'an answer', 'Right.\n## 1+ 2+');
      w.ai.script = ['What would a miss cost here?\n## asked 1', 'Right.\n## 1+ 2+'];
      await tap(w, 'Finish');
    }
    expect(page(w)).toContain('Three questions done');
    await tap(w, 'Finish');
    expect(view()).toMatchObject({ is: 'now' });
  });
});

describe('when the app is opened by something', () => {
  it('Ask something else, and Carry on', async () => {
    w = await connected(life());
    w.phone.launch = { kind: 'ask' };
    w.phone.emit('launch');
    await w.rest();
    expect(view()).toMatchObject({ id: 'ask' });
    w.phone.launch = { kind: 'carry-on' };
    w.phone.emit('launch');
    await w.rest();
    expect(view()).toMatchObject({ is: 'lesson' });
  });
  it('nothing here ever rejects: an error is a sentence', async () => {
    w = await connected(life());
    vi.spyOn(w.app, 'threeOthers').mockRejectedValue(new Error('x'));
    await expect(w.driver.act({ do: 'three others' })).resolves.toBeUndefined();
    expect(view()).toMatchObject({ toast: { words: expect.stringContaining('BUG') as string } });
  });
  it('what goes wrong outside is said as well', () => {
    w.driver.trouble('PHONE_NO_VOICE');
    expect(view()).toMatchObject({ toast: { words: 'There is no English voice on this device' } });
  });
});

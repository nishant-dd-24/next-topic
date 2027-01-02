import type { App } from '../app/app.ts';
import { cards } from '../app/practice.ts';
import { stamp } from '../app/saving.ts';
import type { LessonView, Session } from '../app/session.ts';
import { AppError, toAppError } from '../core/errors.ts';
import type { ErrorCode } from '../core/errors.ts';
import { HINT } from '../core/lesson.ts';
import { changeModel } from '../core/models.ts';
import type { ModelSettings } from '../core/models.ts';
import type { Model } from '../core/types.ts';
import type { Clock } from '../io/clock.ts';
import { learnActs } from './acts-learn.ts';
import { settingsActs } from './acts-settings.ts';
import type { Act, FieldName, Place, View } from './blocks.ts';
import { errorText } from './errors.ts';
import type { Inner, Outside } from './inner.ts';
import { viewOf } from './show/index.ts';
import type { UiState } from './state.ts';
import { t } from './t.ts';

export type { Outside } from './inner.ts';
export interface Driver {
  view: () => View;
  ui: () => UiState;
  subscribe: (listener: () => void) => () => void;
  /** Carries a tap out. Never rejects */
  act: (what: Act) => Promise<void>;
  /** Android's Back button and Esc */
  back: () => void;
  /** Once a second, from a timer */
  tick: () => void;
  /** A finger, a key: the screen stays on for five more minutes */
  touched: () => void;
  /** Signal, theme or width changed */
  changed: () => void;
  /** Something outside went wrong that nobody waited for: it is said on the page */
  trouble: (code: ErrorCode) => void;
}
export const TOAST = 10_000;
export const AWAKE = 300_000;

/** A longer pause between two answers isn't time of the sitting */
const GAP_MS = 600_000;
/** After so long without an answer a new sitting begins */
const SITTING_MS = 3_600_000;
const MAX_TOPIC_TITLE = 120;
const QUICK_TOPICS = 3;
const DRAW = 'draw: ';
const HOME: Place = { page: 'now' };
const TABS: ReadonlySet<Place['page']> = new Set<Place['page']>(['now', 'topics', 'notebook', 'settings']);
/** The screen stays on here */
const AWAKE_PAGES: ReadonlySet<Place['page']> = new Set<Place['page']>(['lesson', 'quick', 'ask', 'practise']);
/** Arriving here from a lesson closes its part */
const CLOSING: ReadonlySet<Place['page']> = new Set<Place['page']>([...TABS, 'topic', 'quick end']);
/** Where Back leads when the way doesn't say. A page that isn't named here leads to Now */
const PARENTS: Partial<Record<Place['page'], Place>> = {
  subject: { page: 'topics', list: 'all' },
  move: { page: 'topics', list: 'mine' },
  compare: { page: 'topics', list: 'mine' },
  topic: { page: 'topics', list: 'mine' },
  month: { page: 'notebook' },
  look: { page: 'settings' },
  models: { page: 'settings' },
  connection: { page: 'settings' },
  licences: { page: 'settings' },
};
/** What the page of a lesson shows by itself, besides every error of a tutor */
const SHOWN_ERRORS: ReadonlySet<ErrorCode> = new Set<ErrorCode>(['OFFLINE', 'LIMIT_REACHED', 'NO_MODEL_LEFT', 'ANSWER_LONG']);

const isLessonPage = (place: Place): boolean => place.page === 'lesson' || place.page === 'quick';

function samePlace(a: Place, b: Place): boolean {
  const mine: [string, unknown][] = Object.entries(a);
  const other = new Map<string, unknown>(Object.entries(b));
  return mine.length === other.size && mine.every(([key, value]) => other.get(key) === value);
}

/** The way to a page. A tab replaces the whole way, and the last page is never there twice */
function wayTo(from: Place[], to: Place): Place[] {
  if (TABS.has(to.page)) return to.page === 'now' ? [to] : [HOME, to];
  const last = from.at(-1);
  return last !== undefined && samePlace(last, to) ? from : [...from, to];
}

function without(text: UiState['text'], name: FieldName): UiState['text'] {
  return Object.fromEntries(Object.entries(text).filter(([key]) => key !== name));
}

/** The question that stood on the page. An explanation that is said back is no question */
function questionOn(view: LessonView): string | null {
  const { on_table } = view;
  const plain = on_table.startsWith(HINT) ? on_table.slice(HINT.length) : on_table;
  const question = view.saying_back ? (view.question ?? '') : plain;
  return question === '' ? null : question;
}

function spoken(reply: string): string {
  return reply.split('\n').filter((line) => !line.startsWith(DRAW)).join('\n').trim();
}

/** An error of the session that the page doesn't show by itself, or null */
function unshown(session: Session): ErrorCode | null {
  const { error } = session.view();
  return error === null || error.startsWith('AI_') || SHOWN_ERRORS.has(error) ? null : error;
}

export function createDriver(app: App, clock: Clock, out: Outside, options: { laptop: boolean; version: string }): Driver {
  const start = clock.now();
  let ui: UiState = {
    look: out.look(),
    laptop: options.laptop,
    now: start,
    offset: clock.offset(start),
    online: out.online(),
    places: [HOME],
    text: {},
    bad: {},
    sheet: null,
    toast: null,
    first: null,
    lesson: { view: null, result_of: null, result_question: null, main_open: false, earlier_open: false, waited: null, sitting: 0 },
    break_asked: false,
    quick: null,
    practise: null,
    chat: null,
    paste: null,
    version: 'newest',
    older: { entries: [], months: [], wanted: null, failed: false },
    trial: null,
    replies: [],
    add: null,
    checking: false,
    keeps_storage: null,
    version_name: options.version,
    licences: null,
  };
  let cached: View | null = null;
  const listeners = new Set<() => void>();
  /** The session whose changes are taken over */
  let followed: { session: Session; stop: () => void } | null = null;
  /** A lesson was shown, and its part wasn't closed since */
  let open_part = false;
  let take_back: (() => Promise<unknown>) | null = null;
  let toast_until = 0;
  let touched_at: number | null = null;
  /** The moment of the last new answer */
  let answered_at: number | null = null;
  /** No model can answer because one is busy: its pause ends at this moment */
  let busy_until: number | null = null;
  let licences_asked = false;

  // ---- the state

  function set(more: Partial<UiState>): void {
    ui = { ...ui, ...more };
    cached = null;
    for (const listener of listeners) listener();
  }

  function setLesson(more: Partial<UiState['lesson']>): void {
    set({ lesson: { ...ui.lesson, ...more } });
  }

  const here = (): Place => ui.places.at(-1) ?? HOME;

  // ---- messages

  function say(words: string, back_again: (() => Promise<unknown>) | null = null): void {
    take_back = back_again;
    toast_until = clock.now() + TOAST;
    set({ toast: { words, undo: back_again !== null } });
  }

  function clearToast(): void {
    take_back = null;
    if (ui.toast !== null) set({ toast: null });
  }

  function trouble(code: ErrorCode): void {
    say(errorText(code));
  }

  function fail(error: unknown): void {
    trouble(toAppError(error).code);
  }

  /** After an action on a lesson: its error is said, unless the page shows it */
  function report(session: Session): void {
    const error = unshown(session);
    if (error !== null && session.view().phase !== 'not saved') trouble(error);
  }

  // ---- pages

  function touched(): void {
    if (!AWAKE_PAGES.has(here().page)) return;
    out.awake(true);
    touched_at = clock.now();
  }

  /** The part is closed, so Now and Topics know of it. The lesson can go on afterwards */
  function closePart(): void {
    if (!open_part || followed === null) return;
    open_part = false;
    const { session } = followed;
    session
      .leave()
      .then(() => {
        report(session);
      })
      .catch(fail);
  }

  /** What a page begins with */
  function beginning(to: Place): Partial<UiState> {
    switch (to.page) {
      case 'practise': {
        const { knowledge, today } = app.state();
        return { practise: { cards: cards(knowledge.list, knowledge.states, today, to.topic), at: 0, shown: 'question' } };
      }
      case 'add model':
      case 'service':
        return { add: null };
      case 'compare':
        return { version: 'newest' };
      case 'first replies':
        return { replies: [] };
      default:
        return {};
    }
  }

  async function readReplies(model: string): Promise<void> {
    const held: Record<string, UiState['replies']> = (await app.deps.store.get('first_replies')) ?? {};
    const at = here();
    if (at.page !== 'first replies' || at.model !== model) return;
    set({ replies: Object.hasOwn(held, model) ? (held[model] ?? []) : [] });
  }

  async function readLicences(): Promise<void> {
    licences_asked = true;
    try {
      set({ licences: await out.licences() });
    } catch (error) {
      licences_asked = false;
      throw error;
    }
  }

  async function keepStorage(): Promise<void> {
    set({ keeps_storage: await out.keepStorage() });
  }

  function entered(to: Place): void {
    out.secure(to.page === 'keys' || to.page === 'service');
    if (AWAKE_PAGES.has(to.page)) touched();
    else {
      touched_at = null;
      out.awake(false);
    }
    if (isLessonPage(to)) open_part = true;
    else {
      out.speak(null);
      if (CLOSING.has(to.page)) closePart();
    }
    if (to.page === 'paste' && ui.paste === null) carry({ do: 'paste notes' }).catch(fail);
    if (to.page === 'first replies') readReplies(to.model).catch(fail);
    if (to.page === 'licences' && !licences_asked) readLicences().catch(fail);
    if (to.page === 'connection' && options.laptop) keepStorage().catch(fail);
  }

  /** Shows the last page of this way. What was typed, the sheet and the message are gone */
  function goTo(places: Place[], more: Partial<UiState> = {}): void {
    const to = places.at(-1) ?? HOME;
    take_back = null;
    set({ places, text: {}, bad: {}, sheet: null, toast: null, ...beginning(to), ...more });
    entered(to);
  }

  function show(to: Place, more: Partial<UiState> = {}): void {
    goTo(wayTo(ui.places, to), more);
  }

  function replace(to: Place, more: Partial<UiState> = {}): void {
    const under = ui.places.slice(0, -1);
    goTo(wayTo(under.length === 0 ? [HOME] : under, to), more);
  }

  function home(): void {
    goTo([HOME], { quick: null, practise: null, chat: null, paste: null });
  }

  function back(): void {
    if (ui.sheet !== null) {
      set({ sheet: null });
      return;
    }
    const at = here();
    if (at.page === 'now') {
      out.minimize();
      return;
    }
    if (at.page === 'share') app.dropShared();
    if (at.page === 'break') followed?.session.goOn();
    if (at.page === 'lesson' || at.page === 'quick' || at.page === 'ask' || at.page === 'quick end') {
      home();
      return;
    }
    const before = ui.places.at(-2);
    if (before !== undefined && before.page !== 'now') {
      goTo(ui.places.slice(0, -1));
      return;
    }
    const parent = PARENTS[at.page];
    if (parent === undefined) home();
    else show(parent);
  }

  // ---- following the lesson

  /** The time of this sitting, now that there is a new answer */
  function sittingNow(): number {
    const now = clock.now();
    const gap = answered_at === null ? null : now - answered_at;
    answered_at = now;
    const { sitting } = ui.lesson;
    if (gap === null) return sitting;
    if (gap > SITTING_MS) return 0;
    return gap <= GAP_MS ? sitting + gap : sitting;
  }

  /** A pause that is over isn't in the state any more, so its end is kept while it is */
  function noteBusy(): void {
    if (ui.lesson.view?.phase !== 'no model') {
      busy_until = null;
      return;
    }
    const now = clock.now();
    if (busy_until !== null && busy_until <= now) return;
    const ends = Object.values(app.state().models).flatMap(({ pause }) =>
      pause?.why === 'busy' && pause.until !== null && pause.until > now ? [pause.until] : [],
    );
    if (ends.length > 0) busy_until = Math.min(...ends);
  }

  function offerSkipBack(session: Session, { code, topic }: LessonView, n: number): void {
    say(t('lesson.skipped'), async () => {
      await session.leave();
      const error = unshown(session);
      if (error !== null) throw new AppError(error);
      await app.forget(code, n);
      await openLesson(topic, 'lesson', 'lesson', true);
    });
  }

  function heard(session: Session): void {
    if (followed?.session !== session) return;
    const view = session.view();
    const before = ui.lesson.view;
    const last = view.turns.at(-1);
    const added =
      before !== null && last !== undefined && (before.code !== view.code || last.n > (before.turns.at(-1)?.n ?? 0));
    if (!added) {
      set({ now: clock.now(), lesson: { ...ui.lesson, view } });
      return;
    }
    const same = before.code === view.code;
    const over = same && (last.result === 'right' || last.result === 'said back');
    const at = here();
    set({
      now: clock.now(),
      // The session has emptied its box with this answer
      ...(isLessonPage(at) ? { text: without(ui.text, 'answer') } : {}),
      lesson: {
        ...ui.lesson,
        view,
        sitting: sittingNow(),
        ...(over ? { result_of: last.run, result_question: questionOn(before), main_open: false, earlier_open: false } : {}),
      },
    });
    if (same && app.state().settings['aloud'] === true && isLessonPage(at)) {
      const words = spoken(last.reply);
      if (words !== '') out.speak(words);
    }
    if (last.result === 'skipped') offerSkipBack(session, view, last.n);
  }

  function follow(session: Session): void {
    if (followed?.session === session) {
      setLesson({ view: session.view() });
      return;
    }
    followed?.stop();
    const stop = session.subscribe(() => {
      heard(session);
    });
    followed = { session, stop };
    busy_until = null;
    setLesson({ view: session.view(), result_of: null, result_question: null, main_open: false, earlier_open: false, waited: null });
  }

  // ---- the lesson

  async function openLesson(
    topic: string,
    how: 'lesson' | 'one question',
    page: 'lesson' | 'quick',
    anew = false,
    more: Partial<UiState> = {},
  ): Promise<void> {
    const next = await app.lesson(topic, how, anew);
    follow(next);
    // Read after the waiting, because more may have been typed
    const typed = here().page === 'now' ? ui.text.answer : undefined;
    if (typed !== undefined) next.type(typed);
    const to: Place = page === 'quick' ? { page: 'quick' } : { page: 'lesson', topic };
    goTo([HOME, to], { ...(typed === undefined ? {} : { text: { answer: typed } }), ...more });
    // Not before the lesson is shown: what is typed on Now until then would be lost
    await next.lookAgain();
  }

  async function quickCheck(topics: string[]): Promise<void> {
    const [first] = topics;
    if (first === undefined) return;
    await openLesson(first, 'one question', 'quick', false, { quick: { topics, at: 0 } });
  }

  async function inLesson(work: (session: Session) => Promise<void>): Promise<void> {
    if (followed === null) return;
    const { session } = followed;
    await work(session);
    report(session);
  }

  async function send(): Promise<void> {
    const at = here();
    if (at.page === 'ask') {
      const question = ui.text.answer ?? '';
      if (question.trim() === '') return;
      out.speak(null);
      const next = await app.askBox(question);
      follow(next);
      goTo([HOME, { page: 'lesson', topic: next.view().topic }]);
      report(next);
      return;
    }
    if (!isLessonPage(at) || followed === null) return;
    const view = followed.session.view();
    // What the box shows, also when nothing was typed since it came back
    const text = ui.text.answer ?? (view.phase === 'not saved' ? (view.waiting ?? view.typed) : view.typed);
    if (text.trim() === '') return;
    out.speak(null);
    set({ text: without(ui.text, 'answer'), toast: null });
    if (!options.laptop) out.closeKeyboard();
    await inLesson((session) => session.send(text));
  }

  async function goFurther(what: 'next' | 'finish'): Promise<void> {
    const at = here();
    if (!isLessonPage(at) || followed === null) {
      if (what === 'finish') home();
      return;
    }
    const view = followed.session.view();
    const { quick } = ui;
    if (at.page === 'quick' && quick !== null && view.phase === 'done') {
      const next = quick.at + 1;
      const topic = quick.topics[next];
      if (topic === undefined) replace({ page: 'quick end' });
      else await openLesson(topic, 'one question', 'quick', false, { quick: { topics: quick.topics, at: next } });
      return;
    }
    setLesson({ result_of: null, result_question: null });
    if (view.phase === 'done') replace({ page: 'break', topic: view.topic }, { break_asked: false });
    else if (view.break_due && app.state().settings['breaks'] !== false) {
      show({ page: 'break', topic: view.topic }, { break_asked: true });
    }
  }

  async function mark(session: Session, n: number, wrong: boolean): Promise<void> {
    await session.seemsWrong(n, wrong);
    const turn = session.view().turns.find((one) => one.n === n);
    if (turn?.seems_wrong !== wrong) throw new AppError(unshown(session) ?? 'BUG');
  }

  async function seemsWrong(): Promise<void> {
    set({ sheet: null });
    if (followed === null) return;
    const { session } = followed;
    const n = session.view().turns.at(-1)?.n;
    if (n === undefined) return;
    await session.seemsWrong(n, true);
    const { code, turns } = session.view();
    if (turns.find((one) => one.n === n)?.seems_wrong === true) {
      say(t('lesson.marked'), () => mark(session, n, false));
      return;
    }
    const problem = unshown(session);
    if (problem !== null) throw new AppError(problem);
    // Its part is closed, and a closed part never changes
    const late = await app.markLate(code, n);
    say(t('lesson.marked'), () => app.undo(late));
  }

  async function keepAsTopic(): Promise<void> {
    if (followed === null) return;
    const { topic, title } = followed.session.view();
    if (app.state().knowledge.list.order.includes(topic)) return;
    const now = { title: title.slice(0, MAX_TOPIC_TITLE).toWellFormed(), note: '', before: null };
    const code = await app.change({ do: 'add', topic, now });
    say(t('ask.kept'), () => app.undo(code));
  }

  // ---- the break

  function waysOn(): void {
    set({ break_asked: true, text: without(ui.text, 'answer') });
  }

  async function saveSentences(): Promise<void> {
    const text = ui.text.answer ?? '';
    if (followed === null || text.trim() === '') return;
    const { session } = followed;
    await session.sayTopicBack(text);
    const { error, phase, turns } = session.view();
    if (error !== null || phase === 'not saved') {
      trouble(error ?? 'BUG');
      return;
    }
    // A second tap comes back at once, while the first one is still saving
    if (!turns.some((one) => one.question === 'topic')) return;
    waysOn();
    say(t('break.saved'));
  }

  // ---- models

  async function put(changed: Model, more: Partial<Pick<ModelSettings, 'teach' | 'check'>> = {}): Promise<void> {
    const at = await stamp(app.deps);
    await app.saveModels({ ...changeModel(app.state().knowledge.settings, changed, at), ...more });
  }

  function modelSheet(): void {
    const used = followed?.session.view().model ?? null;
    if (used !== null) {
      set({ sheet: { is: 'model', model: used.name, level: used.thinking, for: used.for_one_reply ? 'next' : 'lesson' } });
      return;
    }
    const { knowledge, models } = app.state();
    const { teach, models: all } = knowledge.settings;
    const first = teach
      .flatMap((name) => all.filter((one) => one.name === name))
      .find((one) => models[one.name]?.key === 'ok');
    set({ sheet: { is: 'model', model: first?.name ?? '', level: first?.thinking ?? 'low', for: 'lesson' } });
  }

  async function useModel(): Promise<void> {
    const { sheet } = ui;
    if (sheet?.is !== 'model') return;
    set({ sheet: null });
    if (sheet.for === 'always') {
      const { models, teach } = app.state().knowledge.settings;
      const model = models.find((one) => one.name === sheet.model);
      if (model !== undefined) {
        await put({ ...model, thinking: sheet.level }, { teach: [model.name, ...teach.filter((name) => name !== model.name)] });
      }
    }
    await inLesson((session) => session.choose(sheet.model, sheet.level, sheet.for === 'next' ? 'next reply' : 'this lesson'));
  }

  // ---- taps

  function typeIn(field: FieldName, text: string): void {
    const at = here();
    const { add } = ui;
    // A test question that is finished was asked with what stood in the form before
    const stale = (at.page === 'add model' || at.page === 'service') && add !== null && add.asked !== null && !('since' in add.asked);
    set({
      text: { ...ui.text, [field]: text },
      bad: without(ui.bad, field),
      ...(stale ? { add: { ...add, asked: null } } : {}),
    });
    if (field === 'answer' && isLessonPage(at)) followed?.session.type(text);
  }

  async function carry(what: Act): Promise<void> {
    switch (what.do) {
      case 'go':
        show(what.to);
        return;
      case 'back':
        back();
        return;
      case 'close':
        set({ sheet: null });
        return;
      case 'menu':
        set({ sheet: { is: 'menu' } });
        return;
      case 'type':
        typeIn(what.field, what.text);
        return;
      case 'see':
        return;
      case 'undo': {
        const undo = take_back;
        clearToast();
        if (undo !== null) await undo();
        return;
      }
      case 'open lesson':
        if (what.how === 'one question') await quickCheck([what.topic]);
        else await openLesson(what.topic, 'lesson', 'lesson');
        return;
      case 'quick check':
        await quickCheck(app.state().quick_check.slice(0, QUICK_TOPICS));
        return;
      case 'first place':
        set({ first: what.topic, text: without(ui.text, 'answer') });
        return;
      case 'three others':
        await app.threeOthers();
        set({ first: null, text: without(ui.text, 'answer') });
        return;
      case 'send':
        await send();
        return;
      case 'hint':
        await inLesson((session) => session.hint());
        return;
      case 'explain':
        await inLesson((session) => session.explain());
        return;
      case 'skip':
        await inLesson((session) => session.skip());
        return;
      case 'next':
      case 'finish':
        await goFurther(what.do);
        return;
      case 'more':
        await inLesson((session) => {
          const going = session.more();
          setLesson({ result_of: null, result_question: null });
          return going;
        });
        return;
      case 'ask again':
        await inLesson((session) => session.askAgain());
        return;
      case 'agree':
        await inLesson((session) => session.agree(what.yes));
        return;
      case 'keep waiting':
        set({ now: clock.now(), lesson: { ...ui.lesson, waited: clock.now() } });
        return;
      case 'earlier':
        setLesson({ earlier_open: what.open });
        return;
      case 'fold':
        setLesson({ main_open: what.open });
        return;
      case 'seems wrong':
        await seemsWrong();
        return;
      case 'copy answer': {
        const view = followed?.session.view();
        if (view !== undefined) await out.copy(ui.text.answer ?? view.waiting ?? view.typed);
        return;
      }
      case 'model sheet':
        modelSheet();
        return;
      case 'pick model':
        if (ui.sheet?.is === 'model') set({ sheet: { ...ui.sheet, model: what.model, level: what.level } });
        return;
      case 'pick for':
        if (ui.sheet?.is === 'model') set({ sheet: { ...ui.sheet, for: what.for } });
        return;
      case 'use model':
        await useModel();
        return;
      case 'keep as topic':
        await keepAsTopic();
        return;
      case 'replace key':
        show({ page: 'keys', only: what.key });
        return;
      case 'save my sentences':
        await saveSentences();
        return;
      case 'not now':
        waysOn();
        return;
      case 'stop here':
        followed?.session.goOn();
        home();
        return;
      default:
        if (!(await learn(what))) await settings(what);
    }
  }

  async function act(what: Act): Promise<void> {
    try {
      if (what.do !== 'type' && what.do !== 'undo') clearToast();
      await carry(what);
    } catch (error) {
      set({ checking: false });
      fail(error);
    }
  }

  // ---- what happens by itself

  function appChanged(): void {
    const { ready, shared, wants, suggestions } = app.state();
    noteBusy();
    if (ready && shared !== null && here().page !== 'share') {
      show({ page: 'share' });
      return;
    }
    if (ready && wants === 'ask') {
      app.dropWants();
      show({ page: 'ask' });
      return;
    }
    if (ready && wants === 'carry-on') {
      app.dropWants();
      const [first] = suggestions;
      if (first !== undefined) openLesson(first.topic, 'lesson', 'lesson').catch(fail);
    }
    set({ now: clock.now() });
  }

  function tick(): void {
    const now = clock.now();
    if (touched_at !== null && now - touched_at >= AWAKE) {
      touched_at = null;
      out.awake(false);
    }
    if (ui.toast !== null && now >= toast_until) clearToast();
    const phase = isLessonPage(here()) ? ui.lesson.view?.phase : undefined;
    const asked = ui.add?.asked ?? null;
    const waited_for =
      phase === 'thinking' || phase === 'no model' || ui.trial?.running === true || (asked !== null && 'since' in asked);
    if (waited_for) set({ now });
    if (phase !== 'no model') return;
    noteBusy();
    if (busy_until !== null && busy_until <= now) {
      busy_until = null;
      inLesson((session) => session.askAgain()).catch(fail);
    }
  }

  function changed(): void {
    const now = clock.now();
    set({ look: out.look(), online: out.online(), now, offset: clock.offset(now) });
  }

  const inner: Inner = {
    app,
    clock,
    out,
    laptop: options.laptop,
    state: () => app.state(),
    ui: () => ui,
    here,
    set,
    say,
    show,
    replace,
    back,
    put,
    home,
    run: carry,
  };
  const learn = learnActs(inner);
  const settings = settingsActs(inner);

  out.secure(false);
  app.subscribe(appChanged);

  return {
    view: () => {
      cached ??= viewOf(app.state(), ui);
      return cached;
    },
    ui: () => ui,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    act,
    back,
    tick,
    touched,
    changed,
    trouble,
  };
}

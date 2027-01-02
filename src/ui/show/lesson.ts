import type { AppState } from '../../app/app.ts';
import type { LessonView, ShownTurn } from '../../app/session.ts';
import { readDrawing } from '../../core/drawing.ts';
import { HINT } from '../../core/lesson.ts';
import { cleanText, MAX_ANSWER, quotedFrom, splitQuestion } from '../../core/text.ts';
import type { Model, Result } from '../../core/types.ts';
import { act, btn, choices, mine, notice, reply, says, topBack, turn, waiting } from '../blocks.ts';
import type { Action, Box, Button, Foot, LessonScreen, Notice, PageView, Said, Turn } from '../blocks.ts';
import { date, exact, rough, seconds, stoppedAt } from '../format.ts';
import type { UiState } from '../state.ts';
import { t } from '../t.ts';
import { freeAgain, keyAct, levelName, markOf, place } from './words.ts';

const DRAW = 'draw: ';
const SHOWN_TURNS = 2;
const LONG_WAIT_MS = 20_000;
const BUSY_MS = 120_000;
const HOUR_MS = 3_600_000;
const FEW_LEFT = 200;
/** After these the words that the tutor quotes are underlined */
const QUOTING: ReadonlySet<Result | null> = new Set<Result | null>(['right', 'not yet', 'unclear']);
/** A reply after these is worth reading */
const WORTH_READING: ReadonlySet<Result | null> = new Set<Result | null>(['right', 'said back', 'question', 'objection']);

/** The explanation and its drawing: the last line is "draw: a -> b" when there is one */
export function explained(text: string): Said[] {
  const lines = text.split('\n');
  const at = lines.findLastIndex((line) => line.startsWith(DRAW));
  const words = (at === -1 ? text : lines.slice(0, at).join('\n')).trim();
  const drawing = at === -1 ? null : readDrawing((lines[at] ?? '').slice(DRAW.length));
  const said: Said[] = [{ is: 'name', words: t('lesson.works') }, reply(words, true)];
  if (drawing !== null) {
    const { boxes, arrows } = drawing;
    said.push({ is: 'drawing', pairs: arrows.map(([from, to]): [string, string] => [boxes[from] ?? '', boxes[to] ?? '']) });
  }
  return said;
}
/** on_table: the question that stands below in large letters. Where the reply ends with it, it is left out here */
export function shownTurn(one: ShownTurn, on_table: string): Turn {
  const quoted = QUOTING.has(one.result) ? quotedFrom(one.reply, one.said) : null;
  const kids: Said[] = one.said === '' ? [] : [mine(one.said, quoted ?? undefined)];
  if (one.result === 'explained') {
    kids.push(...explained(one.reply));
  } else {
    const split = splitQuestion(one.reply);
    const words = on_table !== '' && split.question === on_table ? split.before : one.reply;
    if (words !== '') kids.push(reply(words, WORTH_READING.has(one.result) ? true : undefined));
  }
  if (one.other_model !== null) kids.push(reply(t('models.answered', { model: one.other_model })));
  return turn(...kids);
}

/** A question of their own that isn't on the list. The other chat app and practice don't know such a topic */
function isAsked(s: AppState, v: LessonView): boolean {
  return v.topic.startsWith('new-') && !s.knowledge.list.order.includes(v.topic);
}

/** How many letters would go out: the session takes blanks at both ends away */
function letters(value: string): number {
  return cleanText(value).trim().length;
}

function tooLong(over: number): string {
  return over === 1 ? t('one.over') : t('lesson.tooLong', { n: over });
}

/** The one line under the answer box, or nothing */
function noteOf(u: UiState, v: LessonView, value: string): Pick<Box, 'note' | 'calm'> {
  const left = MAX_ANSWER - letters(value);
  if (left < 0) return { note: tooLong(-left) };
  if (left <= FEW_LEFT) return { note: left === 1 ? t('one.left') : t('lesson.left', { n: left }), calm: true };
  if (v.came_back === 'typed' && u.text.answer === undefined && v.phase !== 'not saved') return { note: t('lesson.restored'), calm: true };
  if (v.model?.for_one_reply === true) {
    return { note: t('lesson.nextReply', { model: v.model.name, level: levelName(v.model.thinking) }), calm: true };
  }
  return {};
}

function leftOfBox(v: LessonView, asked: boolean, empty_box: boolean): Action | null {
  const skip = v.can.skip ? act(t('lesson.skip'), { do: 'skip' }) : null;
  if (asked) return skip ?? act(t('ask.keep'), { do: 'keep as topic' });
  if (v.saying_back) return null;
  if (skip !== null) return skip;
  if (v.can.hint) {
    if (!empty_box) return act(t('lesson.hint'), { do: 'hint' });
    return act(t('lesson.hint'), { do: 'hint' }, t('practise.shakyWhy'), { title: t('lesson.hintEffect') });
  }
  return v.can.explain ? act(t('lesson.explain'), { do: 'explain' }) : null;
}

/** One field for each question, whatever becomes of its answer, so that the keyboard stays */
const boxKey = (v: LessonView): string => `answer ${v.topic} ${String(v.run)} ${String(v.turns.length)}`;

function answerBox(u: UiState, v: LessonView, asked: boolean, key: string, value: string, left = leftOfBox(v, asked, value.trim() === '')): Box {
  const empty_box = value.trim() === '';
  return {
    is: 'box',
    key,
    field: 'answer',
    value,
    place: v.saying_back ? t('lesson.sayBackHere') : t('now.answer'),
    ...(left === null ? {} : { left }),
    ...(empty_box ? {} : { right: btn(t('lesson.check'), { do: 'send' }, letters(value) > MAX_ANSWER ? { off: true } : {}) }),
    ...noteOf(u, v, value),
  };
}

function thinking(u: UiState, v: LessonView): Foot {
  const since = v.since ?? u.now;
  const n = Math.max(0, Math.floor((u.now - since) / 1000));
  const long = u.now - Math.max(since, u.lesson.waited ?? since) >= LONG_WAIT_MS;
  const now = long ? t('lesson.thinkingLong', { n }) : t('lesson.thinking', { n });
  // came_back stays until the next answer goes out, so their answer has to be waiting still
  const words = v.came_back === 'waiting' && v.waiting !== null ? `${t('lesson.again')} ${now}` : now;
  if (!long) return waiting(words);
  return waiting(words, act(t('lesson.wait'), { do: 'keep waiting' }), act(t('lesson.change'), { do: 'model sheet' }));
}

function practiseInstead(topic: string): Action {
  return act(t('lesson.practiseInstead'), { do: 'go', to: { page: 'practise', topic } });
}

/** The answer box where nobody can answer now. Once its text is saved as an answer, `instead` takes the place of Check my answer */
function openBox(u: UiState, v: LessonView, note: string | null, left: Action | null, instead: Button | null): Box {
  const value = u.text.answer ?? v.typed;
  const text = cleanText(value).trim();
  const { right, ...box } = answerBox(u, v, false, boxKey(v), value, left);
  const button = text === '' || text === v.waiting ? instead : right;
  return {
    ...box,
    ...(button === null || button === undefined ? {} : { right: button }),
    // How many letters are left is more urgent
    ...(note === null || letters(value) >= MAX_ANSWER - FEW_LEFT ? {} : { note, calm: true }),
  };
}

function offline(s: AppState, u: UiState, v: LessonView): Foot {
  const asked = isAsked(s, v);
  if (v.can.send) {
    const first = asked && [...v.before, ...v.turns].every((one) => one.reply === '');
    const saved = v.waiting !== null && cleanText(u.text.answer ?? v.typed).trim() === v.waiting;
    const note = !saved ? t('lesson.offline') : first ? t('ask.offline') : t('lesson.saved');
    return openBox(u, v, note, asked ? null : practiseInstead(v.topic), null);
  }
  if (asked && [...v.before, ...v.turns].every((one) => one.reply === '')) return waiting(t('ask.offline'));
  const words = v.waiting === null ? t('notice.offline') : t('lesson.saved');
  return waiting(words, ...(asked ? [] : [practiseInstead(v.topic)]));
}

function askAgain(u: UiState, v: LessonView): { notice: Notice; foot: Foot } {
  const words =
    v.error === 'AI_TIMEOUT'
      ? t('lesson.gaveUp')
      : v.error === 'AI_CUT_OFF' || v.error === 'AI_EMPTY' || v.error === 'AI_REFUSED'
        ? t('lesson.cutOff')
        : t('lesson.three');
  return {
    notice: notice(words),
    foot: openBox(u, v, null, act(t('lesson.change'), { do: 'model sheet' }), btn(t('lesson.askAgain'), { do: 'ask again' })),
  };
}

/** The free model that the question about money names: the first that is paused, else the first */
function freeModel(s: AppState): Model | undefined {
  const { teach, models } = s.knowledge.settings;
  const free = teach
    .flatMap((name) => models.filter((model) => model.name === name))
    .filter((model) => model.removed !== true && model.mark === 'free' && s.models[model.name]?.key === 'ok');
  return free.find((model) => s.models[model.name]?.pause !== null) ?? free[0];
}

function askFirst(s: AppState, v: LessonView, paid: NonNullable<LessonView['ask_first']>): { notice?: Notice; foot: Foot } {
  const free = freeModel(s);
  const other = isAsked(s, v)
    ? act(t('lesson.change'), { do: 'model sheet' })
    : act(t('lesson.otherApp'), { do: 'other app', topic: v.topic });
  return {
    ...(free === undefined ? {} : { notice: notice(t('lesson.paid', { free: free.name, paid: paid.name, cost: exact(paid.inr) })) }),
    foot: choices(btn(t('lesson.paidYes', { paid: paid.name }), { do: 'agree', yes: true }), other),
  };
}

/** Why nobody can answer, for the cases that no clock ends */
function whyNobody(s: AppState): string {
  const now = s.knowledge.settings.teach.map((name) => s.models[name]).filter((one) => one !== undefined);
  if (now.some((one) => one.key === 'unreadable')) return t('notice.keys');
  const able = now.filter((one) => one.key === 'ok');
  if (able.length === 0) return t('lesson.noKey');
  return able.every((one) => one.pause?.why === 'key') ? t('lesson.badKey') : t('lesson.nobody');
}

function noModel(s: AppState, u: UiState, v: LessonView): { notice?: Notice; foot: Foot } {
  const change = act(t('lesson.change'), { do: 'model sheet' });
  const back = freeAgain(s, u);
  const pause = back === null ? null : (s.models[back.model]?.pause ?? null);
  if (back !== null && pause?.why === 'busy' && pause.until !== null && pause.until - u.now <= BUSY_MS) {
    const busy = t('lesson.busy', { model: back.model, n: seconds(pause.until - u.now) });
    return { foot: v.can.send ? openBox(u, v, busy, change, null) : waiting(busy, change) };
  }
  const words =
    v.error === 'LIMIT_REACHED' || s.money.state === 'reached'
      ? t('lesson.limit', { sum: rough(s.money.limit_inr) })
      : back === null
        ? whyNobody(s)
        : t('lesson.none', back);
  const [button, beside] = isAsked(s, v)
    ? [btn(t('lesson.askAgain'), { do: 'ask again' }), change]
    : [btn(t('lesson.otherApp'), { do: 'other app', topic: v.topic }), practiseInstead(v.topic)];
  // Under the box, because a notice above it would push it away from the finger
  if (v.can.send) return { foot: openBox(u, v, words, beside, button) };
  return { notice: notice(words), foot: choices(button, beside) };
}

function finishing(v: LessonView): Foot {
  return choices(btn(t('lesson.finish'), { do: 'finish' }), ...(v.can.more ? [act(t('lesson.more'), { do: 'more' })] : []));
}

/** What the app did by itself */
function byItself(s: AppState, what: NonNullable<LessonView['notice']>): Notice {
  if (what.kind === 'lower level') return notice(t('lesson.level', { model: what.name, level: levelName(what.thinking) }));
  const names = { old: what.old, new: what.name };
  if (!what.key) return notice(t('lesson.tookOver', names));
  return notice(t('lesson.keyRefused', names), act(t('lesson.replaceKey'), keyAct(s, s.knowledge.settings.models.find((one) => one.name === what.old)?.service)));
}

/** What stands at the bottom, and the notice above it */
export function bottom(s: AppState, u: UiState, v: LessonView): { foot: Foot; notice?: Notice } {
  // The order of the two fields is the order in which each phase shows them
  switch (v.phase) {
    case 'thinking':
      return { foot: thinking(u, v) };
    case 'offline':
      return { foot: offline(s, u, v) };
    case 'ask again':
      return askAgain(u, v);
    case 'not saved':
      return {
        notice: notice(t('lesson.notSaved'), act(t('do.copy'), { do: 'copy answer' })),
        foot: answerBox(u, v, isAsked(s, v), 'not saved', u.text.answer ?? v.waiting ?? v.typed),
      };
    case 'ask first':
      return v.ask_first === null ? noModel(s, u, v) : askFirst(s, v, v.ask_first);
    case 'no model':
      return noModel(s, u, v);
    case 'done':
      return { foot: finishing(v) };
    case 'answer':
    case 'say back': {
      const box = answerBox(u, v, isAsked(s, v), boxKey(v), u.text.answer ?? v.typed);
      return {
        foot: u.online || box.note !== undefined ? box : { ...box, note: t('lesson.offline'), calm: true },
        ...(v.notice === null ? {} : { notice: byItself(s, v.notice) }),
      };
    }
  }
}

/** The last two are shown. The older ones hide behind one line */
function folded(u: UiState, turns: readonly Turn[]): (Turn | Said)[] {
  const older = turns.length - SHOWN_TURNS;
  if (older <= 0) return [...turns];
  if (u.lesson.earlier_open) return [act(t('lesson.earlierHide'), { do: 'earlier', open: false }), ...turns];
  const label = older === 1 ? t('lesson.earlierOne') : t('lesson.earlier', { n: older });
  return [act(label, { do: 'earlier', open: true }), ...turns.slice(-SHOWN_TURNS)];
}

/** A lesson, a quick check, or the short lesson after Ask something else */
export function lessonView(s: AppState, u: UiState, v: LessonView): LessonScreen {
  /** The number of the question whose result still stands there, or null */
  const result = u.lesson.result_of;
  const run = result ?? v.run;
  const answers = result === null ? [...v.before, ...v.turns.filter((one) => one.run === run)] : v.turns.filter((one) => one.run === run);
  const last = answers.at(-1);
  /** What stands there in large letters. An explanation that is to be said back never does */
  const on_table = result === null && !v.saying_back ? v.on_table : '';

  const shown = answers.map((one) => shownTurn(one, one === last ? on_table : ''));
  // While it stands in the box, it doesn't stand here as well
  if (result === null && v.phase !== 'not saved' && !v.can.send && v.waiting !== null && v.waiting !== '') shown.push(turn(mine(v.waiting)));
  const turns = folded(u, shown);

  // A part ended with this result if its name is told and the lesson has moved on to another part
  const about = result === null ? null : (last?.about ?? null);
  const index = about === null ? -1 : v.parts.findIndex((part) => part.name === about);
  const ended = index === v.part ? undefined : v.parts[index];
  if (ended !== undefined) {
    const words = t(markOf(ended) === 'f' ? 'lesson.partDone' : 'lesson.partDoneHelp', { part: ended.name });
    const back = ended.due === null ? [] : [reply(t('lesson.comesBack', { date: date(ended.due, s.today) }))];
    turns.push(turn({ is: 'name', words, arrive: true }, ...back));
  }

  const part = ended === undefined ? v.part : index;
  const title =
    place(u).page === 'quick' && u.quick !== null
      ? t('quick.of', { n: u.quick.at + 1, all: u.quick.topics.length })
      : isAsked(s, v)
        ? t('ask.title')
        : part === null
          ? v.title
          : t('lesson.part', { n: part + 1, all: v.parts.length });

  const hint = on_table.startsWith(HINT);
  const question = hint ? on_table.slice(HINT.length) : on_table;
  const kind = hint ? t('lesson.hintSays') : v.kind === 'then' && question === v.question ? t('lesson.changed') : null;
  const prepared = v.on_table !== '' && v.question !== v.on_table ? v.question : null;
  const main = result === null ? prepared : ended === undefined ? u.lesson.result_question : null;

  /** When they stopped, if that was long ago and nothing was answered since */
  const stopped =
    result === null && v.began_at === null && v.waiting === null && v.stopped_at !== null && u.now - v.stopped_at > HOUR_MS
      ? v.stopped_at
      : null;
  // A topic without parts has one state for the whole of it in v.parts, and that is no part
  const without = isAsked(s, v) || s.knowledge.list.topics[v.topic]?.parts.length === 0;
  const marks = without ? '' : v.parts.map(markOf).join('');
  const next = ended === undefined ? t('lesson.next') : t('lesson.nextPart');
  const below =
    result === null ? bottom(s, u, v) : { foot: v.phase === 'done' ? finishing(v) : choices(btn(next, { do: 'next' })) };

  return {
    is: 'lesson',
    id: 'lesson',
    key: `lesson ${v.topic} ${String(run)}`,
    title,
    ...(marks === '' ? {} : { parts: marks }),
    main_open: u.lesson.main_open,
    ...(main === null ? {} : { main }),
    ...(question === '' ? {} : { question }),
    ...(question === '' || kind === null ? {} : { kind }),
    ...(result === null && v.saying_back ? { say: t('lesson.sayBack') } : {}),
    ...(stopped === null ? {} : { head: says(t('lesson.resumeHours', { when: stoppedAt(stopped, u.now, u.offset) })) }),
    turns,
    menu: { do: 'menu' },
    ...below,
  };
}
/** Ask something else: the empty box, and the question that waits for signal */
export function askView(u: UiState): PageView {
  const value = u.text.answer ?? '';
  const over = letters(value) - MAX_ANSWER;
  return {
    is: 'page',
    id: 'ask',
    key: 'ask',
    top: topBack(t('ask.title')),
    body: [],
    foot: {
      is: 'box',
      key: 'ask',
      field: 'answer',
      value,
      place: t('ask.box'),
      ...(value.trim() === '' ? {} : { right: btn(t('ask.send'), { do: 'send' }, over > 0 ? { off: true } : {}) }),
      ...(over > 0 ? { note: tooLong(over) } : {}),
    },
  };
}

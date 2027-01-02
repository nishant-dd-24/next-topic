import type { AppState, ModelNow } from '../../app/app.ts';
import type { Known } from '../../app/pages.ts';
import { openLesson } from '../../core/lesson.ts';
import { presentName } from '../../core/list.ts';
import type { ListedTopic } from '../../core/list.ts';
import { dayOf, daysBetween, momentOf } from '../../core/time.ts';
import type { Day, Level, Model, PartState, Result, TopicState, Turn } from '../../core/types.ts';
import type { Act, Marks } from '../blocks.ts';
import { comesBack, date, dayName, exact, LEVELS, seconds } from '../format.ts';
import type { UiState } from '../state.ts';
import { t } from '../t.ts';
import { MEASURED } from './known.ts';

/** From this many own replies on a level, they count before what was measured at the start */
const OWN_REPLIES = 10;
/** A last turn with one of these results is an answer of theirs */
const ANSWERED: ReadonlySet<Result> = new Set<Result>(['right', 'not yet', 'explained', 'unclear', 'said back']);

function listedTopic(s: AppState, id: string): ListedTopic | undefined {
  const { topics } = s.knowledge.list;
  return Object.hasOwn(topics, id) ? topics[id] : undefined;
}

function stateOf(s: AppState, id: string): TopicState | undefined {
  const { states } = s.knowledge;
  return Object.hasOwn(states, id) ? states[id] : undefined;
}

export function knownOf(s: AppState): Known {
  const { known } = s.knowledge;
  return { entries: known.entries, settled: known.settled?.settled ?? [], syllabus: known.syllabus, knowledge: s.knowledge };
}
export function place(u: UiState): UiState['places'][number] {
  return u.places.at(-1) ?? { page: 'now' };
}
export function markOf(state: PartState | null): 'f' | 'h' | 'o' | 'e' | 's' {
  if (state === null) return 'e';
  if (state.asks === null || state.skipped) return 's';
  if (state.open !== null) return 'o';
  switch (state.ends_as) {
    case null:
    case 'key wrong':
      return 'e';
    case 'without help':
    case 'confirmed':
      return 'f';
    case 'with help':
    case 'explained':
    case 'got it':
    case 'shaky':
      return 'h';
    case 'corrected':
    case 'distrusted':
    case 'missed':
      return 'o';
  }
}
export function marksOfTopic(s: AppState, id: string): Marks {
  const states = stateOf(s, id)?.parts ?? [];
  const parts = listedTopic(s, id)?.parts ?? [];
  return [...parts.keys()].map((index) => markOf(states[index] ?? null)).join('');
}
export function topicLine(s: AppState, topic: ListedTopic): string {
  const { today } = s;
  if (topic.hidden_until !== null && daysBetween(today, topic.hidden_until) > 0) {
    return t('topics.hidden', { date: date(topic.hidden_until, today) });
  }
  const state = stateOf(s, topic.id);
  if (state?.in_the_middle === true) {
    return t('topics.open', { day: dayName(state.last === null ? today : dayOf(state.last), today) });
  }
  if (topic.parts.length > 0 && state !== undefined && state.parts.length > 0 && state.parts.every((part) => part.asks === null)) {
    return t('topics.waiting');
  }
  if (state?.begun !== true) {
    if (topic.added === null) return t('topics.new');
    const added = dayOf(topic.added);
    const name = dayName(added, today);
    // The text says "on", which goes before a weekday or a date, never before today or yesterday
    return t('topics.newOwn', { day: name === 'today' || name === 'yesterday' ? date(added, today) : name });
  }
  if (state.due === null) return t('topics.new');
  const late = daysBetween(state.due, today);
  if (late < 0) return t('topics.dueOn', { date: date(state.due, today) });
  if (late === 0) return t('topics.dueToday');
  return t('topics.due', { day: dayName(state.due, today) });
}
/** The question that a tap on the topic would open with. '' when the tutor has to think of one first */
export function firstQuestion(s: AppState, id: string): string {
  const topic = listedTopic(s, id);
  if (topic === undefined) return '';
  const lesson = openLesson(topic, stateOf(s, id) ?? null, s.today);
  return lesson.need === 'question' ? '' : lesson.on_table;
}
/** Their last answer about a topic, if the last thing they did there was an answer */
export function lastAnswer(s: AppState, id: string): { said: string; day: Day } | null {
  const { renamed } = s.knowledge.source;
  const wanted = presentName(id, renamed);
  const { entries } = s.knowledge.known;
  // A file from history/ has no texts. Where the file itself is here too, that one counts
  const whole = new Set(entries.filter((entry) => !entry.old).map((entry) => entry.path));
  let newest: Turn | null = null;
  for (const { path, file, old } of entries) {
    if (old && whole.has(path)) continue;
    if (file.kind !== 'lesson' || file.where !== 'app' || presentName(file.topic, renamed) !== wanted) continue;
    for (const turn of file.turns) {
      if (newest === null || momentOf(turn.at) >= momentOf(newest.at)) newest = turn;
    }
  }
  if (newest?.said === undefined || newest.said === '' || !ANSWERED.has(newest.result)) return null;
  return { said: newest.said, day: dayOf(newest.at) };
}
/** Wait and price of a reply on this level, or null: not measured */
export function paceOf(model: Model, level: Level, now: ModelNow | undefined, inr_per_usd: number): { ms: number; inr: number } | null {
  const held = now?.pace[level];
  const own = held === undefined ? null : { ms: held.ms, inr: held.usd * inr_per_usd };
  if (held !== undefined && held.count >= OWN_REPLIES) return own;
  const measured = MEASURED[`${model.model} ${level}`];
  if (measured !== undefined) return { ms: measured[0], inr: measured[1] };
  if (own !== null) return own;
  const { tried } = model;
  if (tried?.thinking === level && tried.wait_ms !== undefined && tried.usd !== undefined) {
    return { ms: tried.wait_ms, inr: tried.usd * inr_per_usd };
  }
  return null;
}
export function levelWords(model: Model, level: Level, now: ModelNow | undefined, inr_per_usd: number): string {
  const pace = paceOf(model, level, now, inr_per_usd);
  if (pace === null) return t('pick.unmeasured');
  if (model.mark === 'free') return t('pick.free', { s: seconds(pace.ms) });
  return t('pick.cost', { cost: exact(pace.inr), s: seconds(pace.ms) });
}
/** Where the key of this service is entered. An added one has a page of its own, with its address beside the key */
export function keyAct(s: AppState, service: string | undefined): Act {
  const own = s.services.find((one) => one.code === service);
  return own === undefined ? { do: 'replace key', key: 'ai' } : { do: 'go', to: { page: 'service', edit: own.code } };
}
export function levelName(level: Level): string {
  return LEVELS[level];
}
/** The model that is free again first, with the time */
export function freeAgain(s: AppState, u: UiState): { model: string; time: string } | null {
  let first: { model: string; until: number } | null = null;
  for (const [model, now] of Object.entries(s.models)) {
    const until = now.pause?.until ?? null;
    if (now.key !== 'ok' || until === null) continue;
    if (first === null || until < first.until) first = { model, until };
  }
  return first === null ? null : { model: first.model, time: comesBack(first.until, u.now, u.offset) };
}

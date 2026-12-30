import type { Answer } from './answers.ts';
import { addDays, daysBetween } from './time.ts';
import type { Confirmed, Day, EndsAs, Part, PartState, Topic, TopicState, TopicStates, Turn } from './types.ts';

type Kind = 'first' | 'then' | 'again';

// ---- find the part

/** Where the question of an answer stands in its topic */
interface Place {
  part: number;
  kind: Kind;
  key_wrong: boolean;
  /** Found as a present key_id, not in a was list */
  present: boolean;
}
/** An answer that belongs to a part */
interface Placed extends Omit<Place, 'part'> {
  answer: Answer;
}

/** Gives a function that says where a turn belongs, or null when it belongs to no part. */
function partFinder(parts: readonly Part[]): (turn: Turn) => Place | null {
  const present = new Map<string, Place>();
  const former = new Map<string, Place>();
  parts.forEach((part, index) => {
    for (const kind of ['first', 'then'] as const) {
      const question = part[kind];
      if (!present.has(question.key_id)) {
        present.set(question.key_id, { part: index, kind, key_wrong: false, present: true });
      }
      for (const [id, fate] of Object.entries(question.was)) {
        if (!former.has(id)) former.set(id, { part: index, kind, key_wrong: fate === 'wrong', present: false });
      }
    }
  });
  return (turn) => {
    if (turn.question === 'own' || turn.question === 'topic') return null;
    const id = turn.question === 'again' ? turn.points?.[0]?.split('.')[0] : turn.key_id;
    if (id === undefined) return null;
    const place = present.get(id) ?? former.get(id);
    if (place === undefined) return null;
    return turn.question === 'again' ? { ...place, kind: 'again' } : place;
  };
}

// ---- build rounds

/** The strongest first */
const FLAGS = ['key wrong', 'corrected', 'distrusted'] as const;
type Flag = (typeof FLAGS)[number];
/** How a right answer was reached */
type Reached = 'ok 1' | 'ok 2' | 'help';
/** What a round ends with when it has no flag */
type OwnResult = 'without help' | 'with help' | 'explained' | 'shaky' | 'got it';

interface Round {
  /** The question on the table */
  now: Kind;
  /** It began with then or again */
  single: boolean;
  /** How the first question ended */
  first: Reached | 'skipped' | null;
  // misses, hint and help belong to now
  misses: number;
  hint: boolean;
  help: boolean;
  rights: Answer['by'][];
  flags: Set<Flag>;
  /** An answer with the flag corrected was to the first question */
  corrected_first: boolean;
  day: Day;
  model: string | null;
}
/** A result that can count for a date */
interface Counted {
  result: EndsAs;
  asks: Kind;
  judged_by: PartState['judged_by'];
  checked: boolean;
  model: string | null;
}
/** What ends a round */
interface Ended extends Counted {
  result: Exclude<EndsAs, 'confirmed' | 'missed'>;
  day: Day;
}
/** A round that is over, with its own result, or null when that is nothing */
interface Over {
  own: OwnResult | null;
}

function beginRound(kind: Kind, answer: Answer): Round {
  return {
    now: kind,
    single: kind !== 'first',
    first: null,
    misses: 0,
    hint: false,
    help: false,
    rights: [],
    flags: new Set(),
    corrected_first: false,
    day: answer.day,
    model: answer.model,
  };
}

function flagsOf(answer: Answer, keyWrong: boolean): Flag[] {
  const flags: Flag[] = [];
  if (keyWrong) flags.push('key wrong');
  if (answer.taken_back || answer.statement_wrong) flags.push('corrected');
  if (answer.distrusted) flags.push('distrusted');
  return flags;
}

function joinRound(round: Round, answer: Answer, kind: Kind, flags: readonly Flag[]): void {
  round.day = answer.day;
  round.model = answer.model;
  for (const flag of flags) {
    round.flags.add(flag);
    if (flag === 'corrected' && kind === 'first') round.corrected_first = true;
  }
}

const judgedBy = (result: EndsAs): 'tutor' | 'you' => (result === 'got it' || result === 'shaky' ? 'you' : 'tutor');

function asksAfter(result: Ended['result'], round: Round, thenSkipped: boolean): Kind {
  switch (result) {
    case 'key wrong':
    case 'distrusted':
      return 'first';
    case 'corrected':
      return round.corrected_first ? 'first' : 'then';
    case 'explained':
      return round.now === 'first' ? 'first' : 'then';
    case 'with help':
      return thenSkipped ? 'first' : 'then';
    case 'shaky':
      return 'then';
    case 'without help':
    case 'got it':
      return 'again';
  }
}

/** Puts what the round ends with into ended. A round without flag and without own result leaves nothing. */
function endRound(ended: Ended[], round: Round, own: OwnResult | null, thenSkipped: boolean): void {
  let result: Ended['result'] | null = FLAGS.find((flag) => round.flags.has(flag)) ?? own;
  if (result === null) return;
  if (result === 'without help' && round.rights.includes('you')) result = 'got it';
  ended.push({
    result,
    day: round.day,
    asks: asksAfter(result, round, thenSkipped),
    judged_by: judgedBy(result),
    checked: result === 'without help' && round.rights.every((by) => by === 'checked' || by === 'laptop'),
    model: round.model,
  });
}

function goToThen(round: Round): void {
  round.now = 'then';
  round.misses = 0;
  round.hint = false;
  round.help = false;
}

function skipQuestion(round: Round, thenSkipped: boolean): Over | null {
  if (round.now === 'first') {
    round.first = 'skipped';
    goToThen(round);
    return thenSkipped ? { own: null } : null;
  }
  if (round.now === 'then') {
    if (round.first === 'ok 1') return { own: 'without help' };
    if (round.first === 'ok 2' || round.first === 'help') return { own: 'with help' };
  }
  return { own: null };
}

function settleRight(round: Round, answer: Answer, thenSkipped: boolean): Over | null {
  const helped = round.hint || round.help || answer.turn.try === 3 || round.misses >= 2;
  const reached: Reached = helped ? 'help' : round.misses === 1 ? 'ok 2' : 'ok 1';
  round.rights.push(answer.by);
  if (round.now === 'first') {
    round.first = reached;
    goToThen(round);
    return thenSkipped ? skipQuestion(round, thenSkipped) : null;
  }
  return { own: reached === 'ok 1' && round.first !== 'help' ? 'without help' : 'with help' };
}

/** What an answer does to its round, by verdict and then by the notes. Gives null while the round goes on. */
function takeAnswer(round: Round, answer: Answer, thenSkipped: boolean): Over | null {
  switch (answer.verdict) {
    case 'got it':
    case 'pasted':
      return { own: 'got it' };
    case 'shaky':
      return { own: 'shaky' };
    case 'explained':
      return { own: 'explained' };
    case 'right':
      // A hint shown after a right answer belongs to nothing any more
      return settleRight(round, answer, thenSkipped);
    case 'skipped': {
      const over = skipQuestion(round, thenSkipped);
      if (over !== null) return over;
      break;
    }
    case 'not yet':
      round.misses += 1;
      break;
    case 'none':
      break;
  }
  if (answer.turn.then_shown === 'hint' || answer.turn.chat_app === 'gave a hint') round.hint = true;
  if (answer.gave_away) round.help = true;
  return null;
}

function doesNothing(answer: Answer): boolean {
  const { result } = answer.turn;
  const spoken = result === 'question' || result === 'objection' || result === 'unclear';
  return answer.verdict === 'none' && !answer.forgiven && !spoken;
}

/** The ended rounds of one part in the order they ended, and the round that is still open. */
function buildRounds(placed: readonly Placed[], thenSkipped: boolean): { ended: Ended[]; open: Round | null } {
  const ended: Ended[] = [];
  /** Questions that were right, explained or skipped, by lesson */
  const done = new Set<string>();
  let round: Round | null = null;

  for (const { answer, kind, key_wrong } of placed) {
    const question = `${answer.lesson}/${kind}`;
    const laterTry = answer.turn.try === 2 || answer.turn.try === 3;
    if (doesNothing(answer) || (laterTry && done.has(question))) {
      if (answer.statement_wrong) {
        const alone = beginRound(kind, answer);
        joinRound(alone, answer, kind, ['corrected']);
        endRound(ended, alone, null, thenSkipped);
      }
      continue;
    }

    if (round !== null && (kind !== round.now || (answer.turn.try === 1 && round.misses > 0))) {
      endRound(ended, round, null, thenSkipped);
      round = null;
    }
    round ??= beginRound(kind, answer);
    joinRound(round, answer, kind, flagsOf(answer, key_wrong));
    if (answer.verdict === 'right' || answer.verdict === 'explained' || answer.verdict === 'skipped') done.add(question);

    const over = takeAnswer(round, answer, thenSkipped);
    if (over !== null) {
      endRound(ended, round, over.own, thenSkipped);
      round = null;
    }
  }

  if (round !== null && round.flags.size > 0) {
    endRound(ended, round, null, thenSkipped);
    round = null;
  }
  return { ended, open: round };
}

// ---- apply results to dates

/** Where the dates of one part stand */
interface Standing {
  ends_as: EndsAs | null;
  due: Day | null;
  gap: number | null;
  /** Checked successes in a row */
  row: number;
  explained_in_a_row: number;
  // of the last counted result
  asks: Kind;
  checked: boolean;
  judged_by: PartState['judged_by'];
  model: string | null;
}

function count(standing: Standing, counted: Counted, due: Day, gap: number, row: number): void {
  standing.ends_as = counted.result;
  standing.due = due;
  standing.gap = gap;
  standing.row = row;
  standing.explained_in_a_row = counted.result === 'explained' ? standing.explained_in_a_row + 1 : 0;
  standing.asks = counted.asks;
  standing.checked = counted.checked;
  standing.judged_by = counted.judged_by;
  standing.model = counted.model;
}

function applyRound(standing: Standing, ended: Ended): void {
  switch (ended.result) {
    case 'key wrong':
      count(standing, ended, ended.day, 0, 0);
      return;
    case 'without help':
    case 'got it': {
      // A success before it was due changes nothing at all
      if (standing.due !== null && ended.day < standing.due) return;
      const row = ended.checked ? standing.row + 1 : standing.row;
      const gap = ended.checked && row >= 2 ? 45 : 14;
      count(standing, ended, addDays(ended.day, gap), gap, row);
      return;
    }
    case 'with help':
    case 'explained':
    case 'shaky':
    case 'corrected':
    case 'distrusted':
      count(standing, ended, addDays(ended.day, 3), 3, 0);
  }
}

function applyConfirmation(standing: Standing, { on, due, met }: Confirmed): void {
  const counted: Counted = {
    result: met ? 'confirmed' : 'missed',
    asks: met ? 'again' : 'then',
    judged_by: 'laptop',
    checked: met,
    model: null,
  };
  count(standing, counted, due, daysBetween(on, due), met ? standing.row + 1 : 0);
}

/** The laptop's confirmation comes after the rounds of earlier days and before all others. */
function applyDates(ended: readonly Ended[], confirmed: Confirmed | undefined): Standing {
  const standing: Standing = {
    ends_as: null,
    due: null,
    gap: null,
    row: 0,
    explained_in_a_row: 0,
    asks: 'first',
    checked: false,
    judged_by: null,
    model: null,
  };
  if (confirmed === undefined) {
    for (const one of ended) applyRound(standing, one);
    return standing;
  }
  for (const one of ended) {
    if (one.day < confirmed.on) applyRound(standing, one);
  }
  applyConfirmation(standing, confirmed);
  for (const one of ended) {
    if (one.day >= confirmed.on) applyRound(standing, one);
  }
  return standing;
}

// ---- put the topic together

type NotDated = Pick<PartState, 'name' | 'asks' | 'open' | 'skipped' | 'then_skipped' | 'last'>;

function partFrom(standing: Standing, rest: NotDated): PartState {
  const { ends_as, due, gap, checked, judged_by, model, explained_in_a_row } = standing;
  return { ...rest, ends_as, due, gap, checked, judged_by, model, explained_in_a_row };
}

interface Skipped {
  first: boolean;
  then: boolean;
}

/** A question counts as skipped when the newest answer to its present key_id skipped it. */
function skippedQuestions(placed: readonly Placed[]): Skipped {
  const skipped: Skipped = { first: false, then: false };
  for (const { answer, kind, present } of placed) {
    if (present && kind !== 'again') skipped[kind] = answer.verdict === 'skipped';
  }
  return skipped;
}

function asksNext(asks: Kind, skipped: Skipped): Kind | null {
  if (skipped.first && skipped.then) return null;
  if (asks === 'then' && skipped.then) return 'first';
  if (asks !== 'then' && skipped.first) return 'then';
  return asks;
}

function openOf(round: Round): PartState['open'] {
  const next = round.misses === 0 ? 1 : round.misses === 1 ? 2 : 3;
  return { question: round.now, try: round.hint ? 3 : next, hint_shown: round.hint };
}

function partState(name: string, placed: readonly Placed[], confirmed: Confirmed | undefined): PartState {
  const skipped = skippedQuestions(placed);
  const { ended, open } = buildRounds(placed, skipped.then);
  const standing = applyDates(ended, confirmed);
  // An open round that is older than the laptop's confirmation is dropped
  const kept = open !== null && (confirmed === undefined || open.day >= confirmed.on) ? open : null;
  return partFrom(standing, {
    name,
    asks: kept === null ? asksNext(standing.asks, skipped) : kept.now,
    open: kept === null ? null : openOf(kept),
    skipped: skipped.first && skipped.then,
    then_skipped: skipped.then,
    last: placed.at(-1)?.answer.at ?? null,
  });
}

/** The one part of a topic without parts: no rounds, no flags, every answer counts by itself. */
function wholeTopicState(answers: readonly Answer[], confirmed: Confirmed | undefined): PartState {
  const ended: Ended[] = [];
  for (const { verdict, by, day, model } of answers) {
    if (verdict !== 'right' && verdict !== 'explained' && verdict !== 'shaky' && verdict !== 'got it') continue;
    const result = verdict === 'right' ? 'got it' : verdict;
    const judged_by = verdict !== 'right' ? judgedBy(result) : by === 'checked' ? 'tutor' : by;
    ended.push({ result, day, asks: 'again', judged_by, checked: false, model });
  }
  return partFrom(applyDates(ended, confirmed), {
    name: '',
    asks: 'again',
    open: null,
    skipped: false,
    then_skipped: false,
    last: answers.at(-1)?.at ?? null,
  });
}

function partStates(
  parts: readonly Part[],
  answers: readonly Answer[],
  confirmed: Confirmed | undefined,
): PartState[] {
  if (parts.length === 0) return [wholeTopicState(answers, confirmed)];
  const find = partFinder(parts);
  const sorted = parts.map((part) => ({ name: part.name, placed: [] as Placed[] }));
  for (const answer of answers) {
    const place = find(answer.turn);
    if (place === null) continue;
    const { part, kind, key_wrong, present } = place;
    sorted[part]?.placed.push({ answer, kind, key_wrong, present });
  }
  return sorted.map(({ name, placed }) => partState(name, placed, confirmed));
}

function topicState(id: string, parts: readonly PartState[], last: TopicState['last']): TopicState {
  const due = parts.reduce<Day | null>((earliest, part) => {
    if (part.open !== null || part.asks === null || part.due === null) return earliest;
    return earliest === null || part.due < earliest ? part.due : earliest;
  }, null);
  const open = parts.some((part) => part.open !== null);
  const someResult = parts.some((part) => part.ends_as !== null);
  const someWaiting = parts.some((part) => part.ends_as === null && part.open === null && part.asks !== null);
  return {
    id,
    parts: [...parts],
    due,
    last,
    in_the_middle: open || (someResult && someWaiting),
    begun: open || someResult,
  };
}

/** Works out where every topic stands. The only place in the whole project that decides results and dates. */
export function replay(answers: readonly Answer[], topics: readonly Topic[], confirmed: Readonly<Record<string, Confirmed>>): TopicStates {
  const answersOf = new Map<string, Answer[]>();
  for (const answer of answers) {
    const held = answersOf.get(answer.topic);
    if (held === undefined) answersOf.set(answer.topic, [answer]);
    else held.push(answer);
  }
  const listed = new Map(topics.map((topic) => [topic.id, topic]));
  const atLaptop = new Map(Object.entries(confirmed));
  const ids = new Set([...listed.keys(), ...answersOf.keys(), ...atLaptop.keys()]);

  return Object.fromEntries(
    [...ids].map((id) => {
      const own = answersOf.get(id) ?? [];
      const parts = partStates(listed.get(id)?.parts ?? [], own, atLaptop.get(id));
      return [id, topicState(id, parts, own.at(-1)?.at ?? null)];
    }),
  );
}

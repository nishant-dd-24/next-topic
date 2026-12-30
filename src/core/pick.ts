import type { CurrentList, ListedTopic } from './list.ts';
import { dayOf, daysBetween, longDay, momentOf, weekday } from './time.ts';
import type { Day, EndsAs, PartState, Stamp, TopicState, TopicStates } from './types.ts';

export interface Suggestion {
  topic: string;
  kind: 'carry on' | 'revision' | 'new';
  /** Why it is here. null for carry on, because its open question stands there instead. */
  line: string | null;
}
export interface PickInput {
  list: CurrentList;
  states: TopicStates;
  today: Day;
  /** Day of the last lesson on any device, or null */
  last_lesson: Day | null;
  /** Topics that "Three others" has put away for today */
  away: ReadonlySet<string>;
}

const OPEN_RESULTS: ReadonlySet<EndsAs> = new Set<EndsAs>([
  'with help',
  'explained',
  'shaky',
  'corrected',
  'distrusted',
  'key wrong',
  'missed',
]);

interface Lateness {
  readonly zeroGap: boolean;
  readonly value: number;
}

interface Candidate {
  readonly topic: ListedTopic;
  readonly state: TopicState | undefined;
  readonly orderIndex: number;
  readonly inOrder: boolean;
}

interface RevisionCandidate extends Candidate {
  readonly deciding: PartState | null;
  readonly lateness: Lateness | null;
}

function compareId(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function stateOf(states: TopicStates, id: string): TopicState | undefined {
  return Object.hasOwn(states, id) ? states[id] : undefined;
}

function titleOf(list: CurrentList, id: string): string {
  return Object.hasOwn(list.topics, id) ? list.topics[id]?.title ?? id : id;
}

function isOpenState(state: TopicState | undefined): boolean {
  return state !== undefined && state.in_the_middle;
}

function isRevisionState(state: TopicState | undefined, inOrder: boolean, today: Day): boolean {
  if (isOpenState(state)) return false;
  if (!inOrder) return true;
  return (
    state !== undefined &&
    state.begun &&
    state.due !== null &&
    daysBetween(state.due, today) >= 0
  );
}

function isNewTopic(topic: ListedTopic, state: TopicState | undefined, inOrder: boolean): boolean {
  if (!inOrder) return false;
  if (state === undefined) return true;
  if (state.begun) return false;
  if (topic.parts.length === 0) return true;
  return state.parts.some((p) => p.asks !== null);
}

function partLateness(part: PartState, today: Day): Lateness | null {
  if (part.open !== null || part.asks === null || part.due === null) return null;
  const lateDays = daysBetween(part.due, today);
  if (lateDays < 0) return null;
  if (part.gap === 0) return { zeroGap: true, value: 0 };
  const gap = part.gap !== null && part.gap > 0 ? part.gap : 1;
  return { zeroGap: false, value: lateDays / gap };
}

function compareLatenessDesc(a: Lateness | null, b: Lateness | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (a.zeroGap && b.zeroGap) return 0;
  if (a.zeroGap) return -1;
  if (b.zeroGap) return 1;
  if (a.value > b.value) return -1;
  if (a.value < b.value) return 1;
  return 0;
}

function findDecidingPart(
  state: TopicState | undefined,
  today: Day,
): { part: PartState | null; lateness: Lateness | null } {
  if (state === undefined) return { part: null, lateness: null };
  let bestPart: PartState | null = null;
  let bestLateness: Lateness | null = null;
  for (const part of state.parts) {
    const lateness = partLateness(part, today);
    if (lateness === null) continue;
    if (bestPart === null || compareLatenessDesc(lateness, bestLateness) < 0) {
      bestPart = part;
      bestLateness = lateness;
    }
  }
  return { part: bestPart, lateness: bestLateness };
}

function compareMomentDesc(a: Stamp | null, b: Stamp | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return momentOf(b) - momentOf(a);
}

function compareRevisions(a: RevisionCandidate, b: RevisionCandidate): number {
  const lateDiff = compareLatenessDesc(a.lateness, b.lateness);
  if (lateDiff !== 0) return lateDiff;

  const aDue = a.state?.due ?? null;
  const bDue = b.state?.due ?? null;
  if (aDue !== bDue) {
    if (aDue === null) return 1;
    if (bDue === null) return -1;
    const dueDiff = daysBetween(bDue, aDue);
    if (dueDiff !== 0) return dueDiff;
  }

  if (a.topic.checked !== b.topic.checked) return a.topic.checked ? -1 : 1;
  if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
  return compareId(a.topic.id, b.topic.id);
}

function collectCandidates(
  input: PickInput,
  away: ReadonlySet<string>,
): {
  all: Candidate[];
  opens: Candidate[];
  revisions: RevisionCandidate[];
  news: Candidate[];
} {
  const { list, states, today } = input;
  const dropped = new Set(list.dropped);
  const orderMap = new Map<string, number>();
  for (let i = 0; i < list.order.length; i++) {
    const id = list.order[i];
    if (id !== undefined && !orderMap.has(id)) {
      orderMap.set(id, i);
    }
  }

  const all: Candidate[] = [];
  const opens: Candidate[] = [];
  const revisions: RevisionCandidate[] = [];
  const news: Candidate[] = [];

  for (const [id, topic] of Object.entries(list.topics)) {
    if (dropped.has(id)) continue;
    if (topic.hidden_until !== null && daysBetween(topic.hidden_until, today) < 0) continue;
    if (away.has(id)) continue;

    const index = orderMap.get(id);
    const inOrder = index !== undefined;
    const candidate: Candidate = {
      topic,
      state: stateOf(states, id),
      orderIndex: index ?? list.order.length,
      inOrder,
    };
    all.push(candidate);

    if (isOpenState(candidate.state)) {
      opens.push(candidate);
    } else if (isRevisionState(candidate.state, inOrder, today)) {
      const { part, lateness } = findDecidingPart(candidate.state, today);
      revisions.push({ ...candidate, deciding: part, lateness });
    } else if (isNewTopic(topic, candidate.state, inOrder)) {
      news.push(candidate);
    }
  }

  opens.sort(
    (a, b) =>
      compareMomentDesc(a.state?.last ?? null, b.state?.last ?? null) ||
      a.orderIndex - b.orderIndex ||
      compareId(a.topic.id, b.topic.id),
  );
  revisions.sort(compareRevisions);
  news.sort((a, b) => a.orderIndex - b.orderIndex || compareId(a.topic.id, b.topic.id));

  return { all, opens, revisions, news };
}

function needGroup(topic: ListedTopic, states: TopicStates): 0 | 1 | 2 {
  if (topic.needs.length === 0) return 0;
  let hasOpen = false;
  let hasUnknown = false;
  for (const need of topic.needs) {
    const status = standing(need, states);
    if (status === 'open') {
      hasOpen = true;
    } else if (status === 'unknown') {
      hasUnknown = true;
    }
  }
  if (hasOpen) return 2;
  if (hasUnknown) return 1;
  return 0;
}

function withUnchecked(line: string, topic: ListedTopic): string {
  if (topic.parts.length > 0 && !topic.checked) {
    return line === '' ? 'Not checked yet.' : `${line} Not checked yet.`;
  }
  return line;
}

function revisionLine(candidate: RevisionCandidate, list: CurrentList, today: Day): string {
  const part = candidate.deciding;
  if (part === null || part.due === null) {
    const fallback =
      candidate.state?.due !== undefined && candidate.state.due !== null
        ? dueText(candidate.state.due, today)
        : '';
    return withUnchecked(fallback, candidate.topic);
  }

  if (part.ends_as === 'explained' && part.explained_in_a_row >= 2) {
    const firstNeed = candidate.topic.needs[0];
    const text =
      firstNeed !== undefined
        ? `Explained twice. Builds on ${titleOf(list, firstNeed)}.`
        : 'Explained twice.';
    return withUnchecked(text, candidate.topic);
  }

  const due = dueText(part.due, today);
  let text = due;
  switch (part.ends_as) {
    case 'with help':
      text = `${due} Last time you needed help.`;
      break;
    case 'explained':
      text = `${due} Last time it was explained to you.`;
      break;
    case 'shaky':
      text = `${due} You said it was shaky.`;
      break;
    case 'without help':
    case 'confirmed':
      text = `${due} Last time you got it without help.`;
      break;
    case 'got it':
      text = `${due} Last time you judged it yourself.`;
      break;
    case 'corrected':
      text = 'A check found a mistake in your last lesson.';
      break;
    case 'key wrong':
      text = 'Its key points were wrong. They are corrected now.';
      break;
    case 'distrusted':
      text = `${due} You no longer trust the tutor that judged it.`;
      break;
    case 'missed':
      text = `${due} You missed it at the laptop.`;
      break;
    case null:
      text = due;
      break;
  }
  return withUnchecked(text, candidate.topic);
}

function newLine(topic: ListedTopic, list: CurrentList, states: TopicStates, today: Day): string {
  if (topic.added !== null) {
    const addedDay = dayOf(topic.added);
    const ago = daysBetween(addedDay, today);
    let text: string;
    if (ago === 0) {
      text = 'New. You added it today.';
    } else if (ago >= 1 && ago <= 6) {
      text = `New. You added it on ${weekday(addedDay)}.`;
    } else {
      text = `New. You added it on ${longDay(addedDay)}.`;
    }
    return withUnchecked(text, topic);
  }

  const firstNeed = topic.needs[0];
  if (firstNeed !== undefined) {
    const group = needGroup(topic, states);
    if (group === 0) {
      return withUnchecked(
        `New. Builds on ${titleOf(list, firstNeed)}, which you know.`,
        topic,
      );
    }
    if (group === 1) {
      const unknownNeed =
        topic.needs.find((need) => standing(need, states) === 'unknown') ?? firstNeed;
      return withUnchecked(`New. Builds on ${titleOf(list, unknownNeed)}.`, topic);
    }
    const openNeed = topic.needs.find((need) => standing(need, states) === 'open') ?? firstNeed;
    return withUnchecked(
      `New. Builds on ${titleOf(list, openNeed)}, which is still open.`,
      topic,
    );
  }

  return withUnchecked(`New. Next in ${topic.subject}.`, topic);
}

function knownShare(state: TopicState): number {
  if (state.parts.length === 0) return 0;
  let known = 0;
  for (const part of state.parts) {
    if (part.ends_as === 'without help' || part.ends_as === 'confirmed') {
      known += 1;
    }
  }
  return known / state.parts.length;
}

function bestOtherSubjectNew(
  news: readonly Candidate[],
  subject: string,
  used: ReadonlySet<string>,
  states: TopicStates,
): Candidate | undefined {
  let best: Candidate | undefined;
  let bestGroup = 3;
  for (const candidate of news) {
    if (used.has(candidate.topic.id) || candidate.topic.subject === subject) continue;
    const group = needGroup(candidate.topic, states);
    if (group < bestGroup) {
      best = candidate;
      bestGroup = group;
      if (bestGroup === 0) break;
    }
  }
  if (best !== undefined) return best;
  return news.find((candidate) => !used.has(candidate.topic.id));
}

function suggestFrom(input: PickInput, away: ReadonlySet<string>): Suggestion[] {
  const { list, states, today, last_lesson } = input;
  const { all, opens, revisions, news } = collectCandidates(input, away);

  const isLongGap = last_lesson !== null && daysBetween(last_lesson, today) >= 14;
  const begun = isLongGap
    ? all.filter((candidate) => candidate.state !== undefined && candidate.state.begun)
    : [];

  const result: Suggestion[] = [];
  const used = new Set<string>();

  const pushOpen = (candidate: Candidate): void => {
    used.add(candidate.topic.id);
    result.push({ topic: candidate.topic.id, kind: 'carry on', line: null });
  };
  const pushRevision = (candidate: RevisionCandidate): void => {
    used.add(candidate.topic.id);
    result.push({
      topic: candidate.topic.id,
      kind: 'revision',
      line: revisionLine(candidate, list, today),
    });
  };
  const pushNew = (candidate: Candidate): void => {
    used.add(candidate.topic.id);
    result.push({
      topic: candidate.topic.id,
      kind: 'new',
      line: newLine(candidate.topic, list, states, today),
    });
  };

  let firstTopic: ListedTopic | undefined;
  let firstIsRevision = false;
  let fillOpens: readonly Candidate[] = opens;
  let fillRevisions: readonly RevisionCandidate[] = revisions;

  if (begun.length > 0) {
    begun.sort((a, b) => {
      const aShare = a.state !== undefined ? knownShare(a.state) : 0;
      const bShare = b.state !== undefined ? knownShare(b.state) : 0;
      if (aShare !== bShare) return bShare - aShare;
      return (
        compareMomentDesc(a.state?.last ?? null, b.state?.last ?? null) ||
        a.orderIndex - b.orderIndex ||
        compareId(a.topic.id, b.topic.id)
      );
    });
    const easiest = begun[0];
    if (easiest !== undefined) {
      used.add(easiest.topic.id);
      result.push({
        topic: easiest.topic.id,
        kind: 'revision',
        line: withUnchecked('You found this one easiest.', easiest.topic),
      });
      firstTopic = easiest.topic;
      firstIsRevision = true;
    }
    fillOpens = [];
    fillRevisions = [];
  } else {
    const firstOpen = opens[0];
    const firstRev = revisions[0];
    const firstNew = news[0];
    if (firstOpen !== undefined) {
      pushOpen(firstOpen);
      firstTopic = firstOpen.topic;
    } else if (firstRev !== undefined) {
      pushRevision(firstRev);
      firstTopic = firstRev.topic;
      firstIsRevision = true;
    } else if (firstNew !== undefined) {
      pushNew(firstNew);
      firstTopic = firstNew.topic;
    }
  }

  if (firstTopic === undefined) return result;
  const primary = firstTopic;

  const nextRev = firstIsRevision
    ? undefined
    : fillRevisions.find((candidate) => !used.has(candidate.topic.id));
  if (nextRev !== undefined) {
    pushRevision(nextRev);
  } else {
    const sameSubject = news.find(
      (candidate) => !used.has(candidate.topic.id) && candidate.topic.subject === primary.subject,
    );
    if (sameSubject !== undefined) {
      pushNew(sameSubject);
    }
  }

  const place3 = bestOtherSubjectNew(news, primary.subject, used, states);
  if (place3 !== undefined) {
    pushNew(place3);
  }

  while (result.length < 3) {
    const nextOpen = fillOpens.find((candidate) => !used.has(candidate.topic.id));
    if (nextOpen !== undefined) {
      pushOpen(nextOpen);
      continue;
    }
    const nextRev = fillRevisions.find((candidate) => !used.has(candidate.topic.id));
    if (nextRev !== undefined) {
      pushRevision(nextRev);
      continue;
    }
    const nextNew = news.find((candidate) => !used.has(candidate.topic.id));
    if (nextNew !== undefined) {
      pushNew(nextNew);
      continue;
    }
    break;
  }

  return result;
}

/** At most three topics, the first one for the big button. */
export function suggest(input: PickInput): Suggestion[] {
  const picked = suggestFrom(input, input.away);
  if (picked.length === 0 && input.away.size > 0) {
    return suggestFrom(input, new Set());
  }
  return picked;
}

/** "Due today.", "Due since Tuesday." or "Due since 14 December." */
export function dueText(due: Day, today: Day): string {
  const diff = daysBetween(due, today);
  if (diff === 0) return 'Due today.';
  if (diff >= 1 && diff <= 6) return `Due since ${weekday(due)}.`;
  return `Due since ${longDay(due)}.`;
}

/** known: every part without help or confirmed. open: one part is open or came back weaker. unknown: all else. */
export function standing(id: string, states: TopicStates): 'known' | 'unknown' | 'open' {
  const state = stateOf(states, id);
  if (state === undefined) return 'unknown';

  for (const part of state.parts) {
    if (part.open !== null) return 'open';
    if (part.ends_as !== null && OPEN_RESULTS.has(part.ends_as)) return 'open';
  }

  if (
    state.parts.length > 0 &&
    state.parts.every((part) => part.ends_as === 'without help' || part.ends_as === 'confirmed')
  ) {
    return 'known';
  }

  return 'unknown';
}

/** Topics for Quick check: due today or earlier, the latest first, none of them open. */
export function dueTopics(input: PickInput): string[] {
  return collectCandidates(input, new Set()).revisions.map((candidate) => candidate.topic.id);
}

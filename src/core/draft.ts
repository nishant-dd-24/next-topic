import type { CurrentList } from './list.ts';
import type { ChatRequest } from './request.ts';
import { countTokens } from './text.ts';
import type { Day, TopicStates } from './types.ts';

const LINE_END_ALL = /\r\n|[\n\r\u2028\u2029]/g;

function oneLine(text: string): string {
  return text.replace(LINE_END_ALL, ' ').trim();
}

export function draftRequest(
  draft: string,
  title: string,
  neighbours: readonly string[],
  taken: readonly string[],
): ChatRequest {
  const system = draft.trim();
  const lines: string[] = [];

  const topicTitle = oneLine(title);
  if (topicTitle !== '') {
    lines.push(`TOPIC ${topicTitle}`);
  }

  const cleanNeighbours = neighbours.map(oneLine).filter((item) => item !== '').slice(0, 6);
  if (cleanNeighbours.length > 0) {
    lines.push(`NEIGHBOURS ${cleanNeighbours.join('; ')}`);
  }

  const cleanTaken = taken.map(oneLine).filter((item) => item !== '');
  if (cleanTaken.length > 0) {
    lines.push('IT ALREADY HAS');
    for (const question of cleanTaken) {
      lines.push(`- ${question}`);
    }
  }

  const user = lines.join('\n');
  return {
    system,
    user,
    tokens: countTokens(system) + countTokens(user),
  };
}

export interface StockInput {
  list: CurrentList;
  states: TopicStates;
  /** Topics begun in the last 7 days, today included */
  begun_lately: number;
  /** Drafts already made today, on this device or the other */
  made_today: number;
  today: Day;
}

function isBegun(states: TopicStates, id: string): boolean {
  return Object.hasOwn(states, id) && states[id]?.begun === true;
}

function isHidden(hiddenUntil: Day | null, today: Day): boolean {
  return hiddenUntil !== null && hiddenUntil > today;
}

/** The next topic that needs prepared questions, or null when there are enough. */
export function nextToDraft(input: StockInput): string | null {
  const { list, states, begun_lately, made_today, today } = input;
  const wanted = Math.max(3, Math.min(20, begun_lately));
  if (made_today >= 3) return null;

  let stock = 0;
  let firstNeeded: string | null = null;

  for (const id of list.order) {
    if (!Object.hasOwn(list.topics, id)) continue;
    const topic = list.topics[id];
    if (topic === undefined) continue;
    if (isBegun(states, id) || isHidden(topic.hidden_until, today)) continue;

    if (topic.parts.length > 0) {
      stock += 1;
    } else if (firstNeeded === null) {
      firstNeeded = id;
    }
  }

  if (stock >= wanted) return null;
  return firstNeeded;
}

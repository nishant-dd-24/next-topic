import { momentOf } from './time.ts';
import type {
  AnyFile,
  ChangeFile,
  Code,
  Day,
  DraftFile,
  Entry,
  ListFile,
  OwnTopic,
  Part,
  Question,
  Stamp,
  SyllabusFile,
  Topic,
} from './types.ts';

export interface ListedTopic {
  id: string;
  title: string;
  note: string;
  subject: string;
  needs: string[];
  checked: boolean;
  parts: Part[];
  /** When it was added in the app. null: it came with the list. */
  added: Stamp | null;
  /** Later was tapped: not suggested before this day */
  hidden_until: Day | null;
}
/** Both devices changed the same thing without knowing of each other. */
export interface Conflict {
  topic: string;
  field: 'title' | 'note';
  /** Counts until someone decides */
  newest: string;
  other: string;
}
export interface CurrentList {
  order: string[];
  topics: Record<string, ListedTopic>;
  dropped: string[];
  conflicts: Conflict[];
}
export interface ListInput {
  list: ListFile;
  /** The three topics that come with the app. The same object as list before anything is connected. */
  starter: ListFile;
  syllabus: SyllabusFile | null;
  entries: readonly Entry[];
  /** Topics with at least one answer */
  answered: ReadonlySet<string>;
}
function compareCode(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function cloneQuestion(question: Question): Question {
  return {
    ask: question.ask,
    key: [...question.key],
    key_id: question.key_id,
    was: { ...question.was },
    hide: [...question.hide],
    hint: question.hint,
  };
}

function clonePart(part: Part): Part {
  return {
    name: part.name,
    first: cloneQuestion(part.first),
    then: cloneQuestion(part.then),
  };
}

function ownOf(own: Readonly<Record<string, OwnTopic>> | undefined, id: string): OwnTopic | undefined {
  if (own === undefined || !Object.hasOwn(own, id)) return undefined;
  return own[id];
}

function toListedTopic(topic: Topic, own: OwnTopic | undefined): ListedTopic {
  return {
    id: topic.id,
    title: topic.title,
    note: own?.note ?? '',
    subject: topic.subject,
    needs: [...topic.needs],
    checked: topic.checked,
    parts: topic.parts.map(clonePart),
    added: own?.added ?? null,
    hidden_until: own?.hidden_until ?? null,
  };
}

function topicOf(topics: Readonly<Record<string, ListedTopic>>, id: string): ListedTopic | undefined {
  if (!Object.hasOwn(topics, id)) return undefined;
  return topics[id];
}

function place(order: string[], topicId: string, before: string | null, isMove: boolean): void {
  if (isMove && before === topicId) return;
  const currentIndex = order.indexOf(topicId);
  if (currentIndex !== -1) {
    order.splice(currentIndex, 1);
  }
  if (before === null) {
    order.push(topicId);
    return;
  }
  const beforeIndex = order.indexOf(before);
  if (beforeIndex === -1) {
    order.push(topicId);
    return;
  }
  order.splice(beforeIndex, 0, topicId);
}

/** The list as published, with every newer change worked in. The order of entries must not matter. */
export function currentList(input: ListInput): CurrentList {
  const { list, starter, syllabus, entries, answered } = input;
  const topics: Record<string, ListedTopic> = {};
  for (const topic of list.topics) {
    topics[topic.id] = toListedTopic(topic, ownOf(list.own, topic.id));
  }

  const order = list.order.filter((id) => Object.hasOwn(topics, id));
  const dropped: string[] = [];
  if (list.own !== undefined) {
    for (const [id, own] of Object.entries(list.own)) {
      if (own.dropped === true) dropped.push(id);
    }
  }

  if (list !== starter) {
    for (const topic of starter.topics) {
      if (!answered.has(topic.id) || Object.hasOwn(topics, topic.id)) continue;
      topics[topic.id] = toListedTopic(topic, ownOf(list.own, topic.id));
      if (!dropped.includes(topic.id)) order.push(topic.id);
    }
  }

  const undone = undoneCodes(entries);
  const changes: ChangeFile[] = [];
  const drafts: DraftFile[] = [];
  for (const entry of entries) {
    if (entry.old) continue;
    if (entry.file.kind === 'change' && !undone.has(entry.file.code)) {
      changes.push(entry.file);
    } else if (entry.file.kind === 'draft' && entry.file.parts !== undefined) {
      drafts.push(entry.file);
    }
  }

  changes.sort((a, b) => momentOf(a.at) - momentOf(b.at) || compareCode(a.code, b.code));
  drafts.sort((a, b) => momentOf(a.at) - momentOf(b.at) || compareCode(a.code, b.code));

  const syllabusById = new Map<string, readonly [string, string, string, string[]]>();
  if (syllabus !== null) {
    for (const row of syllabus.topics) {
      syllabusById.set(row[0], row);
    }
  }

  const conflicts: Conflict[] = [];
  const renamed = list.renamed;

  for (const change of changes) {
    if (
      change.do === 'undo' ||
      change.do === 'service' ||
      change.do === 'distrust' ||
      change.do === 'trust'
    ) {
      continue;
    }

    const topicId = presentName(change.topic, renamed);

    if (change.do === 'add') {
      let topic = topicOf(topics, topicId);
      if (topic === undefined) {
        const row = syllabusById.get(topicId);
        if (row !== undefined) {
          topic = {
            id: row[0],
            title: row[1],
            note: '',
            subject: row[2],
            needs: [...row[3]],
            checked: false,
            parts: [],
            added: null,
            hidden_until: null,
          };
        } else {
          topic = {
            id: topicId,
            title: change.now.title,
            note: '',
            subject: 'Added by you',
            needs: [],
            checked: false,
            parts: [],
            added: null,
            hidden_until: null,
          };
        }
        topics[topicId] = topic;
      }

      const dropIndex = dropped.indexOf(topicId);
      if (dropIndex !== -1) dropped.splice(dropIndex, 1);
      if (!order.includes(topicId)) topic.added = change.at;
      if (change.now.note !== '') topic.note = change.now.note;
      const before = change.now.before === null ? null : presentName(change.now.before, renamed);
      place(order, topicId, before, false);
      continue;
    }

    const topic = topicOf(topics, topicId);
    if (topic === undefined) continue;

    if (change.do === 'move') {
      if (!order.includes(topicId)) continue;
      const before = change.now.before === null ? null : presentName(change.now.before, renamed);
      place(order, topicId, before, true);
    } else if (change.do === 'later') {
      topic.hidden_until = change.until;
    } else if (change.do === 'drop') {
      const orderIndex = order.indexOf(topicId);
      if (orderIndex !== -1) order.splice(orderIndex, 1);
      if (!dropped.includes(topicId)) dropped.push(topicId);
    } else if (change.do === 'edit') {
      for (const field of ['title', 'note'] as const) {
        const next = change.now[field];
        if (next === undefined) continue;
        const was = change.was[field];
        const current = topic[field];
        const conflictIndex = conflicts.findIndex((c) => c.topic === topicId && c.field === field);
        if (was === current || next === current) {
          if (conflictIndex !== -1) conflicts.splice(conflictIndex, 1);
        } else {
          const conflict: Conflict = { topic: topicId, field, newest: next, other: current };
          if (conflictIndex !== -1) {
            conflicts[conflictIndex] = conflict;
          } else {
            conflicts.push(conflict);
          }
        }
        topic[field] = next;
      }
    }
  }

  for (const draft of drafts) {
    if (draft.parts === undefined) continue;
    const topicId = presentName(draft.topic, renamed);
    const topic = topicOf(topics, topicId);
    if (topic === undefined || topic.parts.length > 0) continue;
    topic.parts = draft.parts.map(clonePart);
    topic.checked = false;
  }

  return { order, topics, dropped, conflicts };
}
/** The present name of a topic. A circle of names ends at the first one that comes back. */
export function presentName(id: string, renamed: Readonly<Record<string, string>>): string {
  const visited = new Set<string>();
  let name = id;
  while (!visited.has(name)) {
    visited.add(name);
    const next = Object.hasOwn(renamed, name) ? renamed[name] : undefined;
    if (next === undefined) break;
    name = next;
  }
  return name;
}
/** Codes of changes that a later undo took back. */
export function undoneCodes(entries: readonly Entry[]): ReadonlySet<Code> {
  const files = new Map<string, AnyFile>(entries.map((entry) => [entry.file.code, entry.file]));
  const undone = new Set<Code>();
  for (const { file } of entries) {
    if (file.kind !== 'change' || file.do !== 'undo') continue;
    const target = files.get(file.of);
    // A target that isn't here may still be loading, so its undo counts already
    if (target !== undefined) {
      if (target.kind === 'change' && target.do === 'undo') continue;
      if (momentOf(file.at) < momentOf(target.kind === 'lesson' ? target.from : target.at)) continue;
    }
    undone.add(file.of);
  }
  return undone;
}

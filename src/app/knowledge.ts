import { collectAnswers, openCorrections } from '../core/answers.ts';
import type { Answer, Correction } from '../core/answers.ts';
import { baseCode } from '../core/ids.ts';
import { currentList, presentName } from '../core/list.ts';
import type { CurrentList } from '../core/list.ts';
import { toJudge } from '../core/look.ts';
import { readMarks } from '../core/marks.ts';
import { currentModels } from '../core/models.ts';
import type { ModelSettings } from '../core/models.ts';
import { replay } from '../core/replay.ts';
import { ownServices } from '../core/services.ts';
import type { OwnService } from '../core/services.ts';
import { firstSentence } from '../core/text.ts';
import { momentOf } from '../core/time.ts';
import type { Day, ListFile, ModelsFile, Stamp, Topic, TopicStates } from '../core/types.ts';
import type { Gathered } from '../io/sync.ts';

/** Everything the screens and the lesson need to know, worked out from all files. Never stored as truth, only as a picture to show first. */
export interface Knowledge {
  /** What it was worked out from */
  known: Gathered;
  /** The published list, or the starter before anything is connected */
  source: ListFile;
  list: CurrentList;
  states: TopicStates;
  settings: ModelSettings;
  /** The services that the person added. Their keys aren't here: each device has its own */
  services: OwnService[];
  corrections: Correction[];
  last_lesson: Day | null;
  rules: string;
  draft: string;
  look: string;
  /** All codes ever used, so a new one is never the same */
  codes: ReadonlySet<string>;
  /** Wrong ideas by topic: their words at points marked x that were not right on a later day. Newest first. */
  earlier: Record<string, { on: Day; said: string }[]>;
  /** First sentence of the last explanation, by the present key_id of the question */
  explained: Record<string, string>;
  /** Lessons that wait for a second look, oldest first */
  unchecked: { path: string; at: Stamp }[];
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function codeInPath(path: string): string {
  const lastSlash = path.lastIndexOf('/');
  const name = path.slice(lastSlash + 1);
  return name.split('-').slice(2).join('-');
}

function buildPresentKeyIds(topics: readonly Topic[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const topic of topics) {
    for (const part of topic.parts) {
      for (const question of [part.first, part.then]) {
        map.set(question.key_id, question.key_id);
        for (const [oldId, fate] of Object.entries(question.was)) {
          if (fate === 'reworded') {
            map.set(oldId, question.key_id);
          }
        }
      }
    }
  }
  return map;
}

function questionOf(answer: Answer, presentKeyIds: ReadonlyMap<string, string>): string | null {
  const { key_id, points } = answer.turn;
  if (key_id !== undefined) {
    const present = presentKeyIds.get(key_id);
    return present === undefined ? null : `k:${present}`;
  }
  if (points !== undefined && points.length > 0) {
    return `p:${JSON.stringify([answer.topic, points])}`;
  }
  return null;
}

function hasXMark(marks: string | undefined): boolean {
  if (marks === undefined) return false;
  return Object.values(readMarks(marks)).includes('x');
}

function explainedKeyId(answer: Answer, presentKeyIds: ReadonlyMap<string, string>): string | null {
  if (answer.turn.question === 'own') return null;
  const rawId = answer.turn.question === 'again' ? answer.turn.points?.[0]?.split('.')[0] : answer.turn.key_id;
  if (rawId === undefined) return null;
  return presentKeyIds.get(rawId) ?? null;
}

export function workOut(known: Gathered, starter: ListFile, models: ModelsFile): Knowledge {
  const source = known.list ?? starter;
  const entries = known.entries;

  const codes = new Set<string>();
  let last_lesson: Day | null = null;
  const answered = new Set<string>();
  const judgedByLesson = new Map<string, Set<number>>();

  for (const { path, file } of entries) {
    const code = codeInPath(path);
    if (code !== '') codes.add(baseCode(code));

    if (file.kind === 'lesson') {
      if (last_lesson === null || file.day > last_lesson) {
        last_lesson = file.day;
      }
      if (file.turns.length > 0) {
        answered.add(presentName(file.topic, source.renamed));
      }
    } else if (file.kind === 'look') {
      let seen = judgedByLesson.get(file.lesson);
      if (seen === undefined) {
        seen = new Set<number>();
        judgedByLesson.set(file.lesson, seen);
      }
      for (const item of file.judged) {
        seen.add(item.n);
      }
    }
  }

  const list = currentList({
    list: source,
    starter,
    syllabus: known.syllabus,
    entries,
    answered,
  });

  const answerKnown = {
    entries,
    settled: known.settled?.settled ?? [],
    renamed: source.renamed,
  };
  const answers = collectAnswers(answerKnown);
  const corrections = openCorrections(answerKnown);
  const topics = Object.values(list.topics);
  const states = replay(answers, topics, source.confirmed);
  const settings = currentModels(entries, models);

  const rules = source.rules !== '' ? source.rules : starter.rules;
  const draft = source.draft !== '' ? source.draft : starter.draft;
  const look = source.look !== '' ? source.look : starter.look;

  const presentKeyIds = buildPresentKeyIds(topics);
  const latestRightDay = new Map<string, Day>();
  for (const answer of answers) {
    if (answer.verdict !== 'right') continue;
    const question = questionOf(answer, presentKeyIds);
    if (question === null) continue;
    const held = latestRightDay.get(question);
    if (held === undefined || answer.day > held) {
      latestRightDay.set(question, answer.day);
    }
  }

  const earlierMap = new Map<string, { on: Day; said: string }[]>();
  const explainedMap = new Map<string, string>();
  for (let i = answers.length - 1; i >= 0; i--) {
    const answer = answers[i];
    if (answer === undefined) continue;

    const said = answer.turn.said;
    if (said !== undefined && said.trim() !== '' && hasXMark(answer.turn.marks)) {
      const question = questionOf(answer, presentKeyIds);
      if (question !== null) {
        const rightDay = latestRightDay.get(question);
        if (rightDay === undefined || rightDay <= answer.day) {
          let items = earlierMap.get(answer.topic);
          if (items === undefined) {
            items = [];
            earlierMap.set(answer.topic, items);
          }
          items.push({ on: answer.day, said });
        }
      }
    }

    const reply = answer.turn.reply;
    if (answer.turn.result === 'explained' && reply !== undefined && reply.trim() !== '') {
      const keyId = explainedKeyId(answer, presentKeyIds);
      if (keyId !== null && !explainedMap.has(keyId)) {
        const sentence = firstSentence(reply);
        if (sentence !== '') {
          explainedMap.set(keyId, sentence);
        }
      }
    }
  }

  const earlier: Record<string, { on: Day; said: string }[]> = Object.fromEntries(earlierMap);
  const explained: Record<string, string> = Object.fromEntries(explainedMap);

  const pending: { path: string; at: Stamp; moment: number }[] = [];
  for (const { path, file, old } of entries) {
    if (file.kind !== 'lesson' || old || file.where === 'memory') continue;
    const topicId = presentName(file.topic, source.renamed);
    const topic = Object.hasOwn(list.topics, topicId) ? list.topics[topicId] : undefined;
    if (topic === undefined) continue;
    const needed = toJudge(file, [topic]);
    const judged = judgedByLesson.get(file.code);
    if (needed.some((n) => judged === undefined || !judged.has(n))) {
      pending.push({ path, at: file.from, moment: momentOf(file.from) });
    }
  }
  pending.sort((a, b) => a.moment - b.moment || compareText(a.path, b.path));
  const unchecked = pending.map(({ path, at }) => ({ path, at }));

  return {
    known,
    source,
    list,
    states,
    settings,
    services: ownServices(entries),
    corrections,
    last_lesson,
    rules,
    draft,
    look,
    codes,
    earlier,
    explained,
    unchecked,
  };
}

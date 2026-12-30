import { collectAnswers } from '../core/answers.ts';
import type { Answer, Correction } from '../core/answers.ts';
import { baseCode } from '../core/ids.ts';
import { presentName } from '../core/list.ts';
import type { ListedTopic } from '../core/list.ts';
import { standing } from '../core/pick.ts';
import { words } from '../core/text.ts';
import { momentOf } from '../core/time.ts';
import type {
  Day,
  Entry,
  LessonFile,
  Level,
  PartState,
  SettledEntry,
  Stamp,
  SyllabusFile,
  SyllabusRow,
  TopicState,
  TopicStates,
  Turn,
} from '../core/types.ts';
import type { Knowledge } from './knowledge.ts';

const MS_PER_MINUTE = 60_000;
const TEN_MINUTES_MS = 10 * MS_PER_MINUTE;
const ONE_HOUR_MS = 60 * MS_PER_MINUTE;
const MAX_RESULTS = 20;

export interface Known {
  entries: readonly Entry[];
  settled: readonly SettledEntry[];
  syllabus: SyllabusFile | null;
  knowledge: Knowledge;
}
export interface NotebookEntry {
  /** Lesson file and number, together never twice */
  path: string;
  n: number;
  at: Stamp;
  day: Day;
  topic: string;
  title: string;
  /** null: the text isn't on this device yet */
  asked: string | null;
  said: string | null;
  reply: string | null;
  /** The words for the short line beside it */
  stands: 'right' | 'not yet' | 'explained' | 'said back' | 'question' | 'objection' | 'skipped' | 'unclear' | 'got it' | 'shaky' | 'not judged yet' | 'taken back' | 'counted again';
  seems_wrong: boolean;
  /** Right, before the hint was shown for this question and before an explanation: try 1 or 2 */
  alone: boolean;
  model: string | null;
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function compareTextDesc(a: string, b: string): number {
  if (a === b) return 0;
  return b < a ? -1 : 1;
}

function lessonFilesOnce(entries: readonly Entry[]): { path: string; file: LessonFile }[] {
  const map = new Map<string, { path: string; file: LessonFile; old: boolean }>();
  for (const entry of entries) {
    if (entry.file.kind !== 'lesson') continue;
    const held = map.get(entry.path);
    if (held === undefined || (held.old && !entry.old)) {
      map.set(entry.path, { path: entry.path, file: entry.file, old: entry.old });
    }
  }
  return [...map.values()].map(({ path, file }) => ({ path, file }));
}

function buildSyllabusMap(
  syllabus: SyllabusFile | null,
  renamed: Readonly<Record<string, string>>,
): Map<string, SyllabusRow> {
  const map = new Map<string, SyllabusRow>();
  if (syllabus === null) return map;
  for (const row of syllabus.topics) {
    const id = presentName(row[0], renamed);
    if (!map.has(id)) map.set(id, row);
  }
  return map;
}

function listedTopicOf(topics: Readonly<Record<string, ListedTopic>>, id: string): ListedTopic | undefined {
  return Object.hasOwn(topics, id) ? topics[id] : undefined;
}

function topicStateOf(states: TopicStates, id: string): TopicState | undefined {
  return Object.hasOwn(states, id) ? states[id] : undefined;
}

function titleOf(
  id: string,
  topics: Readonly<Record<string, ListedTopic>>,
  syllabusMap: ReadonlyMap<string, SyllabusRow>,
): string {
  const listed = listedTopicOf(topics, id);
  if (listed !== undefined) return listed.title;
  const row = syllabusMap.get(id);
  if (row !== undefined) return row[1];
  return id;
}

function subjectOf(
  id: string,
  topics: Readonly<Record<string, ListedTopic>>,
  syllabusMap: ReadonlyMap<string, SyllabusRow>,
): string {
  const row = syllabusMap.get(id);
  if (row !== undefined) return row[2];
  const listed = listedTopicOf(topics, id);
  if (listed !== undefined) return listed.subject;
  return '';
}

function matchesWords(queryWords: readonly string[], textWords: readonly string[]): boolean {
  return queryWords.every((q) => textWords.some((t) => t.startsWith(q)));
}

function standsOf(turn: Turn, answer: Answer | undefined): NotebookEntry['stands'] {
  if (answer !== undefined) {
    if (answer.taken_back) return 'taken back';
    if (
      turn.judged_by === 'tutor' &&
      (answer.forgiven ||
        (answer.verdict === 'right' && (turn.result === 'not yet' || turn.result === 'explained')))
    ) {
      return 'counted again';
    }
  }
  if (turn.result === 'pasted') {
    if (answer !== undefined && (answer.verdict === 'right' || answer.verdict === 'not yet')) {
      return answer.verdict;
    }
    return 'not judged yet';
  }
  return turn.result;
}

function textOrNull(value: string | undefined): string | null {
  return value === undefined || value === '' ? null : value;
}

function hintKey(turn: Turn): string {
  return `${turn.question}\0${turn.key_id ?? ''}`;
}

/** All answers of one month, newest first. Entries with texts win over the same ones from history. */
export function notebook(known: Known, month: string): NotebookEntry[] {
  const renamed = known.knowledge.source.renamed;
  const topics = known.knowledge.list.topics;
  const syllabusMap = buildSyllabusMap(known.syllabus, renamed);

  const answers = collectAnswers({
    entries: known.entries,
    settled: known.settled,
    renamed,
  });
  const answerMap = new Map<string, Answer>();
  for (const answer of answers) {
    answerMap.set(`${answer.lesson}/${String(answer.n)}`, answer);
  }

  const collected: { moment: number; entry: NotebookEntry }[] = [];
  for (const { path, file } of lessonFilesOnce(known.entries)) {
    if (file.day.slice(0, 7) !== month) continue;
    const topic = presentName(file.topic, renamed);
    const title = titleOf(topic, topics, syllabusMap);
    const code = baseCode(file.code);

    const orderedTurns = [...file.turns].sort((a, b) => a.n - b.n);
    const hinted = new Set<string>();
    for (const turn of orderedTurns) {
      const key = hintKey(turn);
      const answer = answerMap.get(`${code}/${String(turn.n)}`);
      const alone = turn.result === 'right' && (turn.try ?? 1) < 3 && !hinted.has(key);
      if (turn.then_shown === 'hint') hinted.add(key);

      collected.push({
        moment: momentOf(turn.at),
        entry: {
          path,
          n: turn.n,
          at: turn.at,
          day: file.day,
          topic,
          title,
          asked: textOrNull(turn.asked),
          said: textOrNull(turn.said),
          reply: textOrNull(turn.reply),
          stands: standsOf(turn, answer),
          seems_wrong: turn.seems_wrong === true,
          alone,
          model: turn.tutor?.model ?? file.tutor?.model ?? null,
        },
      });
    }
  }

  collected.sort(
    (a, b) => b.moment - a.moment || compareTextDesc(a.entry.path, b.entry.path) || b.entry.n - a.entry.n,
  );
  return collected.map((item) => item.entry);
}

/** Months that hold any answer, newest first. */
export function months(known: Known): string[] {
  const found = new Set<string>();
  for (const { file } of lessonFilesOnce(known.entries)) {
    if (file.turns.length > 0) {
      found.add(file.day.slice(0, 7));
    }
  }
  return [...found].sort(compareTextDesc);
}

/** Every word must be found, in the question, the answer, the reply or the title. */
export function searchNotebook(entries: readonly NotebookEntry[], query: string): NotebookEntry[] {
  const queryWords = words(query);
  if (queryWords.length === 0) return [...entries];
  return entries.filter((entry) => {
    const text = [entry.asked ?? '', entry.said ?? '', entry.reply ?? '', entry.title].join(' ');
    return matchesWords(queryWords, words(text));
  });
}

export interface TopicPage {
  id: string;
  title: string;
  subject: string;
  note: string;
  checked: boolean;
  on_list: boolean;
  due: Day | null;
  /**
   * name: only of parts that are done, because a name like "Copy-on-write" is half the answer. state: null for a part that was never begun.
   * judged: the tutor and level that judged its last result. null: judged by the person or the laptop, or not done.
   */
  parts: { name: string | null; state: PartState | null; judged: { model: string; thinking: Level | null } | null }[];
  needs: { id: string; title: string; standing: 'known' | 'unknown' | 'open' }[];
  leads_to: { id: string; title: string }[];
  /** Their own words from the newest Say it back, or null */
  sentence: string | null;
  corrections: Correction[];
}

export function topicPage(known: Known, id: string): TopicPage | null {
  const renamed = known.knowledge.source.renamed;
  const topics = known.knowledge.list.topics;
  const syllabusMap = buildSyllabusMap(known.syllabus, renamed);
  const topicId = presentName(id, renamed);

  const listed = listedTopicOf(topics, topicId);
  const row = syllabusMap.get(topicId);
  if (listed === undefined && row === undefined) return null;

  const state = topicStateOf(known.knowledge.states, topicId);
  const topicLessons = lessonFilesOnce(known.entries)
    .filter(({ file }) => presentName(file.topic, renamed) === topicId)
    .map(({ path, file }) => ({ path, file, fromMoment: momentOf(file.from) }))
    .sort((a, b) => a.fromMoment - b.fromMoment || compareText(a.path, b.path));

  const parts = (listed?.parts ?? []).map((part) => {
    const rawState = state?.parts.find((p) => p.name === part.name) ?? null;
    const begun = rawState !== null && (rawState.ends_as !== null || rawState.open !== null || rawState.skipped);
    const hasResult = rawState !== null && rawState.ends_as !== null;

    let judged: { model: string; thinking: Level | null } | null = null;
    if (hasResult && rawState.judged_by === 'tutor' && rawState.model !== null) {
      let thinking: Level | null = null;
      for (const { file } of topicLessons) {
        for (const turn of file.turns) {
          if (turn.about !== part.name) continue;
          const use = turn.tutor ?? file.tutor;
          if (use !== undefined && use.model === rawState.model) {
            thinking = use.thinking;
          }
        }
      }
      judged = { model: rawState.model, thinking };
    }

    return {
      name: hasResult ? part.name : null,
      state: begun ? rawState : null,
      judged,
    };
  });

  const rawNeeds = row !== undefined ? row[3] : (listed?.needs ?? []);
  const needs = rawNeeds.map((needId) => {
    const present = presentName(needId, renamed);
    return {
      id: present,
      title: titleOf(present, topics, syllabusMap),
      standing: standing(present, known.knowledge.states),
    };
  });

  const leads_to: { id: string; title: string }[] = [];
  if (known.syllabus !== null) {
    for (const sRow of known.syllabus.topics) {
      if (leads_to.length >= MAX_RESULTS) break;
      if (sRow[3].some((needId) => presentName(needId, renamed) === topicId)) {
        const sId = presentName(sRow[0], renamed);
        leads_to.push({ id: sId, title: titleOf(sId, topics, syllabusMap) });
      }
    }
  }

  let bestSentence: { moment: number; path: string; n: number; text: string } | null = null;
  for (const { path, file } of topicLessons) {
    for (const turn of file.turns) {
      if (turn.question !== 'topic' || turn.said === undefined) continue;
      const trimmed = turn.said.trim();
      if (trimmed === '') continue;
      const moment = momentOf(turn.at);
      if (
        bestSentence === null ||
        moment > bestSentence.moment ||
        (moment === bestSentence.moment &&
          (compareTextDesc(path, bestSentence.path) < 0 ||
            (path === bestSentence.path && turn.n > bestSentence.n)))
      ) {
        bestSentence = { moment, path, n: turn.n, text: trimmed };
      }
    }
  }

  return {
    id: topicId,
    title: titleOf(topicId, topics, syllabusMap),
    subject: subjectOf(topicId, topics, syllabusMap),
    note: listed?.note ?? '',
    checked: listed?.checked ?? false,
    on_list: known.knowledge.list.order.includes(topicId),
    due: state?.due ?? null,
    parts,
    needs,
    leads_to,
    sentence: bestSentence?.text ?? null,
    corrections: known.knowledge.corrections.filter((c) => c.topic === topicId),
  };
}

export interface MonthPage {
  month: string;
  /** Minutes in all, and of the longest sitting. A gap of more than 10 minutes between two answers doesn't count, one of more than an hour ends the sitting */
  total: number;
  longest: number;
  /** By subject, the most first */
  minutes: { subject: string; minutes: number }[];
  /** Topics whose parts all ended without help, each with a second look or the laptop agreeing, and not all of them confirmed at the laptop */
  ready_for_level: { id: string; title: string }[];
}

export function monthPage(known: Known, month: string): MonthPage {
  const renamed = known.knowledge.source.renamed;
  const topics = known.knowledge.list.topics;
  const syllabusMap = buildSyllabusMap(known.syllabus, renamed);

  const bySubject = new Map<string, number>();
  const allMoments: number[] = [];
  let totalMs = 0;

  for (const { file } of lessonFilesOnce(known.entries)) {
    if (file.day.slice(0, 7) !== month) continue;
    const topicId = presentName(file.topic, renamed);
    const subject = subjectOf(topicId, topics, syllabusMap);
    const moments = [momentOf(file.from), ...file.turns.map((t) => momentOf(t.at)), momentOf(file.to)].sort(
      (a, b) => a - b,
    );
    allMoments.push(...moments);

    let ms = 0;
    for (let i = 1; i < moments.length; i++) {
      const current = moments[i];
      const prev = moments[i - 1];
      if (current === undefined || prev === undefined) continue;
      const gap = current - prev;
      if (gap <= TEN_MINUTES_MS) ms += gap;
    }
    totalMs += ms;
    bySubject.set(subject, (bySubject.get(subject) ?? 0) + ms);
  }

  const minutes: { subject: string; minutes: number }[] = [];
  for (const [subject, ms] of bySubject) {
    const mins = Math.round(ms / MS_PER_MINUTE);
    if (mins > 0) minutes.push({ subject, minutes: mins });
  }
  minutes.sort((a, b) => b.minutes - a.minutes || compareText(a.subject, b.subject));

  allMoments.sort((a, b) => a - b);
  let longestMs = 0;
  let sittingMs = 0;
  for (let i = 1; i < allMoments.length; i++) {
    const current = allMoments[i];
    const prev = allMoments[i - 1];
    if (current === undefined || prev === undefined) continue;
    const gap = current - prev;
    if (gap > ONE_HOUR_MS) {
      if (sittingMs > longestMs) longestMs = sittingMs;
      sittingMs = 0;
    } else if (gap <= TEN_MINUTES_MS) {
      sittingMs += gap;
    }
  }
  if (sittingMs > longestMs) longestMs = sittingMs;

  const ready_for_level: { id: string; title: string }[] = [];
  for (const id of known.knowledge.list.order) {
    const listed = listedTopicOf(topics, id);
    if (listed === undefined || listed.parts.length === 0) continue;
    const state = topicStateOf(known.knowledge.states, id);
    if (state === undefined || state.parts.length === 0) continue;
    const allReady = state.parts.every(
      (p) => p.ends_as === 'confirmed' || (p.ends_as === 'without help' && p.checked),
    );
    const hasUnconfirmed = state.parts.some((p) => p.ends_as !== 'confirmed');
    if (allReady && hasUnconfirmed) {
      ready_for_level.push({ id, title: titleOf(id, topics, syllabusMap) });
    }
  }

  return {
    month,
    total: Math.round(totalMs / MS_PER_MINUTE),
    longest: Math.round(longestMs / MS_PER_MINUTE),
    minutes,
    ready_for_level,
  };
}

export interface Subject {
  name: string;
  topics: { id: string; title: string; standing: 'known' | 'unknown' | 'open'; on_list: boolean }[];
}

/** The whole syllabus by subject, in its own order. */
export function subjects(known: Known): Subject[] {
  const renamed = known.knowledge.source.renamed;
  const topics = known.knowledge.list.topics;
  const syllabusMap = buildSyllabusMap(known.syllabus, renamed);
  const onListSet = new Set(known.knowledge.list.order);
  const inSyllabus = new Set<string>();
  const subjectMap = new Map<string, Subject>();

  if (known.syllabus !== null) {
    for (const sRow of known.syllabus.topics) {
      const id = presentName(sRow[0], renamed);
      inSyllabus.add(id);
      const name = sRow[2];
      let subject = subjectMap.get(name);
      if (subject === undefined) {
        subject = { name, topics: [] };
        subjectMap.set(name, subject);
      }
      subject.topics.push({
        id,
        title: titleOf(id, topics, syllabusMap),
        standing: standing(id, known.knowledge.states),
        on_list: onListSet.has(id),
      });
    }
  }

  const result: Subject[] = [...subjectMap.values()];
  const added: Subject['topics'] = [];
  for (const id of known.knowledge.list.order) {
    if (inSyllabus.has(id)) continue;
    added.push({
      id,
      title: titleOf(id, topics, syllabusMap),
      standing: standing(id, known.knowledge.states),
      on_list: true,
    });
  }
  if (added.length > 0) {
    result.push({ name: 'Added by you', topics: added });
  }
  return result;
}

/** For Add: topics of the syllabus and of the list whose title holds every word, titles that begin with the first word first. At most 20. */
export function searchTopics(
  known: Known,
  query: string,
): { id: string; title: string; subject: string; on_list: boolean }[] {
  const queryWords = words(query);
  const firstQuery = queryWords[0];
  if (firstQuery === undefined) return [];

  const renamed = known.knowledge.source.renamed;
  const topics = known.knowledge.list.topics;
  const syllabusMap = buildSyllabusMap(known.syllabus, renamed);
  const onListSet = new Set(known.knowledge.list.order);
  const seen = new Set<string>();
  const prefixMatches: { id: string; title: string; subject: string; on_list: boolean }[] = [];
  const otherMatches: { id: string; title: string; subject: string; on_list: boolean }[] = [];

  const consider = (id: string): void => {
    if (seen.has(id)) return;
    seen.add(id);
    const title = titleOf(id, topics, syllabusMap);
    const titleWords = words(title);
    if (!matchesWords(queryWords, titleWords)) return;
    const item = {
      id,
      title,
      subject: subjectOf(id, topics, syllabusMap),
      on_list: onListSet.has(id),
    };
    const firstTitle = titleWords[0];
    if (firstTitle !== undefined && firstTitle.startsWith(firstQuery)) {
      prefixMatches.push(item);
    } else {
      otherMatches.push(item);
    }
  };

  if (known.syllabus !== null) {
    for (const sRow of known.syllabus.topics) {
      consider(presentName(sRow[0], renamed));
    }
  }
  for (const id of known.knowledge.list.order) {
    consider(id);
  }

  return [...prefixMatches, ...otherMatches].slice(0, MAX_RESULTS);
}

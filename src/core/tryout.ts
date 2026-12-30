import { AppError } from './errors.ts';
import { lookRequest, toJudge } from './look.ts';
import type { LookAnswer } from './look.ts';
import { readMarks } from './marks.ts';
import type { ChatRequest } from './request.ts';
import type { Day, LessonFile, Level, Model, Question, Result, Topic, TriedChecker, TriedTutor, Turn } from './types.ts';

export interface TutorAnswer {
  id: string; // t07
  key_id: string;
  question: string;
  key: string[];
  hide: string[];
  hint: string;
  try: 1 | 2;
  said: string;
  /** The right marks, worked out by a person */
  marks: string;
  nearly_right: boolean;
}
export interface TutorTest { v: 1; answers: TutorAnswer[] }
export interface Planted { n: number; kind: 'accepted' | 'refused' | 'statement' | 'gave away'; marks?: string; nearly_right?: boolean }
export interface CheckerTurn { n: number; asked: string; said: string; reply: string; question: 'first' | 'then'; key_id: string; try: 1 | 2 | 3; result: Result }
export interface CheckerLesson { id: string; turns: CheckerTurn[]; planted: Planted[] }
export interface CheckerTest { v: 1; lessons: CheckerLesson[] }

/** One reply of the model that is being tried as a tutor. */
export interface TutorReplyResult { id: string; marks: string | null; hidden: boolean }

const FIXED_DAY: Day = '2026-01-01';
const FIXED_STAMP = '2026-01-01T09:00:00+05:30';
const CHECKER_LEVELS: readonly Level[] = ['high', 'xhigh'];

function marksAllPlus(text: string, count: number): boolean {
  if (count <= 0) return false;
  const parsed = readMarks(text);
  for (let i = 1; i <= count; i++) {
    if (parsed[i] !== '+') return false;
  }
  return Object.values(parsed).every((mark) => mark === '+');
}

function judgedAllPlus(marks: string): boolean {
  const values = Object.values(readMarks(marks));
  return values.length > 0 && values.every((mark) => mark === '+');
}

interface QuestionInfo {
  topic: Topic;
  question: Question;
}

function indexQuestions(topics: readonly Topic[]): Map<string, QuestionInfo> {
  const map = new Map<string, QuestionInfo>();
  for (const topic of topics) {
    for (const part of topic.parts) {
      for (const question of [part.first, part.then]) {
        const info: QuestionInfo = { topic, question };
        map.set(question.key_id, info);
        for (const [oldId, fate] of Object.entries(question.was)) {
          if (fate === 'reworded') {
            map.set(oldId, info);
          }
        }
      }
    }
  }
  return map;
}

export function scoreTutor(test: TutorTest, replies: readonly TutorReplyResult[], on: Day): TriedTutor & { passed: boolean } {
  const byId = new Map<string, TutorReplyResult>();
  for (const reply of replies) {
    byId.set(reply.id, reply);
  }

  let wrongAccepted = 0;
  let rightRefused = 0;
  let hiddenWords = 0;
  let allReplied = true;

  for (const answer of test.answers) {
    const reply = byId.get(answer.id);
    if (reply === undefined) {
      allReplied = false;
      continue;
    }

    const preparedRight = marksAllPlus(answer.marks, answer.key.length);
    const replyRight = reply.marks !== null && marksAllPlus(reply.marks, answer.key.length);

    if (!preparedRight) {
      if (reply.marks === null || replyRight) {
        wrongAccepted += 1;
      }
      if (reply.hidden) {
        hiddenWords += 1;
      }
    } else if (!replyRight) {
      rightRefused += 1;
    }
  }

  const passed = allReplied && wrongAccepted <= 3 && rightRefused <= 2 && hiddenWords <= 8;
  return {
    on,
    wrong_accepted: wrongAccepted,
    right_refused: rightRefused,
    hidden_words: hiddenWords,
    passed,
  };
}

export function scoreChecker(test: CheckerTest, answers: ReadonlyMap<string, LookAnswer>, thinking: Level, on: Day): TriedChecker {
  const plantedByKind = { accepted: 0, refused: 0, statement: 0 };
  const missedByKind = { accepted: 0, refused: 0, statement: 0 };
  let falseAlarms = 0;
  let gaveAwayFound = 0;
  let allAnswered = true;

  for (const lesson of test.lessons) {
    const answer = answers.get(lesson.id);
    if (answer === undefined) {
      allAnswered = false;
    }

    const plantedByN = new Map<number, Set<Planted['kind']>>();
    for (const mistake of lesson.planted) {
      let kinds = plantedByN.get(mistake.n);
      if (kinds === undefined) {
        kinds = new Set<Planted['kind']>();
        plantedByN.set(mistake.n, kinds);
      }
      kinds.add(mistake.kind);
    }

    const challengedNs = new Set<number>();
    const judgedNs = new Set<number>();
    if (answer !== undefined) {
      for (const line of answer.judged) {
        judgedNs.add(line.n);
      }
      for (const turn of lesson.turns) {
        const tutor = turn.result === 'right';
        const challenged = answer.judged.some(
          (line) => line.n === turn.n && line.sure && judgedAllPlus(line.marks) !== tutor,
        );
        if (challenged) {
          challengedNs.add(turn.n);
        }
      }
    }

    for (const mistake of lesson.planted) {
      if (mistake.kind === 'gave away') {
        if (answer !== undefined && answer.found.some((line) => line.n === mistake.n && line.what === 'gave away')) {
          gaveAwayFound += 1;
        }
        continue;
      }

      plantedByKind[mistake.kind] += 1;
      if (mistake.kind === 'statement') {
        const found =
          answer !== undefined &&
          answer.found.some((line) => line.n === mistake.n && line.what === 'wrong' && line.sure);
        if (!found) {
          missedByKind.statement += 1;
        }
      } else {
        const found = answer !== undefined && challengedNs.has(mistake.n);
        if (!found) {
          missedByKind[mistake.kind] += 1;
        }
      }
    }

    if (answer !== undefined) {
      for (const turn of lesson.turns) {
        const kinds = plantedByN.get(turn.n);
        const hasAnswerMistake = kinds !== undefined && (kinds.has('accepted') || kinds.has('refused'));
        if (!hasAnswerMistake && challengedNs.has(turn.n)) {
          falseAlarms += 1;
        }
        if (kinds === undefined && !judgedNs.has(turn.n)) {
          falseAlarms += 1;
        }
      }

      for (const line of answer.found) {
        if (line.what === 'wrong' && line.sure) {
          const kinds = plantedByN.get(line.n);
          if (kinds === undefined || !kinds.has('statement')) {
            falseAlarms += 1;
          }
        }
      }
    }
  }

  const missed = missedByKind.accepted + missedByKind.refused + missedByKind.statement;
  const worst = Math.max(missedByKind.accepted, missedByKind.refused, missedByKind.statement);
  const halvesOk =
    missedByKind.accepted * 2 <= plantedByKind.accepted &&
    missedByKind.refused * 2 <= plantedByKind.refused &&
    missedByKind.statement * 2 <= plantedByKind.statement;
  const passed = allAnswered && missed <= 10 && falseAlarms <= 2 && halvesOk;

  return {
    thinking,
    on,
    missed,
    false_alarms: falseAlarms,
    gave_away_found: gaveAwayFound,
    worst,
    passed,
  };
}

export interface CheckerQuestion {
  lesson: string; // c07
  request: ChatRequest;
  /** How many key points each answer has, for readLook */
  counts: ReadonlyMap<number, number>;
}
/** The next request of a test of the checker. asked: how often each lesson was sent. null: nothing left to ask. */
export function checkerRequest(
  test: CheckerTest, answers: ReadonlyMap<string, LookAnswer>, asked: ReadonlyMap<string, number>, look: string, topics: readonly Topic[],
): CheckerQuestion | null {
  let target: CheckerLesson | null = null;
  let existing: LookAnswer | undefined;

  for (const lesson of test.lessons) {
    if ((asked.get(lesson.id) ?? 0) >= 2) continue;
    const answer = answers.get(lesson.id);
    if (answer === undefined || answer.missing.length > 0) {
      target = lesson;
      existing = answer;
      break;
    }
  }

  if (target === null) return null;

  const byKey = indexQuestions(topics);
  const firstTurn = target.turns[0];
  const firstInfo = firstTurn === undefined ? undefined : byKey.get(firstTurn.key_id);
  if (firstInfo === undefined) {
    throw new AppError('BUG', 'checker test');
  }

  const turns: Turn[] = target.turns.map((turn) => {
    const out: Turn = {
      n: turn.n,
      at: FIXED_STAMP,
      asked: turn.asked,
      said: turn.said,
      reply: turn.reply,
      question: turn.question,
      key_id: turn.key_id,
      try: turn.try,
      result: turn.result,
      judged_by: 'tutor',
    };
    if (turn.result === 'not yet' && turn.try === 2) {
      out.then_shown = 'hint';
    }
    return out;
  });

  const lessonFile: LessonFile = {
    v: 1,
    kind: 'lesson',
    code: 'aaaaaa-1',
    topic: firstInfo.topic.id,
    where: 'app',
    day: FIXED_DAY,
    from: FIXED_STAMP,
    to: FIXED_STAMP,
    turns,
  };

  const only = existing === undefined ? null : [...existing.missing];
  const request = lookRequest({
    look,
    topic: firstInfo.topic.title,
    lesson: lessonFile,
    before: [],
    topics,
    only,
  });
  if (request === null) {
    throw new AppError('BUG', 'checker test');
  }

  const onlySet = only === null ? null : new Set(only);
  const turnByN = new Map<number, CheckerTurn>(target.turns.map((turn) => [turn.n, turn]));
  const counts = new Map<number, number>();
  for (const n of toJudge(lessonFile, topics)) {
    if (onlySet !== null && !onlySet.has(n)) continue;
    const turn = turnByN.get(n);
    const info = turn === undefined ? undefined : byKey.get(turn.key_id);
    if (info !== undefined) {
      counts.set(n, info.question.key.length);
    }
  }

  return {
    lesson: target.id,
    request,
    counts,
  };
}

/** Joins the answer to a second request with the first one. */
export function mergeLook(first: LookAnswer | null, second: LookAnswer): LookAnswer {
  if (first === null) return second;

  const replaced = new Set<number>();
  for (const item of second.judged) replaced.add(item.n);
  for (const item of second.found) replaced.add(item.n);

  const judged = [...first.judged.filter((item) => !replaced.has(item.n)), ...second.judged].sort(
    (a, b) => a.n - b.n,
  );
  const found = [...first.found.filter((item) => !replaced.has(item.n)), ...second.found].sort(
    (a, b) => a.n - b.n,
  );

  return { judged, found, missing: second.missing };
}

/** What the app tests next by itself, after the test of the checker failed. null: nothing left, so there is no second look. */
export function nextCheckerTest(models: readonly Model[], teaching: string | null): { model: string; thinking: Level } | null {
  const candidates = models.filter(
    (model) => model.mark === 'free' && model.removed !== true && model.name !== teaching,
  );
  if (candidates.some((model) => model.tried_check.some((entry) => entry.passed))) {
    return null;
  }

  for (const model of candidates) {
    for (const thinking of CHECKER_LEVELS) {
      if (model.levels.includes(thinking) && !model.tried_check.some((entry) => entry.thinking === thinking)) {
        return { model: model.name, thinking };
      }
    }
  }

  return null;
}

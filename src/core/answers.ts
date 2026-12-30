import { baseCode } from './ids.ts';
import { presentName, undoneCodes } from './list.ts';
import { readMarks } from './marks.ts';
import { momentOf } from './time.ts';
import type { Code, Day, Entry, LessonFile, LookFile, SettledEntry, Stamp, Turn, Verdict } from './types.ts';

/** One answer after every check and correction has been worked in. */
export interface Answer {
  /** Under its present name */
  topic: string;
  lesson: Code;
  n: number;
  at: Stamp;
  /** The day on which the sitting began */
  day: Day;
  where: 'app' | 'memory' | 'chatgpt';
  turn: Turn;
  /** The model that judged it, or null */
  model: string | null;
  /** none: a question, an objection, an unclear answer, a voided one or a forgiven miss */
  verdict: 'right' | 'not yet' | 'explained' | 'skipped' | 'got it' | 'shaky' | 'pasted' | 'none';
  by: 'tutor' | 'checked' | 'you' | 'laptop';
  /** The tutor accepted it, and it was not right */
  taken_back: boolean;
  /** The tutor refused it, and a look or a void took that miss away. If the person or the laptop says right, it is right instead */
  forgiven: boolean;
  /** The tutor's reply to it holds a wrong statement */
  statement_wrong: boolean;
  /** The tutor's reply to it gave a key point away */
  gave_away: boolean;
  /** The person no longer trusts the model that judged it */
  distrusted: boolean;
}
export interface Known {
  entries: readonly Entry[];
  settled: readonly SettledEntry[];
  renamed: Readonly<Record<string, string>>;
}
/** Models whose results don't count at the moment, by role, with the moment up to which they don't. The order of entries must not matter. */
export function distrusted(entries: readonly Entry[]): { model: string; role: 'teach' | 'check'; until: number }[] {
  const undone = undoneCodes(entries);
  const newest = new Map<string, { model: string; role: 'teach' | 'check'; at: number; trusted: boolean }>();
  for (const { file } of entries) {
    if (file.kind !== 'change' || (file.do !== 'distrust' && file.do !== 'trust') || undone.has(file.code)) continue;
    const pair = JSON.stringify([file.role, file.model]);
    const at = momentOf(file.at);
    const trusted = file.do === 'trust';
    const held = newest.get(pair);
    if (held === undefined || at > held.at || (at === held.at && trusted)) {
      newest.set(pair, { model: file.model, role: file.role, at, trusted });
    }
  }
  return [...newest]
    .sort(([a], [b]) => compareText(a, b))
    .flatMap(([, last]) => (last.trusted ? [] : [{ model: last.model, role: last.role, until: last.at }]));
}

function compareText(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** What a look, the person or the laptop says about an answer */
interface Ruling {
  by: 'checked' | 'you' | 'laptop';
  says: Exclude<Verdict, 'later'>;
}
/** The decisions of the person and the laptop about one answer or about the statements in its reply */
interface Decisions {
  laptop?: Ruling & { at: number };
  you?: Ruling & { at: number };
  /** One of them was "later" */
  later: boolean;
}
interface CountingLook {
  path: string;
  at: number;
  file: LookFile;
}
/** An answer with everything that the corrections need too */
interface Worked {
  answer: Answer;
  moment: number;
  lesson_path: string;
  /** The counting looks at its lesson part, newest first */
  looks: readonly CountingLook[];
  /** The newest of them that says something about this answer */
  look: { from: CountingLook; right: boolean } | null;
  decided: Decisions;
  statement: Decisions;
}

/** The same path twice is one file. In the order of the paths. */
function onePerPath(entries: readonly Entry[]): Entry[] {
  const files = new Map<string, Entry>();
  for (const entry of entries) {
    const held = files.get(entry.path);
    if (held === undefined || (entry.old && !held.old)) files.set(entry.path, entry);
  }
  return [...files.values()].sort((a, b) => compareText(a.path, b.path));
}

const decisionKey = (lesson: Code, n: number, what: SettledEntry['what']): string => `${lesson}/${String(n)}/${what}`;

/** files must be in the order of their paths: of equal moments the later one then wins. */
function readDecisions(files: readonly Entry[], settled: readonly SettledEntry[]): ReadonlyMap<string, Decisions> {
  const all = new Map<string, Decisions>();
  const add = (entry: SettledEntry, by: 'you' | 'laptop'): void => {
    const key = decisionKey(entry.lesson, entry.n, entry.what);
    const decisions = all.get(key) ?? { later: false };
    all.set(key, decisions);
    if (entry.verdict === 'later') {
      decisions.later = true;
      return;
    }
    const at = momentOf(entry.at);
    const held = decisions[by];
    if (held === undefined || at >= held.at) decisions[by] = { by, says: entry.verdict, at };
  };
  for (const entry of settled) {
    if (entry.by === 'laptop') add(entry, 'laptop');
  }
  for (const { file } of files) {
    if (file.kind === 'settle') add(file, 'you');
  }
  return all;
}

/** By the code of the lesson part, newest first, without those of a checker that is distrusted. */
function countingLooks(files: readonly Entry[], until: ReadonlyMap<string, number>): ReadonlyMap<string, CountingLook[]> {
  const all = new Map<string, CountingLook[]>();
  for (const { path, file } of files) {
    if (file.kind !== 'look') continue;
    const at = momentOf(file.at);
    const limit = until.get(file.by.model);
    if (limit !== undefined && at <= limit) continue;
    const looks = all.get(file.lesson) ?? [];
    looks.push({ path, at, file });
    all.set(file.lesson, looks);
  }
  for (const looks of all.values()) looks.sort((a, b) => b.at - a.at || compareText(b.path, a.path));
  return all;
}

function newestSaying(looks: readonly CountingLook[], n: number): Worked['look'] {
  for (const look of looks) {
    const line = look.file.judged.find((judged) => judged.n === n && judged.sure && !judged.marks.includes('?'));
    if (line !== undefined) {
      return { from: look, right: Object.values(readMarks(line.marks)).every((mark) => mark === '+') };
    }
  }
  return null;
}

function outcome(turn: Turn, ruling: Ruling | null): Pick<Answer, 'verdict' | 'taken_back' | 'forgiven'> {
  const plain = (verdict: Answer['verdict']) => ({ verdict, taken_back: false, forgiven: false });
  const t = turn.result;
  if (t === 'said back' || t === 'question' || t === 'objection' || t === 'unclear') return plain('none');
  if (ruling === null) return plain(t);
  const missed = t === 'not yet' || t === 'explained';
  if (ruling.says === 'void') return { ...plain('none'), forgiven: missed };
  if (t === 'got it' || t === 'shaky' || t === 'skipped') return plain(t);
  if (ruling.says === 'right') {
    // A look only takes a miss away. The person and the laptop can make it right
    if (ruling.by === 'checked' && missed) return { ...plain('none'), forgiven: true };
    return plain('right');
  }
  if (t === 'right') return { ...plain('not yet'), taken_back: true };
  if (t === 'pasted') return plain(turn.chat_app === 'explained' ? 'explained' : 'not yet');
  return plain(t);
}

/** Every turn of every lesson, each answer once, with the file it counts from. */
function turnsOnce(files: readonly Entry[]): { path: string; lesson: LessonFile; turn: Turn }[] {
  const all = new Map<string, { path: string; lesson: LessonFile; turn: Turn }>();
  // Published files first: a file that comes later can't replace them. The paths stay in order within both groups
  for (const { path, file } of [...files].sort((a, b) => Number(b.old) - Number(a.old))) {
    if (file.kind !== 'lesson') continue;
    for (const turn of file.turns) {
      const key = `${baseCode(file.code)}/${String(turn.n)}`;
      if (!all.has(key)) all.set(key, { path, lesson: file, turn });
    }
  }
  return [...all.values()];
}

/** All answers in the order they were given, with what was found and decided about each. */
function workThrough(known: Known): Worked[] {
  const files = onePerPath(known.entries);
  const untilTeach = new Map<string, number>();
  const untilCheck = new Map<string, number>();
  for (const { model, role, until } of distrusted(files)) {
    (role === 'teach' ? untilTeach : untilCheck).set(model, until);
  }
  const decisions = readDecisions(files, known.settled);
  const looksOf = countingLooks(files, untilCheck);

  const worked = turnsOnce(files).map(({ path, lesson, turn }): Worked => {
    const code = baseCode(lesson.code);
    const moment = momentOf(turn.at);
    const looks = looksOf.get(lesson.code) ?? [];
    const look = newestSaying(looks, turn.n);
    const decided = decisions.get(decisionKey(code, turn.n, 'answer')) ?? { later: false };
    const statement = decisions.get(decisionKey(code, turn.n, 'statement')) ?? { later: false };

    const byHand = decided.laptop ?? decided.you;
    const ruling: Ruling | null = byHand ?? (look === null ? null : { by: 'checked', says: look.right ? 'right' : 'not yet' });
    const model = turn.tutor?.model ?? lesson.tutor?.model ?? null;
    const limit = model === null ? undefined : untilTeach.get(model);
    const statementByHand = statement.laptop ?? statement.you;
    const found = (what: 'wrong' | 'gave away'): boolean =>
      looks.some(({ file }) => file.found.some((line) => line.n === turn.n && line.sure && line.what === what));

    const answer: Answer = {
      topic: presentName(lesson.topic, known.renamed),
      lesson: code,
      n: turn.n,
      at: turn.at,
      day: lesson.day,
      where: lesson.where,
      turn,
      model,
      ...outcome(turn, ruling),
      by: ruling?.by ?? (turn.judged_by === 'you' ? 'you' : 'tutor'),
      statement_wrong: statementByHand === undefined ? found('wrong') : statementByHand.says === 'not yet',
      gave_away: found('gave away'),
      distrusted: turn.judged_by === 'tutor' && byHand === undefined && limit !== undefined && moment <= limit,
    };
    return { answer, moment, lesson_path: path, looks, look, decided, statement };
  });

  return worked.sort(
    (a, b) => a.moment - b.moment || compareText(a.answer.lesson, b.answer.lesson) || a.answer.n - b.answer.n,
  );
}

/** All answers in the order they were given. The order of entries must not matter. */
export function collectAnswers(known: Known): Answer[] {
  return workThrough(known).map((one) => one.answer);
}

export interface Correction {
  lesson: Code;
  n: number;
  topic: string;
  /** accepted: it was not right after all. refused: it was right. statement: the tutor said something wrong. */
  kind: 'accepted' | 'refused' | 'statement';
  look_path: string;
  lesson_path: string;
  found_at: Stamp;
  /** The person tapped Keep it for later */
  put_off: boolean;
}
/** Corrections nobody has decided yet, newest first. */
export function openCorrections(known: Known): Correction[] {
  const open: { correction: Correction; found: number }[] = [];
  for (const { answer, lesson_path, looks, look, decided, statement } of workThrough(known)) {
    const t = answer.turn.result;
    // No tutor of this app judged a pasted answer
    if (t === 'pasted') continue;
    const add = (kind: Correction['kind'], from: CountingLook, decisions: Decisions): void => {
      open.push({
        found: from.at,
        correction: {
          lesson: answer.lesson,
          n: answer.n,
          topic: answer.topic,
          kind,
          look_path: from.path,
          lesson_path,
          found_at: from.file.at,
          put_off: decisions.later,
        },
      });
    };
    const undecided = (decisions: Decisions): boolean => decisions.laptop === undefined && decisions.you === undefined;

    if (look !== null && undecided(decided)) {
      if (t === 'right' && !look.right) add('accepted', look.from, decided);
      if ((t === 'not yet' || t === 'explained') && look.right) add('refused', look.from, decided);
    }
    if (undecided(statement)) {
      const from = looks.find(({ file }) =>
        file.found.some((line) => line.n === answer.n && line.sure && line.what === 'wrong'),
      );
      if (from !== undefined) add('statement', from, statement);
    }
  }

  const statementLast = (correction: Correction): number => (correction.kind === 'statement' ? 1 : 0);
  return open
    .sort(
      (a, b) =>
        b.found - a.found ||
        compareText(b.correction.lesson, a.correction.lesson) ||
        b.correction.n - a.correction.n ||
        statementLast(a.correction) - statementLast(b.correction),
    )
    .map((one) => one.correction);
}

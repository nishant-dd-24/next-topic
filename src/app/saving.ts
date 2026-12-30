import { AppError } from '../core/errors.ts';
import { baseCode, newCode, pathOf } from '../core/ids.ts';
import type { ModelSettings } from '../core/models.ts';
import { addUsed } from '../core/money.ts';
import { laterThan, stampFrom } from '../core/time.ts';
import type { AnyFile, Code, LessonFile, ListFile, ModelsFile, ModelUse, Stamp, Turn, Used, UsedKind } from '../core/types.ts';
import type { AiInput, AiReply } from '../io/ai.ts';
import type { Clock } from '../io/clock.ts';
import type { Keys } from '../io/keys.ts';
import type { KeptLesson, OpenAnswer, Store, StoredFile } from '../io/store.ts';
import type { SecondCopy } from '../io/unsent.ts';
import type { Knowledge } from './knowledge.ts';

/** What lessons and background work need from the outside. */
export interface Deps {
  store: Store;
  copy: SecondCopy;
  keys: Keys;
  clock: Clock;
  who: 'phone' | 'laptop';
  ask: (input: AiInput) => Promise<AiReply>;
  /** The topics that come with the app */
  starter: ListFile;
  /** Read anew each time, because a check or the other device may have changed it */
  knowledge: () => Knowledge;
  /** Rupees spent this month on both devices, as far as this one knows, without the open part of a lesson */
  spent_inr: () => number;
  /** A file was written: time to work everything out anew, to send it and to look it over */
  closed: () => void;
}

const USED_KINDS: readonly UsedKind[] = ['teach', 'again', 'look', 'draft', 'test'];

function mergeUsed(base: Used, added: Used): Used {
  let result: Used = { ...base };
  for (const kind of USED_KINDS) {
    const sum = added[kind];
    if (sum !== undefined) {
      result = addUsed(result, kind, sum);
    }
  }
  return result;
}

function hasUsed(used: Used): boolean {
  for (const kind of USED_KINDS) {
    if (used[kind] !== undefined) return true;
  }
  return false;
}

function partFromPath(path: string, code: Code): number | null {
  const slash = path.lastIndexOf('/');
  const name = path.slice(slash + 1);
  const parts = name.split('-');
  if (parts.length !== 4 || parts[2] !== code) return null;
  const raw = parts[3];
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) ? num : null;
}

function sameTutor(a: ModelUse | undefined, b: ModelUse | undefined): boolean {
  if (a === undefined || b === undefined) return false;
  return a.model === b.model && a.thinking === b.thinking;
}

function cleanTurn(raw: OpenAnswer['turn'], fileTutor: ModelUse | undefined): Turn {
  if (raw.result === undefined || raw.judged_by === undefined) {
    throw new AppError('BUG', 'turn');
  }
  const turn: Turn = {
    n: raw.n,
    at: raw.at,
    question: raw.question,
    result: raw.result,
    judged_by: raw.judged_by,
  };
  if (raw.asked !== undefined) turn.asked = raw.asked;
  if (raw.said !== undefined) turn.said = raw.said;
  if (raw.reply !== undefined) turn.reply = raw.reply;
  if (raw.about !== undefined) turn.about = raw.about;
  if (raw.key_id !== undefined) turn.key_id = raw.key_id;
  if (raw.points !== undefined) turn.points = raw.points;
  if (raw.try !== undefined) turn.try = raw.try;
  if (raw.marks !== undefined) turn.marks = raw.marks;
  if (raw.then_shown !== undefined) turn.then_shown = raw.then_shown;
  if (raw.asked_again !== undefined) turn.asked_again = raw.asked_again;
  if (raw.seems_wrong !== undefined) turn.seems_wrong = raw.seems_wrong;
  if (raw.chat_app !== undefined) turn.chat_app = raw.chat_app;
  if (raw.tutor !== undefined && !sameTutor(raw.tutor, fileTutor)) {
    turn.tutor = raw.tutor;
  }
  return turn;
}

function finishUnfinished(answer: OpenAnswer): OpenAnswer {
  const raw = answer.turn;
  const turn: OpenAnswer['turn'] = {
    n: raw.n,
    at: raw.at,
    question: raw.question,
    result: 'unclear',
    judged_by: 'tutor',
  };
  if (raw.asked !== undefined) turn.asked = raw.asked;
  if (raw.said !== undefined) turn.said = raw.said;
  if (raw.about !== undefined) turn.about = raw.about;
  if (raw.key_id !== undefined) turn.key_id = raw.key_id;
  if (raw.points !== undefined) turn.points = raw.points;
  if (raw.try !== undefined) turn.try = raw.try;
  if (raw.marks !== undefined) turn.marks = raw.marks;
  if (raw.then_shown !== undefined) turn.then_shown = raw.then_shown;
  if (raw.asked_again !== undefined) turn.asked_again = raw.asked_again;
  if (raw.seems_wrong !== undefined) turn.seems_wrong = raw.seems_wrong;
  if (raw.chat_app !== undefined) turn.chat_app = raw.chat_app;
  if (raw.tutor !== undefined) turn.tutor = raw.tutor;
  return {
    ...answer,
    done: true,
    turn,
  };
}

function buildLessonFile(
  lesson: OpenAnswer['lesson'],
  fileCode: string,
  from: Stamp,
  to: Stamp,
  turns: Turn[],
  used: Used,
): LessonFile {
  const file: LessonFile = {
    v: lesson.v,
    kind: lesson.kind,
    code: fileCode,
    topic: lesson.topic,
    where: lesson.where,
    day: lesson.day,
    from,
    to,
    turns,
  };
  if (lesson.tutor !== undefined) file.tutor = lesson.tutor;
  if (lesson.stopped !== undefined) file.stopped = lesson.stopped;
  if (lesson.back !== undefined) file.back = lesson.back;
  if (lesson.keys !== undefined) file.keys = lesson.keys;
  if (lesson.pasted !== undefined) file.pasted = lesson.pasted;
  if (hasUsed(used)) file.used = used;
  return file;
}

/** The time to write into a file: now, but never earlier than the last one. */
export async function stamp(deps: Pick<Deps, 'store' | 'clock'>): Promise<Stamp> {
  const moment = deps.clock.now();
  const now = stampFrom(moment, deps.clock.offset(moment));
  let at = now;
  await deps.store.change('last_stamp', (old) => {
    at = laterThan(now, old);
    return at;
  });
  return at;
}

/** A code that nothing has yet. */
export async function freshCode(deps: Pick<Deps, 'store' | 'clock' | 'knowledge'>): Promise<Code> {
  const taken = new Set<string>(deps.knowledge().codes);
  for (const answer of await deps.store.openAnswers()) {
    taken.add(baseCode(answer.code));
  }
  const lesson = await deps.store.get('lesson');
  if (lesson !== null) {
    taken.add(baseCode(lesson.code));
  }
  return newCode(deps.clock.bytes, taken);
}

/** Writes a file in both places. Returns its path. */
export async function writeFile(deps: Pick<Deps, 'store' | 'copy' | 'who' | 'closed'>, file: AnyFile): Promise<string> {
  const path = pathOf(deps.who, file);
  const stored: StoredFile = {
    path,
    text: JSON.stringify(file),
    sent: false,
  };
  await deps.store.putFiles([stored]);
  await deps.copy.putFile(stored);
  deps.closed();
  return path;
}

/** Keeps costs that no file holds yet. */
export async function addLoose(deps: Pick<Deps, 'store'>, used: Used): Promise<void> {
  await deps.store.change('loose', (old) => mergeUsed(old ?? {}, used));
}

/** Hands out those costs and forgets them. Whoever takes them writes them into a file. */
export async function takeLoose(deps: Pick<Deps, 'store'>): Promise<Used> {
  let taken: Used = {};
  await deps.store.change('loose', (old) => {
    taken = old ?? {};
    return {};
  });
  return taken;
}

/** Writes the whole list of models as a new file. Returns its path. */
export async function saveModels(
  deps: Pick<Deps, 'store' | 'copy' | 'who' | 'closed' | 'clock' | 'knowledge'>,
  settings: ModelSettings,
): Promise<string> {
  const used = await takeLoose(deps);
  const code = await freshCode(deps);
  const at = await stamp(deps);
  const file: ModelsFile = {
    v: 1,
    kind: 'models',
    code,
    at,
    ...settings,
    ...(hasUsed(used) ? { used } : {}),
  };
  return writeFile(deps, file);
}

/** The finished answers of one lesson become a closed part. next: what the store keeps as the open lesson afterwards. Returns the path, or null when nothing was finished. */
export async function closePart(
  deps: Pick<Deps, 'store' | 'copy' | 'who' | 'closed'>,
  code: Code,
  used: Used,
  next: KeptLesson | null,
): Promise<string | null> {
  const finished = (await deps.store.openAnswers())
    .filter((answer) => answer.code === code && answer.done)
    .sort((a, b) => a.n - b.n);
  const first = finished[0];
  const last = finished[finished.length - 1];
  if (first === undefined || last === undefined) return null;

  let highest = 0;
  for (const stored of await deps.store.files()) {
    const part = partFromPath(stored.path, code);
    if (part !== null && part > highest) highest = part;
  }
  const partNumber = Math.max(first.lesson.part, highest + 1);
  const fileCode = `${code}-${String(partNumber)}`;
  const turns = finished.map((answer) => cleanTurn(answer.turn, first.lesson.tutor));
  const file = buildLessonFile(first.lesson, fileCode, first.turn.at, last.turn.at, turns, used);

  const numbers = finished.map((answer) => answer.n);
  const path = pathOf(deps.who, file);
  const stored: StoredFile = {
    path,
    text: JSON.stringify(file),
    sent: false,
  };
  await deps.store.closePart(stored, code, numbers, next);
  await deps.copy.putFile(stored);
  await deps.copy.removeAnswers(code, numbers);
  deps.closed();
  return path;
}

/** Answers left open by lessons of other topics become closed parts. null: of all topics. Returns how many parts that were. */
export async function closeLeftovers(
  deps: Pick<Deps, 'store' | 'copy' | 'who' | 'closed'>,
  exceptTopic: string | null,
): Promise<number> {
  const kept = await deps.store.get('lesson');
  const leftovers = (await deps.store.openAnswers()).filter(
    (answer) => exceptTopic === null || answer.lesson.topic !== exceptTopic,
  );
  const codes = new Set<Code>();
  for (const answer of leftovers) {
    codes.add(answer.code);
    if (!answer.done) {
      const finished = finishUnfinished(answer);
      await deps.store.putAnswer(finished);
      await deps.copy.putAnswer(finished);
    }
  }

  let currentKept = kept;
  let count = 0;
  for (const code of codes) {
    if (currentKept !== null && currentKept.code === code) {
      const used =
        currentKept.pending === null
          ? currentKept.used
          : addUsed(currentKept.used, 'teach', currentKept.pending);
      const path = await closePart(deps, code, used, null);
      if (path !== null) {
        currentKept = null;
        count += 1;
      }
    } else {
      const path = await closePart(deps, code, {}, currentKept);
      if (path !== null) count += 1;
    }
  }
  return count;
}

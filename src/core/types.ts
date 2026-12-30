// Every shape the app stores or passes around. Part of the plan: never change this file.
// Texts are optional wherever history/ leaves them out. A missing text is never an empty text.

export type Day = string; // 2026-12-27
export type Stamp = string; // 2026-12-27T08:34:12+05:30
export type Code = string; // k3f9wt, six characters
export type Fate = 'reworded' | 'wrong';

export interface Question {
  ask: string;
  key: string[];
  key_id: string;
  was: Record<string, Fate>;
  hide: string[];
  hint: string;
}
export interface Part {
  name: string;
  first: Question;
  then: Question;
}
export interface Topic {
  id: string;
  title: string;
  subject: string;
  needs: string[];
  checked: boolean;
  parts: Part[]; // empty: a topic without key points
}
export interface Confirmed {
  on: Day;
  due: Day;
  met: boolean;
}

// ---- list/

export interface ListFile {
  v: 1;
  built: Stamp;
  rules: string;
  draft: string;
  look: string;
  order: string[];
  renamed: Record<string, string>;
  confirmed: Record<string, Confirmed>;
  topics: Topic[];
  /** What was done with a topic in the app and is no part of its questions. history/ doesn't keep it. */
  own?: Record<string, OwnTopic>;
}
export interface OwnTopic {
  note?: string;
  added?: Stamp;
  hidden_until?: Day;
  dropped?: true;
}
export type SyllabusRow = [id: string, title: string, subject: string, needs: string[]];
export interface SyllabusFile {
  v: 1;
  topics: SyllabusRow[];
}
export interface SettledEntry {
  at: Stamp;
  lesson: Code;
  n: number;
  what: 'answer' | 'statement';
  verdict: Verdict;
  marks?: string;
  by: 'you' | 'laptop';
  why?: string;
}
export interface SettledFile {
  v: 1;
  settled: SettledEntry[];
}

// ---- lessons/

export type Verdict = 'right' | 'not yet' | 'void' | 'later';
export type QuestionKind = 'first' | 'then' | 'again' | 'own' | 'topic';
export type Result =
  | 'right'
  | 'not yet'
  | 'explained'
  | 'said back'
  | 'unclear'
  | 'question'
  | 'objection'
  | 'skipped'
  | 'got it'
  | 'shaky'
  | 'pasted';
export type Level = 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export interface ModelUse {
  model: string;
  thinking: Level;
}
export type UsedKind = 'teach' | 'again' | 'look' | 'draft' | 'test';
export interface UsedSum {
  in: number;
  out: number;
  usd: number;
  estimated: boolean;
}
export type Used = Partial<Record<UsedKind, UsedSum>>;

export interface Turn {
  n: number;
  at: Stamp;
  asked?: string;
  said?: string;
  reply?: string;
  about?: string;
  question: QuestionKind;
  key_id?: string;
  points?: string[]; // 008645.3, instead of key_id for again and own
  try?: 1 | 2 | 3;
  marks?: string;
  result: Result;
  then_shown?: 'hint';
  judged_by: 'tutor' | 'you';
  asked_again?: number;
  seems_wrong?: boolean;
  chat_app?: 'accepted' | 'asked again' | 'gave a hint' | 'explained';
  tutor?: ModelUse;
}
export interface LessonFile {
  v: 1;
  kind: 'lesson';
  code: string; // k3f9wt-1
  topic: string;
  where: 'app' | 'memory' | 'chatgpt';
  day: Day;
  from: Stamp;
  to: Stamp;
  tutor?: ModelUse;
  turns: Turn[];
  stopped?: string;
  back?: 'pasted' | 'tapped' | 'never';
  keys?: string[];
  pasted?: string;
  used?: Used;
}
export interface LookJudged {
  n: number;
  marks: string;
  sure: boolean;
  why?: string;
}
export interface LookFound {
  n: number;
  what: 'wrong' | 'gave away';
  quote?: string;
  better?: string;
  why?: string;
  sure: boolean;
}
export interface LookFile {
  v: 1;
  kind: 'look';
  code: string; // k3f9wt-2-look
  at: Stamp;
  lesson: string; // k3f9wt-2
  by: ModelUse;
  judged: LookJudged[];
  found: LookFound[];
  used?: Used;
}
export interface SettleFile extends SettledEntry {
  v: 1;
  kind: 'settle';
  code: Code;
  by: 'you';
}
export interface TopicWords {
  title?: string;
  note?: string;
  before?: string | null;
}
export type Change =
  | { do: 'add'; topic: string; now: { title: string; note: string; before: string | null } }
  | { do: 'edit'; topic: string; was: TopicWords; now: TopicWords }
  | { do: 'move'; topic: string; was: { before: string | null }; now: { before: string | null } }
  | { do: 'later'; topic: string; until: Day }
  | { do: 'drop'; topic: string }
  | { do: 'undo'; of: Code }
  | { do: 'service'; title: string; address: string }
  | { do: 'distrust'; model: string; role: 'teach' | 'check' }
  /** Takes every earlier distrust of this model in this role back, however old it is */
  | { do: 'trust'; model: string; role: 'teach' | 'check' };
export type ChangeFile = { v: 1; kind: 'change'; code: Code; at: Stamp } & Change;
export interface DraftFile {
  v: 1;
  kind: 'draft';
  code: Code;
  at: Stamp;
  topic: string;
  by: ModelUse;
  parts?: Part[];
  used?: Used;
}
export interface TriedTutor {
  on: Day;
  /** The level it was tried on, and the average of a reply. Missing in entries from before 1.0 */
  thinking?: Level;
  wait_ms?: number;
  usd?: number;
  wrong_accepted: number;
  right_refused: number;
  hidden_words: number;
}
export interface TriedChecker {
  thinking: Level;
  on: Day;
  missed: number;
  false_alarms: number;
  gave_away_found: number;
  /** The most missed of one kind */
  worst?: number;
  passed: boolean;
}
export interface Model {
  name: string;
  at: Stamp;
  service: string;
  model: string;
  mark: 'free' | 'paid';
  usd_per_million_in?: number;
  usd_per_million_out?: number;
  replies_a_day?: number | null;
  resets?: { at: string; zone: string };
  levels: Level[];
  thinking: Level;
  tried: TriedTutor | null;
  tried_check: TriedChecker[];
  removed?: boolean;
}
export interface ModelsFile {
  v: 1;
  kind: 'models';
  code: Code;
  at: Stamp;
  services: Record<string, { address: string; reports_cost: boolean }>;
  models: Model[];
  teach: string[];
  check: string | null;
  limit_inr: number;
  inr_per_usd: number;
  /** What tests of models and thrown-away drafts cost since the last such file */
  used?: Used;
}
export type AnyFile = LessonFile | LookFile | SettleFile | ChangeFile | DraftFile | ModelsFile;

/** A file with the place it came from: phone/2026-12/27-0834-k3f9wt-1, without lessons/ and .json */
export interface Entry {
  path: string;
  file: AnyFile;
  /** True when it comes from history/: phone.ts has worked it in, and its texts are gone. */
  old: boolean;
}
export interface HistoryFile {
  v: 1;
  month: string;
  files: ({ path: string } & Record<string, unknown>)[];
}

// ---- worked out, never stored

export type EndsAs =
  | 'without help'
  | 'with help'
  | 'explained'
  | 'shaky'
  | 'got it'
  | 'corrected'
  | 'distrusted'
  | 'key wrong'
  | 'confirmed' // answered at the laptop
  | 'missed'; // not answered at the laptop
export interface OpenQuestion {
  question: 'first' | 'then' | 'again';
  try: 1 | 2 | 3;
  hint_shown: boolean;
}
export interface PartState {
  name: string;
  /** Which question comes next. null when both are skipped. */
  asks: 'first' | 'then' | 'again' | null;
  open: OpenQuestion | null;
  ends_as: EndsAs | null;
  due: Day | null;
  /** Days between the last counted result and due. */
  gap: number | null;
  /** A second look or the laptop agrees with the last result "without help". */
  checked: boolean;
  judged_by: 'tutor' | 'you' | 'laptop' | null;
  model: string | null;
  explained_in_a_row: number;
  skipped: boolean;
  /** The changed case was skipped. A lesson then doesn't ask it after the first question */
  then_skipped: boolean;
  last: Stamp | null;
}
export interface TopicState {
  id: string;
  parts: PartState[];
  due: Day | null;
  last: Stamp | null;
  in_the_middle: boolean;
  begun: boolean;
}
export type TopicStates = Record<string, TopicState>;

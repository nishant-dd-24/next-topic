// What a screen consists of, as plain data. Part of the plan: never change this file.
// The makers in src/ui/show/ build it, src/ui/parts.tsx draws it, the driver carries out its taps, states/ holds a sample of every state.
// The functions have the names and the order of arguments of ui/js/parts.js in the reference, so that both can be read side by side.
// Every text in here is finished: it comes from t() in src/ui/t.ts, from the person or from the tutor. Nothing in here is markup.
import type { Level } from '../core/types.ts';

export type Theme = 'charcoal' | 'rosewood' | 'gold';
export type Light = 'night' | 'day' | 'auto';
/** What a maker may know about the look. Nothing else, and never the name of a theme in a component */
export interface Look { theme: Theme; light: Light; wide: boolean }

/** A page and what it shows. The driver keeps a stack of them */
export type Place =
  | { page: 'now' } | { page: 'topics'; list: 'mine' | 'all' } | { page: 'notebook' } | { page: 'settings' }
  | { page: 'lesson'; topic: string } | { page: 'ask' } | { page: 'break'; topic: string } | { page: 'quick' } | { page: 'quick end' }
  | { page: 'practise'; topic: string | null } | { page: 'share' } | { page: 'chat'; topic: string } | { page: 'paste' }
  | { page: 'fixes' } | { page: 'fix'; lesson: string; n: number; kind: 'accepted' | 'refused' | 'statement' }
  | { page: 'subject'; name: string } | { page: 'move' } | { page: 'compare'; topic: string } | { page: 'topic'; id: string } | { page: 'edit topic'; id: string }
  | { page: 'month' } | { page: 'look' } | { page: 'models' } | { page: 'model'; name: string } | { page: 'limit' }
  | { page: 'test'; role: 'teach' | 'check'; model: string } | { page: 'first replies'; model: string } | { page: 'add model'; edit: string | null } | /** edit: the code of a service that is there already */ { page: 'service'; edit?: string }
  | { page: 'connection' } | /** only: the form for one key. Without it: for both, as at the first set-up */ { page: 'keys'; only?: 'ai' | 'github' } | { page: 'licences' };

/** Names of the fields a form can have. What is typed is kept by the driver under this name */
export type FieldName = 'ai key' | 'github token' | 'token until' | 'model id' | 'model name' | 'price in' | 'price out' | 'a day' | 'resets' | 'topic name' | 'topic note' | 'share name' | 'share text' | 'service name' | 'service address' | 'service key' | 'limit' | 'answer' | 'find';

/** Everything a tap, a choice or a key can do. The only list of it */
export type Act =
  // moving about
  | { do: 'go'; to: Place } | { do: 'back' } | { do: 'close' } | { do: 'menu' } | { do: 'type'; field: FieldName; text: string }
  // the lesson
  | { do: 'open lesson'; topic: string; how: 'lesson' | 'one question' } | { do: 'first place'; topic: string } | { do: 'three others' }
  | { do: 'send' } | { do: 'hint' } | { do: 'explain' } | { do: 'skip' } | { do: 'next' } | { do: 'more' } | { do: 'finish' } | { do: 'ask again' } | { do: 'keep waiting' } | { do: 'agree'; yes: boolean }
  | { do: 'earlier'; open: boolean } | { do: 'fold'; open: boolean } | { do: 'seems wrong' } | { do: 'copy answer' }
  | { do: 'model sheet' } | { do: 'pick model'; model: string; level: Level } | { do: 'pick for'; for: 'next' | 'lesson' | 'always' } | { do: 'use model' }
  | { do: 'keep as topic' } | { do: 'save my sentences' } | { do: 'not now' } | { do: 'stop here' }
  // corrections, practice, the other chat app, sharing
  | { do: 'work it out' } | { do: 'was right' } | { do: 'keep for later' }
  | { do: 'show points' } | { do: 'card hint' } | { do: 'judge'; verdict: 'got it' | 'shaky' }
  | { do: 'other app'; topic: string | null } | { do: 'copy prompt' } | { do: 'paste notes' } | { do: 'notes topic'; index: number; topic: string } | { do: 'save notes' } | { do: 'no notes'; verdict: 'got it' | 'shaky' | "didn't start" } | { do: 'plain note' }
  | { do: 'share add' } | { do: 'share notes' } | { do: 'discard' }
  // topics and the notebook
  | { do: 'add topic'; title: string } | { do: 'put on list'; topic: string } | { do: 'move'; topic: string; by: -1 | 1 } | { do: 'drag'; topic: string; to: number }
  | { do: 'learn next'; topic: string } | { do: 'later'; topic: string } | { do: 'drop'; topic: string } | { do: 'save topic'; topic: string } | { do: 'choose version'; code: string } | { do: 'use version' }
  | { do: 'quick check' } | { do: 'load month'; month: string } | { do: 'search older' }
  // settings, models, trials, keys
  | { do: 'theme'; theme: Theme } | { do: 'light'; light: Light } | { do: 'daylight'; on: boolean } | { do: 'breaks'; on: boolean } | { do: 'aloud'; on: boolean }
  | { do: 'model level'; model: string; level: Level } | { do: 'let teach'; model: string } | { do: 'distrust'; model: string; role: 'teach' | 'check' } | { do: 'trust'; model: string; role: 'teach' | 'check' } | { do: 'remove model'; model: string } | { do: 'mark paid'; model: string } | { do: 'save limit' }
  | { do: 'run test' } | { do: 'stop test' } | { do: 'service of model'; service: string } | { do: 'mark'; mark: 'paid' | 'free' } | { do: 'form level'; level: Level } | { do: 'look up' } | { do: 'test question' } | { do: 'save model' } | { do: 'save service' } | { do: 'remove service'; code: string }
  | { do: 'replace key'; key: 'ai' | 'github' } | { do: 'save keys' } | { do: 'sync' } | { do: 'use here' }
  | { do: 'undo' }
  /** Only on the page with all states: shows that state */
  | { do: 'see'; state: string };

export type IconName = 'now' | 'topics' | 'notebook' | 'settings' | 'back' | 'more' | 'close' | 'warn' | 'open' | 'shut' | 'go' | 'drag';
/** One letter for each part of a topic, in its order: f without help, h with help, o open, e not yet, s skipped */
export type Marks = string;

// ---- actions
export interface Button { is: 'btn'; label: string; go: Act; /** It can't be done now. The reason stands beside it */ off?: true }
export interface Action { is: 'act'; label: string; go: Act; small?: string; /** Read aloud and shown to a mouse */ title?: string }
export const btn = (label: string, go: Act, more: { off?: true } = {}): Button => ({ is: 'btn', label, go, ...more });
export const act = (label: string, go: Act, small?: string, more: { title?: string } = {}): Action => ({ is: 'act', label, go, ...(small === undefined ? {} : { small }), ...more });

// ---- rows of a group
/** The second line of a row. problem: with the sign. lines: several, one below the other. said: their own words */
export type Under = string | { problem: string } | { lines: string[] } | { said: string };
export type Row =
  | { is: 'row'; a: string; b?: Under; go?: Act; /** At the end, in place of the small arrow */ end?: { parts: Marks } | Action; /** false: no arrow, because no page follows */ chev?: false; kind?: 'plain' | 'slim plain' }
  | { is: 'value'; a: string; v: string; b?: string }
  | { is: 'pick'; name: string; a: string; b?: string; on: boolean; go: Act }
  | { is: 'toggle'; id: string; a: string; b?: string; on: boolean; go: Act }
  | { is: 'part'; parts: Marks; a: string; lines: string[] }
  | { is: 'note'; time: string; a: string; b: Under; go: Act }
  | { is: 'no'; a: string; problem: string; acts: Action[] }
  /** max: the count has a limit and stands in the second line. bad: over it */
  | { is: 'count'; a: string; v: string } | { is: 'count'; a: string; b: string; bad: boolean }
  | { is: 'key'; a: string; b?: string; act: Action }
  | { is: 'move'; topic: string; a: string; up: string | null; down: string | null }
  | { is: 'field'; field: FieldName; label: string; v: string; type: 'text' | 'password' | 'date' | 'area'; ph?: string; bad?: string }
  | { is: 'facts'; rows: [string, string][] }
  | { is: 'words'; said: string }
  | { is: 'meter'; head: string; used: number; limit: number; words: string; /** Per cent at which it warns */ tick?: number };
export type GroupRow = Row;
export const row = (a: string, b?: Under | null, more: { go?: Act; end?: { parts: Marks } | Action; chev?: false; kind?: 'plain' | 'slim plain' } = {}): Row => ({ is: 'row', a, ...(b === undefined || b === null ? {} : { b }), ...more });
export const value = (a: string, v: string, b?: string): Row => ({ is: 'value', a, v, ...(b === undefined ? {} : { b }) });
export const pick = (name: string, a: string, b: string | undefined, go: Act, on = false): Row => ({ is: 'pick', name, a, on, go, ...(b === undefined ? {} : { b }) });
export const toggle = (id: string, a: string, b: string | undefined, on: boolean, go: Act): Row => ({ is: 'toggle', id, a, on, go, ...(b === undefined ? {} : { b }) });
export const field = (name: FieldName, label: string, v: string, more: { type?: 'password' | 'date' | 'area'; ph?: string; bad?: string } = {}): Row => ({ is: 'field', field: name, label, v, type: more.type ?? 'text', ...(more.ph === undefined ? {} : { ph: more.ph }), ...(more.bad === undefined ? {} : { bad: more.bad }) });

// ---- the parts of a history
export type Said =
  /** Their words. quoted: what the tutor quotes from them, underlined where it is found */
  | { is: 'mine'; said: string; quoted?: string }
  /** read: a text that is worth reading, so it stands in the strong colour */
  | { is: 'reply'; words: string; read?: true }
  | { is: 'name'; words: string; /** A part is done: comes in with the movement of a message */ arrive?: true }
  | { is: 'points'; points: string[] }
  | { is: 'drawing'; pairs: [string, string][] }
  | Action;
export interface Turn { is: 'turn'; kids: Said[] }
export const mine = (said: string, quoted?: string): Said => ({ is: 'mine', said, ...(quoted === undefined ? {} : { quoted }) });
export const reply = (words: string, read?: true): Said => ({ is: 'reply', words, ...(read === undefined ? {} : { read }) });
export const turn = (...kids: Said[]): Turn => ({ is: 'turn', kids });

// ---- what stands at the bottom
export interface Box {
  is: 'box';
  /** Which text field it is. Another key is another field: what was typed into the old one is gone from the screen */
  key: string;
  field: FieldName;
  value: string;
  place: string;
  /** A line above the field that names it. Without it the field is called "Your answer" */
  label?: string;
  left?: Action;
  right?: Button;
  /** One quiet line, or a warning */
  note?: string;
  calm?: true;
}
export type Foot =
  | Box
  | { is: 'waiting'; words: string; acts: Action[] }
  | { is: 'choices'; kids: (Button | Action)[] }
  | { is: 'judge'; head: string; kids: Action[] }
  | { is: 'find'; place: string; value: string };
export const waiting = (words: string, ...acts: Action[]): Foot => ({ is: 'waiting', words, acts });
export const choices = (...kids: (Button | Action)[]): { is: 'choices'; kids: (Button | Action)[] } => ({ is: 'choices', kids });
export const find = (place: string, value = ''): Foot => ({ is: 'find', place, value });

// ---- blocks of a page, from top to bottom
/** plain: worth knowing, not a problem, so it has no sign */
export interface Notice { is: 'notice'; words: string; acts: Action[]; plain?: true }
export type Block =
  | Notice
  /** The name of one of the four pages: the h1 */
  | { is: 'title'; text: string; under?: string; act?: Action }
  /** A heading under a header that has the h1 already */
  | { is: 'head'; text: string; under?: string }
  | { is: 'section'; text: string }
  | { is: 'group'; rows: Row[] }
  /** One quiet paragraph. status: it is read aloud when it changes */
  | { is: 'says'; words: string; status?: true; push?: true }
  | { is: 'empty'; head: string; words?: string; kids: (Button | Action)[] }
  | { is: 'bones'; count: number }
  | { is: 'choices'; kids: (Button | Action)[] }
  | { is: 'pair'; kids: Action[] }
  | { is: 'seg'; name: string; label: string; items: { v: string; words: string; go: Act }[]; on: string }
  /** says: the sentence below the tiles while this theme is on */
  | { is: 'tiles'; label: string; tiles: { theme: Theme; name: string; says: string }[]; on: Theme; light: Light; sample: string }
  | { is: 'past'; turns: (Turn | Said)[] }
  /** Room around the others. push: moves them down to the thumb on a phone */
  | { is: 'block'; kids: Block[] } | { is: 'push'; kids: Block[] };
export const notice = (words: string, ...acts: Action[]): Notice => ({ is: 'notice', words, acts });
export const plainNotice = (words: string, ...acts: Action[]): Notice => ({ is: 'notice', words, acts, plain: true });
export const title = (text: string, under?: string, action?: Action): Block => ({ is: 'title', text, ...(under === undefined ? {} : { under }), ...(action === undefined ? {} : { act: action }) });
export const head = (text: string, under?: string): Block => ({ is: 'head', text, ...(under === undefined ? {} : { under }) });
export const section = (text: string): Block => ({ is: 'section', text });
export const group = (...rows: (Row | Row[] | null)[]): Block => ({ is: 'group', rows: rows.flat().filter((each) => each !== null) });
export const says = (words: string, more: { status?: true; push?: true } = {}): Block => ({ is: 'says', words, ...more });
export const empty = (words: string, under?: string, ...kids: (Button | Action)[]): Block => ({ is: 'empty', head: words, ...(under === undefined ? {} : { words: under }), kids });
export const bones = (count: number): Block => ({ is: 'bones', count });
export const pair = (...kids: Action[]): Block => ({ is: 'pair', kids });
export const seg = (name: string, label: string, items: [v: string, words: string, go: Act][], on: string): Block => ({ is: 'seg', name, label, items: items.map(([v, words, go]) => ({ v, words, go })), on });
export const past = (...turns: (Turn | Said)[]): Block => ({ is: 'past', turns });
export const block = (...kids: Block[]): Block => ({ is: 'block', kids });
export const push = (...kids: Block[]): Block => ({ is: 'push', kids });

// ---- headers, the sheet, the message
export type Top =
  | { is: 'open'; name: string; parts?: Marks; menu: Act }
  | { is: 'back'; title: string; parts?: Marks; menu?: Act };
export const topOpen = (name: string, parts: Marks | null, menu: Act): Top => ({ is: 'open', name, ...(parts === null ? {} : { parts }), menu });
export const topBack = (name: string, more: { parts?: Marks; menu?: Act } = {}): Top => ({ is: 'back', title: name, ...more });
export interface Sheet { head: string; kids: Block[]; /** Stays while the rest scrolls */ bottom: Block[] }
export interface Toast { words: string; act?: Action }
export type Tab = 'now' | 'topics' | 'notebook' | 'settings';

// ---- the three kinds of screens
interface Common {
  /** Name of the state, for the checks: data-screen */
  id: string;
  /** Tells one page from the next. When it changes, the page begins at its top */
  key: string;
  over?: Sheet;
  toast?: Toast;
}
/** The first page. Draw it as now() in ui/js/app.js: the layout of the theme decides the order of the blocks */
export interface NowView extends Common {
  is: 'now';
  name: string;
  parts: Marks;
  /** Missing: the tutor has to think of one first. Then the box holds a button instead of a text field */
  question?: string;
  code?: string;
  why?: string;
  notice?: Notice;
  /** Offers a quick check above the two others */
  quick: boolean;
  /** null: all candidates of today were shown */
  others: { topic: string; name: string; why: string }[] | null;
  /** A text field, or the ways on when there is nothing to type */
  box: Foot;
  menu: Act;
}
/** A lesson and all that looks like one. Draw it as lesson() in ui/js/app.js */
export interface LessonScreen extends Common {
  is: 'lesson';
  title: string;
  parts?: Marks;
  /** The first question of the part, folded into one line above the present one */
  main?: string;
  main_open: boolean;
  /** The question that is open. Missing: an explanation stands there, and say takes its place */
  question?: string;
  /** The small label above the question: Hint, or The same idea, in a new case */
  kind?: string;
  code?: string;
  say?: string;
  /** Above the history */
  head?: Block;
  turns: (Turn | Said)[];
  notice?: Notice;
  foot: Foot;
  menu: Act;
}
/** Every other page: a list of blocks */
export interface PageView extends Common {
  is: 'page';
  /** The page it belongs to. Missing: the bar isn't there on a phone */
  tab?: Tab;
  top?: Top;
  body: Block[];
  /** The blocks don't scroll. Only while a new device loads its list */
  still?: true;
  foot?: Foot;
}
export type View = NowView | LessonScreen | PageView;

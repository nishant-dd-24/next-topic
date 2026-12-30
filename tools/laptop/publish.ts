// The laptop's script, part 3: works out the new list, checks it and sends it.
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { toHistory } from '../../src/core/history.ts';
import { baseCode, newCode } from '../../src/core/ids.ts';
import { currentList, presentName, undoneCodes } from '../../src/core/list.ts';
import type { ListedTopic } from '../../src/core/list.ts';
import { readHistory, readList, readSyllabus } from '../../src/core/schema.ts';
import { cleanText } from '../../src/core/text.ts';
import { dayOf, daysBetween, momentOf } from '../../src/core/time.ts';
import { readOrder, readTopicFile, writeOrder, writeTopicFile } from '../../src/core/topicfile.ts';
import type { TopicFile } from '../../src/core/topicfile.ts';
import type { ChangeFile, Entry, ListFile, OwnTopic, Part, Topic, TopicWords } from '../../src/core/types.ts';
import { stampNow } from '../../src/io/clock.ts';
import { readGround } from './list.ts';
import type { Ground } from './list.ts';
import { git, gitSays, look, onGitHub, quote, readText, remember, runGit, Stop, takeBack, writeText } from './look.ts';
import type { Desk, Memory, Written } from './look.ts';

export interface Plan {
  app: ListFile;
  /** Every topic as it stands after the app's changes, the ones that aren't in the order too */
  topics: Record<string, ListedTopic>;
  /** Path under data and new text, only files that would change */
  files: Map<string, string>;
  problems: string[];
  /** One entry for each change that came from the app */
  news: string[];
  left_out: string[];
}

const MAX_ROUNDS = 5;
const APP_PATH = 'list/app.json';
const NEW_PREFIX = 'new-';
const COPIED = ['rules.txt', 'draft.txt', 'look.txt', 'try-the-tutor.json', 'try-the-checker.json'];

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** The same values always give the same text, whatever order they were collected in */
function sortedRecord<T>(pairs: Iterable<readonly [string, T]>): Record<string, T> {
  return Object.fromEntries([...pairs].sort((a, b) => compareText(a[0], b[0])));
}

function jsonText(value: unknown): string {
  return JSON.stringify(value) + '\n';
}

function cantBeRead(name: string): string {
  return `${name}: can't be read back as it was meant`;
}

/** Text from the app as one line */
function oneLine(text: string): string {
  return cleanText(text)
    .replace(/[\n\u2028\u2029]/g, ' ')
    .trim();
}

/** Would these questions come back unchanged out of a topic file? */
async function fitsTopicFile(parts: Part[]): Promise<boolean> {
  const topic: Topic = { id: 'x', title: 'x', subject: 'x', needs: [], checked: false, parts };
  const back = await readTopicFile(writeTopicFile({ topic, source: 'no', formerly: null }), null);
  return back.value !== null && isDeepStrictEqual(back.value.topic.parts, parts);
}

/** A new change with its title made fit for a topic file */
function fitted(entry: Entry, renamed: Readonly<Record<string, string>>): Entry {
  const file = entry.file;
  if (entry.old || file.kind !== 'change') return entry;
  if (file.do === 'add') {
    const title = oneLine(file.now.title);
    const now = { ...file.now, title: title === '' ? presentName(file.topic, renamed) : title };
    return { ...entry, file: { ...file, now } };
  }
  if (file.do === 'edit' && file.now.title !== undefined) {
    const title = oneLine(file.now.title);
    const now: TopicWords = { ...file.now };
    delete now.title;
    if (title !== '') now.title = title;
    return { ...entry, file: { ...file, now } };
  }
  return entry;
}

function topicWithoutQuestions(id: string, title: string, subject: string, needs: readonly string[]): TopicFile {
  return {
    topic: { id, title, subject, needs: [...needs], checked: false, parts: [] },
    source: 'no',
    formerly: null,
  };
}

/** Gives every line of the order a topic. Adds the new ones to files and gives back the ids. */
function giveTopics(
  desk: Desk,
  ground: Ground,
  published: ListFile,
  entries: readonly Entry[],
  files: Map<string, TopicFile>,
): string[] {
  const taken = new Set<string>(entries.map((entry) => baseCode(entry.file.code)));
  const known = [
    ...files.keys(),
    ...ground.order,
    ...published.order,
    ...published.topics.map((topic) => topic.id),
    ...Object.keys(published.own ?? {}),
    ...Object.keys(ground.renamed),
    ...Object.values(ground.renamed),
    ...entries.map(({ file }) => ('topic' in file ? file.topic : '')),
  ];
  for (const id of known) {
    if (id.startsWith(NEW_PREFIX)) taken.add(id.slice(NEW_PREFIX.length));
  }

  return ground.order.map((line) => {
    if (files.has(line)) return line;
    const row = ground.rows.find((one) => one[0] === line);
    if (row !== undefined) {
      files.set(line, topicWithoutQuestions(line, row[1], row[2], row[3]));
      return line;
    }
    const code = newCode((count) => desk.clock.bytes(count), taken);
    taken.add(code);
    const id = NEW_PREFIX + code;
    files.set(id, topicWithoutQuestions(id, line, 'Added by you', []));
    return id;
  });
}

/** The new changes of one topic that weren't undone, oldest first */
function changesOf(
  id: string,
  entries: readonly Entry[],
  renamed: Readonly<Record<string, string>>,
): { entry: Entry; change: ChangeFile }[] {
  const undone = undoneCodes(entries);
  const found: { entry: Entry; change: ChangeFile }[] = [];
  for (const entry of entries) {
    const file = entry.file;
    if (entry.old || file.kind !== 'change' || !('topic' in file) || undone.has(file.code)) continue;
    if (presentName(file.topic, renamed) === id) found.push({ entry, change: file });
  }
  return found.sort(
    (a, b) => momentOf(a.change.at) - momentOf(b.change.at) || compareText(a.change.code, b.change.code),
  );
}

/** The published own of each topic under its present name. What stands under that name already wins. */
function ownUnderPresentNames(published: ListFile, renamed: Readonly<Record<string, string>>): Map<string, OwnTopic> {
  const own = new Map<string, OwnTopic>();
  for (const [id, value] of Object.entries(published.own ?? {})) {
    const name = presentName(id, renamed);
    const there = own.get(name);
    own.set(name, id === name ? { ...there, ...value } : { ...value, ...there });
  }
  return own;
}

function asTopic(listed: ListedTopic): Topic {
  return {
    id: listed.id,
    title: listed.title,
    subject: listed.subject,
    needs: listed.needs,
    checked: listed.checked,
    parts: listed.parts,
  };
}

function listedOf(topics: Readonly<Record<string, ListedTopic>>, id: string): ListedTopic | undefined {
  return Object.hasOwn(topics, id) ? topics[id] : undefined;
}

/** app.json. built is the published one when nothing else differs. */
function appFile(
  desk: Desk,
  ground: Ground,
  topics: Readonly<Record<string, ListedTopic>>,
  order: string[],
  dropped: readonly string[],
): ListFile {
  const built = stampNow(desk.clock);
  const today = dayOf(built);
  const is = (id: string): string => presentName(id, ground.renamed);
  const confirmed = sortedRecord(Object.entries(ground.confirmed).map(([id, value]) => [is(id), value] as const));

  const learned = new Set<string>();
  for (const { file } of ground.entries) {
    if (file.kind === 'lesson') learned.add(is(file.topic));
  }
  const others = Object.keys(topics)
    .filter((id) => !order.includes(id) && !dropped.includes(id) && (Object.hasOwn(confirmed, id) || learned.has(id)))
    .sort(compareText);
  const listed: Topic[] = [];
  for (const id of [...order, ...others]) {
    const topic = listedOf(topics, id);
    if (topic !== undefined) listed.push({ ...asTopic(topic), needs: topic.needs.map(is) });
  }

  const own = new Map<string, OwnTopic>();
  for (const id of new Set([...Object.keys(topics), ...dropped])) {
    const topic = listedOf(topics, id);
    const entry: OwnTopic = {};
    if (topic !== undefined) {
      if (topic.note !== '') entry.note = topic.note;
      if (topic.added !== null) entry.added = topic.added;
      if (topic.hidden_until !== null && daysBetween(today, topic.hidden_until) > 0) {
        entry.hidden_until = topic.hidden_until;
      }
    }
    if (dropped.includes(id) && !order.includes(id)) entry.dropped = true;
    if (Object.keys(entry).length > 0) own.set(id, entry);
  }

  const app: ListFile = {
    v: 1,
    built,
    rules: ground.rules,
    draft: ground.draft,
    look: ground.look,
    order,
    renamed: sortedRecord(Object.entries(ground.renamed)),
    confirmed,
    topics: listed,
    own: sortedRecord(own),
  };
  const before = ground.published;
  if (before !== null && isDeepStrictEqual({ ...app, built: before.built }, before)) {
    return { ...app, built: before.built };
  }
  return app;
}

/** One entry for what came from the app, or null for a lesson or a second look */
function newsOf(entry: Entry): string | null {
  const file = entry.file;
  const said = (head: string, ...texts: string[]): string =>
    [head, ...texts.map((text) => quote(oneLine(text), 80))].join('\n');
  switch (file.kind) {
    case 'lesson':
    case 'look':
      return null;
    case 'draft':
      return said(`questions for ${file.topic}`, ...(file.parts ?? []).map((part) => part.name));
    case 'settle':
      return said(`your verdict on ${file.lesson}, ${file.what} ${String(file.n)}: ${file.verdict}`);
    case 'models':
      return said('the models and services');
    case 'change':
      switch (file.do) {
        case 'add':
          return said(`add ${file.topic}`, file.now.title);
        case 'edit':
          return said(
            `edit ${file.topic}`,
            ...[file.now.title, file.now.note].filter((text) => text !== undefined),
          );
        case 'move':
          return said(`move ${file.topic}`);
        case 'drop':
          return said(`drop ${file.topic}`);
        case 'later':
          return said(`later ${file.topic}, not before ${file.until}`);
        case 'undo':
          return said(`undo ${file.of}`);
        case 'service':
          return said('a new service', file.title, file.address);
        case 'distrust':
          return said('distrust a model', file.model);
        case 'trust':
          return said('trust a model again', file.model);
      }
  }
}

/** history/MONTH.json for every month that has an entry */
function historyFiles(
  desk: Desk,
  entries: readonly Entry[],
  put: (path: string, text: string) => void,
  problems: string[],
): void {
  const months = new Map<string, Entry[]>();
  for (const entry of entries) {
    const month = entry.path.split('/')[1] ?? '';
    const there = months.get(month);
    if (there === undefined) months.set(month, [entry]);
    else there.push(entry);
  }
  for (const [month, ofMonth] of months) {
    const name = `history/${month}.json`;
    const text = jsonText({ v: 1, month, files: ofMonth.map(toHistory) });
    const back = readHistory(text, desk.clock.now());
    const paths = ofMonth.map((entry) => entry.path);
    if (!back.ok || back.value.left_out !== 0 || !isDeepStrictEqual(back.value.done, paths)) {
      problems.push(cantBeRead(name));
    }
    put(`list/${name}`, text);
  }
}

/** Works out everything that publish would write, and reads each text back. Writes nothing. */
export async function workOut(desk: Desk, ground: Ground): Promise<Plan> {
  const problems = [...ground.problems];
  const renamed = ground.renamed;
  const is = (id: string): string => presentName(id, renamed);
  const published: ListFile = ground.published ?? {
    v: 1,
    built: stampNow(desk.clock),
    rules: '',
    draft: '',
    look: '',
    order: [],
    renamed: {},
    confirmed: {},
    topics: [],
    own: {},
  };

  // 1. What came from the app, made fit for topic files
  const usable: Entry[] = [];
  const unfit: string[] = [];
  for (const entry of ground.entries) {
    const file = entry.file;
    if (!entry.old && file.kind === 'draft' && file.parts !== undefined && !(await fitsTopicFile(file.parts))) {
      unfit.push(`${entry.path} (questions that no topic file can hold)`);
      continue;
    }
    usable.push(fitted(entry, renamed));
  }

  // 2. Every line of the order gets a topic
  const files = new Map(ground.files);
  const order = giveTopics(desk, ground, published, usable, files);

  // 3. What the order no longer has
  const own = ownUnderPresentNames(published, renamed);
  const takenOut = new Set<Entry>();
  for (const id of new Set(published.order.map(is))) {
    if (order.includes(id)) continue;
    const changes = changesOf(id, usable, renamed);
    const last = changes.at(-1);
    if (last !== undefined && last.change.do !== 'drop') {
      const answer = await desk.choose(`The app changed ${id}, and order.txt no longer has it. Keep or drop?`, [
        'keep',
        'drop',
      ]);
      if (answer === 'keep') {
        // Without its file the topic would silently vanish from the list
        if (!files.has(id)) problems.push(`order.txt: ${id} can't be kept, because topics/${id}.md is gone`);
        order.push(id);
        continue;
      }
      for (const { entry } of changes) takenOut.add(entry);
    }
    own.set(id, { ...own.get(id), dropped: true });
  }
  for (const id of order) delete own.get(id)?.dropped;

  // 4. The app's changes
  const list: ListFile = {
    ...published,
    order,
    topics: [...files.values()].map((file) => file.topic),
    renamed,
    own: Object.fromEntries(own),
  };
  const current = currentList({
    list,
    starter: list,
    syllabus: { v: 1, topics: ground.rows },
    entries: usable.filter((entry) => !takenOut.has(entry)),
    answered: new Set(),
  });
  for (const conflict of current.conflicts) {
    const topic = listedOf(current.topics, conflict.topic);
    if (topic === undefined || !current.order.includes(conflict.topic)) continue;
    topic[conflict.field] = await desk.choose(
      `Two texts for the ${conflict.field} of ${conflict.topic}. Which one counts? The first is the newer one.`,
      [conflict.newest, conflict.other],
    );
  }

  // 5. The new files
  const changed = new Map<string, string>();
  const put = (path: string, text: string): void => {
    if (readText(desk, path) !== text) changed.set(path, text);
  };

  for (const listed of Object.values(current.topics)) {
    const topic = asTopic(listed);
    const before = ground.files.get(listed.id);
    if (before !== undefined && isDeepStrictEqual(before.topic, topic)) continue;
    const meant: TopicFile = { topic, source: before?.source ?? 'no', formerly: before?.formerly ?? null };
    const name = `topics/${listed.id}.md`;
    const text = writeTopicFile(meant);
    const back = await readTopicFile(text, null);
    if (!isDeepStrictEqual(back.value, meant)) problems.push(cantBeRead(name));
    put(`list/${name}`, text);
  }

  const app = appFile(desk, ground, current.topics, current.order, current.dropped);
  const appText = jsonText(app);
  const appBack = readList(appText);
  if (!appBack.ok || !isDeepStrictEqual(appBack.value, app)) problems.push(cantBeRead('app.json'));
  put(APP_PATH, appText);

  const syllabus = { v: 1, topics: ground.rows };
  const syllabusText = jsonText(syllabus);
  const syllabusBack = readSyllabus(syllabusText);
  if (!syllabusBack.ok || !isDeepStrictEqual(syllabusBack.value, syllabus)) problems.push(cantBeRead('syllabus.json'));
  put('list/syllabus.json', syllabusText);

  const present = readText(desk, 'list/order.txt');
  if (present === null || !isDeepStrictEqual(readOrder(present).value, current.order)) {
    const text = writeOrder(current.order);
    if (!isDeepStrictEqual(readOrder(text).value, current.order)) problems.push(cantBeRead('order.txt'));
    put('list/order.txt', text);
  }

  historyFiles(desk, usable, put, problems);

  // 6. News
  const news: string[] = [];
  for (const entry of ground.entries) {
    if (entry.old) continue;
    const one = newsOf(fitted(entry, renamed));
    if (one !== null) news.push(one);
  }

  return {
    app,
    topics: current.topics,
    files: changed,
    problems,
    news,
    left_out: [...ground.left_out, ...unfit],
  };
}

/** look, read and work out. plan is null when the reading found problems already. */
async function examine(
  desk: Desk,
): Promise<{ commit: string; ground: Ground; plan: Plan | null; problems: string[] }> {
  const commit = await look(desk);
  const ground = await readGround(desk, commit);
  const plan = ground.problems.length === 0 ? await workOut(desk, ground) : null;
  return { commit, ground, plan, problems: plan === null ? ground.problems : plan.problems };
}

/** Says what is wrong with the list. Changes nothing in it. true: could be published. */
export async function check(desk: Desk): Promise<boolean> {
  let questions = 0;
  const counting: Desk = {
    ...desk,
    choose: (...asked) => {
      questions += 1;
      return Promise.resolve(asked[1][0] ?? '');
    },
  };
  const { ground, problems } = await examine(counting);
  for (const problem of problems) desk.print(problem);
  for (const notice of ground.notices) desk.print(`Look at this: ${notice}`);
  if (problems.length > 0) return false;
  const asks = questions === 0 ? '' : ` publish will ask you ${String(questions)} times what counts.`;
  desk.print(`Everything can be published.${asks}`);
  return true;
}

export async function publish(desk: Desk): Promise<void> {
  const answers = new Map<string, string>();
  const asking: Desk = {
    ...desk,
    choose: async (question, options) => {
      const key = JSON.stringify([question, options]);
      const known = answers.get(key);
      if (known !== undefined) return known;
      const answer = await desk.choose(question, options);
      answers.set(key, answer);
      return answer;
    },
  };

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const { commit, ground, plan, problems } = await examine(asking);
    if (plan === null || problems.length > 0) {
      throw new Stop(
        `check found ${String(problems.length)} problems. Nothing was published. See them with: node tools/phone.ts check`,
      );
    }
    if (plan.files.size === 0) {
      const status = await git(desk, 'status', '--porcelain', '--untracked-files=all', '--', 'list');
      if (status === '') {
        desk.print('Nothing new to publish.');
        return;
      }
    }

    plan.files.set(APP_PATH, jsonText({ ...plan.app, built: stampNow(desk.clock) }));
    const written: Written[] = [...plan.files].map(([path, after]) => ({
      path,
      before: readText(desk, path),
      after,
    }));
    // Remembered first: whatever stops this from here on, the next look can take it back
    remember(desk, { commit, pending: { commit: null, files: written } });
    for (const file of written) writeText(desk, file.path, file.after);

    await git(desk, 'add', '--', 'list');
    await git(desk, 'commit', '-q', '-m', `list: ${String(plan.app.topics.length)} topics`);
    const made = (await git(desk, 'rev-parse', 'HEAD')).trim();
    const memory: Memory = { commit, pending: { commit: made, files: written } };
    remember(desk, memory);

    desk.print('Sending.');
    const sent = await runGit(desk, 'push', '--porcelain', 'origin', 'HEAD:main');
    if (sent.code !== 0) {
      if (sent.out.includes('[rejected]')) {
        await takeBack(desk, memory);
        continue;
      }
      const fetched = await runGit(desk, 'fetch', '--no-tags', 'origin', 'main');
      if (fetched.code !== 0) {
        throw new Stop(
          `I can't tell whether it was sent. Run publish again when there is a connection.\n${gitSays(sent)}`,
        );
      }
      if (!(await onGitHub(desk, made))) {
        await takeBack(desk, memory);
        throw new Stop(`GitHub didn't take it. Nothing was published.\n${gitSays(sent)}`);
      }
    }

    remember(desk, { commit: made, pending: null });
    for (const one of plan.news) desk.print(`From the app: ${one}`);
    for (const notice of ground.notices) desk.print(`Look at this: ${notice}`);
    // A file name comes from outside
    for (const one of plan.left_out) desk.print(`Left out: ${one.replace(/[^\x20-\x7e]/g, '?')}`);
    const lessons = ground.entries.filter((entry) => !entry.old && entry.file.kind === 'lesson').length;
    desk.print(`Published: ${String(plan.app.topics.length)} topics, ${String(lessons)} new lessons.`);
    return;
  }
  throw new Stop('The phone sent something new five times in a row. Try again in a minute.');
}

/** A file that comes with the app, wherever the script is started from */
function shipped(name: string): string {
  return readFileSync(new URL(`../../data/${name}`, import.meta.url), 'utf8');
}

/** Once, in a new repository without list/: writes it from data/ and publishes it. */
export async function begin(desk: Desk): Promise<void> {
  await git(desk, 'fetch', '--no-tags', 'origin', 'main');
  const onGitHubAlready = await git(desk, 'ls-tree', '--name-only', 'origin/main', 'list/');
  if (readText(desk, 'list/order.txt') !== null || onGitHubAlready !== '') {
    throw new Stop('list/ is there already. begin is for an empty repository.');
  }
  await git(desk, 'merge', '--ff-only', 'origin/main');

  const starter = readList(shipped('starter.json'));
  if (!starter.ok) throw new Stop(`data/starter.json can't be read (${starter.problem} ${starter.detail}).`);

  for (const name of COPIED) writeText(desk, `list/${name}`, shipped(name));
  writeText(desk, 'list/settled.json', jsonText({ v: 1, settled: [] }));
  writeText(desk, 'list/order.txt', writeOrder(starter.value.order));
  const source = `${dayOf(stampNow(desk.clock))}, comes with the app`;
  for (const topic of starter.value.topics) {
    writeText(desk, `list/topics/${topic.id}.md`, writeTopicFile({ topic, source, formerly: null }));
  }

  const head = (await git(desk, 'rev-parse', 'HEAD')).trim();
  remember(desk, { commit: head, pending: null });
  await publish(desk);
}

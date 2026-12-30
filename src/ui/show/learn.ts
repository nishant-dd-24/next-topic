import type { AppState } from '../../app/app.ts';
import type { Correction } from '../../core/answers.ts';
import { baseCode } from '../../core/ids.ts';
import { presentName } from '../../core/list.ts';
import type { ListedTopic } from '../../core/list.ts';
import { MAX_BLOCK } from '../../core/text.ts';
import { addDays, dayOf, daysBetween, momentOf } from '../../core/time.ts';
import type { Day, Entry, LessonFile, LookFile, LookFound, LookJudged, Question, SettledEntry, Turn } from '../../core/types.ts';
import {
  act,
  btn,
  choices,
  empty,
  field,
  group,
  head,
  notice,
  pick,
  reply,
  row,
  says,
  section,
  topBack,
  turn,
} from '../blocks.ts';
import type { Action, Block, Button, LessonScreen, PageView, Place } from '../blocks.ts';
import { date, dayName, spell, whenBefore } from '../format.ts';
import type { UiState } from '../state.ts';
import { t } from '../t.ts';
import { marksOfTopic } from './words.ts';

const MINUTE_MS = 60_000;
const GOT_IT_DAYS = 14;
const SHAKY_DAYS = 3;
const MAX_SHARE_NAME = 80;
const MIN_WORD_CUT = 40;
const MAX_TOPIC_CHOICES = 3;
const URL_RE = /https?:\/\/\S+/gi;

const choiceBlock = (...kids: (Button | Action)[]): Block => ({ is: 'choices', kids });

function titleOf(s: AppState, id: string, u?: UiState): string {
  const { topics } = s.knowledge.list;
  if (Object.hasOwn(topics, id)) {
    const listed = topics[id];
    if (listed !== undefined) return listed.title;
  }
  const view = u?.lesson.view ?? null;
  if (view !== null && view.topic === id) return view.title;
  return id;
}

function isHidden(s: AppState, topic: ListedTopic): boolean {
  return topic.hidden_until !== null && daysBetween(s.today, topic.hidden_until) > 0;
}

function nextInSubject(s: AppState, topic: string): ListedTopic | null {
  const { topics, order } = s.knowledge.list;
  const current = Object.hasOwn(topics, topic) ? topics[topic] : undefined;
  if (current === undefined) return null;
  const candidate = (id: string): ListedTopic | undefined => {
    if (id === topic || !Object.hasOwn(topics, id)) return undefined;
    const item = topics[id];
    if (item === undefined || item.subject !== current.subject || isHidden(s, item)) return undefined;
    return item;
  };
  for (const suggested of s.suggestions) {
    const found = candidate(suggested.topic);
    if (found !== undefined) return found;
  }
  for (const id of order) {
    const found = candidate(id);
    if (found !== undefined) return found;
  }
  return null;
}

function fixTitle(kind: Correction['kind']): string {
  switch (kind) {
    case 'accepted':
      return t('fix.titleAccepted');
    case 'refused':
      return t('fix.titleRefused');
    case 'statement':
      return t('fix.titleTutor');
  }
}

function present(text: string | undefined): string {
  return text !== undefined && text !== '' ? text : t('notebook.notJudged');
}

function findTurn(entries: readonly Entry[], base: string, n: number): { lesson: LessonFile; turn: Turn } | null {
  let found: { lesson: LessonFile; turn: Turn } | null = null;
  for (const { file } of entries) {
    if (file.kind !== 'lesson' || baseCode(file.code) !== base) continue;
    const foundTurn = file.turns.find((one) => one.n === n);
    if (foundTurn === undefined) continue;
    if (found === null) {
      found = { lesson: file, turn: foundTurn };
    } else if (
      foundTurn.said !== undefined &&
      (found.turn.said === undefined || (foundTurn.said !== '' && found.turn.said === ''))
    ) {
      found = { lesson: file, turn: foundTurn };
    }
    if (found.turn.said !== undefined && found.turn.said !== '') return found;
  }
  return found;
}

function looksFor(entries: readonly Entry[], base: string): LookFile[] {
  const matched = entries.flatMap((entry) =>
    entry.file.kind === 'look' && baseCode(entry.file.lesson) === base
      ? [{ file: entry.file, at: momentOf(entry.file.at), old: entry.old }]
      : [],
  );
  matched.sort((a, b) => b.at - a.at || Number(a.old) - Number(b.old));
  return matched.map((item) => item.file);
}

function findJudged(
  looks: readonly LookFile[],
  n: number,
): { file: LookFile; line: LookJudged } | null {
  for (const file of looks) {
    const line = file.judged.find((one) => one.n === n && one.sure && !one.marks.includes('?'));
    if (line !== undefined) return { file, line };
  }
  return null;
}

function findStatement(
  looks: readonly LookFile[],
  n: number,
): { file: LookFile; line: LookFound } | null {
  for (const file of looks) {
    const line = file.found.find((one) => one.n === n && one.sure && one.what === 'wrong');
    if (line !== undefined) return { file, line };
  }
  return null;
}

function findDecision(s: AppState, base: string, n: number, what: SettledEntry['what']): SettledEntry | null {
  const fromSettled = s.knowledge.known.settled?.settled ?? [];
  const fromFiles = s.knowledge.known.entries.flatMap(({ file }) => (file.kind === 'settle' ? [file] : []));
  const all = [...fromSettled, ...fromFiles].filter(
    (entry) => baseCode(entry.lesson) === base && entry.n === n && entry.what === what && entry.verdict !== 'later',
  );
  all.sort((a, b) => {
    const byRank = Number(b.by === 'laptop') - Number(a.by === 'laptop');
    if (byRank !== 0) return byRank;
    return momentOf(b.at) - momentOf(a.at);
  });
  return all[0] ?? null;
}

function matchesKey(question: Question, keyId: string): boolean {
  return question.key_id === keyId || Object.hasOwn(question.was, keyId);
}

function partDue(s: AppState, topicId: string, lessonTurn: Turn | undefined): Day {
  const { topics } = s.knowledge.list;
  const { states } = s.knowledge;
  const listed = Object.hasOwn(topics, topicId) ? topics[topicId] : undefined;
  const state = Object.hasOwn(states, topicId) ? states[topicId] : undefined;
  if (listed !== undefined && lessonTurn !== undefined) {
    let index = -1;
    if (lessonTurn.key_id !== undefined) {
      const keyId = lessonTurn.key_id;
      index = listed.parts.findIndex((part) => matchesKey(part.first, keyId) || matchesKey(part.then, keyId));
    }
    if (index === -1 && lessonTurn.about !== undefined) {
      index = listed.parts.findIndex((part) => part.name === lessonTurn.about);
    }
    if (index !== -1) return state?.parts[index]?.due ?? s.today;
  }
  return state?.due ?? s.today;
}

function cutShareName(raw: string): string {
  const clean = raw.trim();
  if (clean.length <= MAX_SHARE_NAME) return clean;
  const slice = clean.slice(0, MAX_SHARE_NAME);
  const blank = slice.lastIndexOf(' ');
  return blank > MIN_WORD_CUT ? slice.slice(0, blank).trimEnd() : slice;
}

function readCount(n: number): string {
  return n === 1 ? t('one.read') : t('chat.read', { n });
}

function topicCandidates(s: AppState, u: UiState): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  const add = (id: string | undefined): void => {
    if (id === undefined || id === '' || seen.has(id)) return;
    seen.add(id);
    ids.push(id);
  };
  add(u.chat?.topic);
  for (const one of s.suggestions) {
    add(one.topic);
    if (ids.length === MAX_TOPIC_CHOICES) break;
  }
  return ids.slice(0, MAX_TOPIC_CHOICES);
}

/** First: say it back. Then: three ways on */
export function breakView(s: AppState, u: UiState, topic: string): LessonScreen | PageView {
  const title = titleOf(s, topic, u);
  const parts = marksOfTopic(s, topic);
  if (!u.break_asked) {
    const typed = u.text.answer ?? '';
    const done = u.lesson.view === null || u.lesson.view.phase === 'done';
    return {
      is: 'lesson',
      id: 'lesson',
      key: `break ${topic}`,
      title,
      ...(parts === '' ? {} : { parts }),
      main_open: false,
      question: t('break.ask'),
      turns: [],
      menu: { do: 'menu' },
      ...(done ? { head: empty(t('break.topicDone')) } : {}),
      foot: {
        is: 'box',
        key: 'break',
        field: 'answer',
        value: typed,
        place: t('lesson.sayBackHere'),
        left: act(t('do.notNow'), { do: 'not now' }),
        ...(typed.trim() === '' ? {} : { right: btn(t('break.save'), { do: 'save my sentences' }) }),
      },
    };
  }

  const firstFix = s.corrections.find((one) => !one.put_off);
  const body: Block[] = [];
  if (firstFix !== undefined) {
    const when = whenBefore(momentOf(firstFix.found_at), u.now, u.offset);
    body.push(notice(t('notice.correction', { when }), act(t('notice.seeIt'), { do: 'go', to: placeOf(firstFix) })));
  }
  const sitting = u.lesson.sitting;
  const under = sitting >= MINUTE_MS ? t('break.sofar', { time: spell(sitting / MINUTE_MS) }) : undefined;
  const next = nextInSubject(s, topic);
  body.push(
    empty(t('break.title'), under),
    section(t('break.how')),
    group(
      next === null
        ? null
        : row(next.title, t('break.same', { subject: next.subject }), {
            go: { do: 'open lesson', topic: next.id, how: 'lesson' },
          }),
      s.quick_check.length >= 3 ? row(t('now.quick'), t('break.quick'), { go: { do: 'quick check' } }) : null,
      row(t('break.stop'), t('break.stopWhy'), { chev: false, go: { do: 'stop here' } }),
    ),
  );
  return {
    is: 'page',
    id: 'break',
    key: 'break ways',
    top: topBack(title, parts === '' ? {} : { parts }),
    body,
  };
}

export function placeOf({ lesson, n, kind }: Pick<Correction, 'lesson' | 'n' | 'kind'>): Place {
  return { page: 'fix', lesson, n, kind };
}

export function fixesView(s: AppState): PageView {
  return {
    is: 'page',
    id: 'fixes',
    key: 'fixes',
    top: topBack(t('fix.list')),
    body: [
      group(
        ...s.corrections.map((one) =>
          row(titleOf(s, one.topic), fixTitle(one.kind), { go: { do: 'go', to: placeOf(one) } }),
        ),
      ),
    ],
  };
}

/** What both models said about one answer */
export function fixView(s: AppState, place: Extract<Place, { page: 'fix' }>): PageView {
  const { n, kind } = place;
  const base = baseCode(place.lesson);
  const { entries } = s.knowledge.known;
  const found = findTurn(entries, base, n);
  const looks = looksFor(entries, base);
  const correction = s.corrections.find((one) => baseCode(one.lesson) === base && one.n === n && one.kind === kind);
  const topicId = found !== null ? presentName(found.lesson.topic, s.knowledge.source.renamed) : (correction?.topic ?? base);
  const tutorModel = found?.turn.tutor?.model ?? found?.lesson.tutor?.model ?? '';

  let facts: [string, string][];
  if (kind === 'statement') {
    const matched = findStatement(looks, n);
    const checkerModel = matched?.file.by.model ?? '';
    const checkerText =
      matched?.line.better !== undefined && matched.line.better !== '' ? matched.line.better : matched?.line.why;
    facts = [
      [t('fix.tutor', { model: nameOf(s, tutorModel) }), present(matched?.line.quote)],
      [t('fix.checker', { model: nameOf(s, checkerModel) }), present(checkerText)],
    ];
  } else {
    const matched = findJudged(looks, n);
    const checkerModel = matched?.file.by.model ?? '';
    facts = [
      [t('fix.asked'), present(found?.turn.asked)],
      [t('fix.you'), present(found?.turn.said)],
      [t('fix.tutor', { model: nameOf(s, tutorModel) }), present(found?.turn.reply)],
      [t('fix.checker', { model: nameOf(s, checkerModel) }), present(matched?.line.why)],
    ];
  }

  const what: SettledEntry['what'] = kind === 'statement' ? 'statement' : 'answer';
  const decision = findDecision(s, base, n, what);
  const back = partDue(s, topicId, found?.turn);
  const body: Block[] = [head(fixTitle(kind), t('fix.disagree')), group({ is: 'facts', rows: facts })];

  if (decision === null) {
    const effect =
      kind === 'accepted'
        ? t('fix.effectAccepted', { date: date(back, s.today) })
        : kind === 'refused'
          ? t('fix.effectRefused')
          : t('fix.effectTutor', { date: date(back, s.today) });
    body.push(
      says(effect),
      choiceBlock(
        btn(t('fix.now'), { do: 'work it out' }),
        act(t(kind === 'refused' ? 'fix.count' : 'fix.right'), { do: 'was right' }),
        act(t('fix.later'), { do: 'keep for later' }),
      ),
    );
  } else {
    const day = date(dayOf(decision.at), s.today);
    let words: string;
    if (decision.by === 'you') {
      words = t('fix.decidedYou', { day, date: date(back, s.today) });
    } else if (decision.verdict === 'void') {
      words = t('fix.decidedWeekVoid', { day });
    } else {
      const firstRight = kind === 'refused' ? decision.verdict === 'not yet' : decision.verdict === 'right';
      words = t(firstRight ? 'fix.decidedWeek' : 'fix.decidedWeekWrong', { day });
    }
    body.push(says(words));
  }

  return {
    is: 'page',
    id: 'fix',
    key: `fix ${place.lesson} ${String(n)}${kind}`,
    top: topBack(titleOf(s, topicId)),
    body,
  };
}

/** The name in the settings, or the identifier for a model that is gone */
export function nameOf(s: AppState, model: string): string {
  return s.knowledge.settings.models.find((one) => one.model === model)?.name ?? model;
}

export function quickEndView(s: AppState, u: UiState): PageView {
  const topics = u.quick?.topics ?? [];
  const count = topics.length;
  const under = count === 1 ? t('one.newDate') : t('quick.endWhy', { n: count });
  const rows = topics.map((id) => {
    const due = Object.hasOwn(s.knowledge.states, id) ? (s.knowledge.states[id]?.due ?? null) : null;
    let line: string;
    if (due === null) {
      line = t('topic.stateOpen');
    } else if (daysBetween(s.today, due) > 0) {
      line = t('lesson.comesBack', { date: date(due, s.today) });
    } else if (due === s.today) {
      line = t('topics.dueToday');
    } else {
      line = t('topics.due', { day: dayName(due, s.today) });
    }
    return row(titleOf(s, id, u), line, { end: { parts: marksOfTopic(s, id) } });
  });
  return {
    is: 'page',
    id: 'quick.end',
    key: 'quick end',
    top: topBack(t('quick.title')),
    body: [empty(t('quick.end'), under), group(...rows), choiceBlock(btn(t('lesson.finish'), { do: 'finish' }))],
  };
}

export function practiseView(u: UiState): LessonScreen | PageView {
  const card = u.practise?.cards[u.practise.at];
  if (u.practise === null || card === undefined) {
    return {
      is: 'page',
      id: 'practise.end',
      key: 'practise end',
      top: topBack(t('practise.title')),
      body: [
        empty(
          t('practise.end'),
          u.online ? undefined : t('notice.offline'),
          btn(t('lesson.finish'), { do: 'finish' }),
        ),
      ],
    };
  }
  const base = {
    is: 'lesson' as const,
    id: 'practise',
    key: `practise ${card.key_id}`,
    title: t('practise.title'),
    main_open: false,
    question: card.ask,
    menu: { do: 'menu' as const },
  };
  if (u.practise.shown === 'question') {
    return {
      ...base,
      turns: [reply(t('practise.ask'))],
      foot: choices(btn(t('practise.show'), { do: 'show points' }), act(t('lesson.hint'), { do: 'card hint' })),
    };
  }
  if (u.practise.shown === 'hint') {
    return {
      ...base,
      turns: [turn({ is: 'name', words: t('lesson.hintSays') }, reply(card.hint, true))],
      foot: choices(btn(t('practise.show'), { do: 'show points' })),
    };
  }
  return {
    ...base,
    turns: [turn({ is: 'name', words: t('practise.points') }, { is: 'points', points: card.key })],
    foot: {
      is: 'judge',
      head: t('practise.judge'),
      kids: [
        act(t('practise.shaky'), { do: 'judge', verdict: 'shaky' }, t('practise.shakyWhy')),
        act(t('practise.got'), { do: 'judge', verdict: 'got it' }, t('practise.gotWhy')),
      ],
    },
  };
}

export function backOn(s: AppState, verdict: 'got it' | 'shaky'): string {
  return date(addDays(s.today, verdict === 'got it' ? GOT_IT_DAYS : SHAKY_DAYS), s.today);
}

export function shareView(s: AppState, u: UiState): PageView {
  const name = u.text['share name'] ?? shareName(s.shared);
  const text = u.text['share text'] ?? s.shared?.text ?? '';
  const cut = s.shared?.cut === true || text.length > MAX_BLOCK;
  return {
    is: 'page',
    id: 'share',
    key: 'share',
    top: topBack(t('share.title')),
    body: [
      group(
        field('share name', t('share.name'), name),
        field('share text', t('share.text'), text, { type: 'area' }),
      ),
      says(t(cut ? 'share.cut' : 'share.why')),
      choiceBlock(
        btn(t('share.add'), { do: 'share add' }),
        act(t('share.notes'), { do: 'share notes' }),
        act(t('share.discard'), { do: 'discard' }),
      ),
    ],
  };
}

/** The title that came with it, or its first line without an address, at most 80 characters */
export function shareName(shared: AppState['shared']): string {
  if (shared === null) return '';
  if (shared.title.trim() !== '') return cutShareName(shared.title);
  for (const line of shared.text.split(/\r?\n/)) {
    const stripped = line.replace(URL_RE, '').trim();
    if (stripped !== '') return cutShareName(stripped);
  }
  return '';
}

export function chatView(u: UiState): PageView {
  const opened = u.chat?.opened === true;
  const body: Block[] = [
    empty(t(opened ? 'chat.opened' : 'chat.copied'), t(opened ? 'chat.openedWhy' : 'chat.copiedWhy')),
    choiceBlock(btn(t('chat.paste'), { do: 'paste notes' }), act(t('chat.copyAgain'), { do: 'copy prompt' })),
  ];
  if (u.paste?.is === 'empty') {
    body.push(notice(t('chat.empty')));
  }
  body.push(
    section(t('chat.without')),
    group(
      row(t('practise.got'), t('practise.gotWhy'), { chev: false, go: { do: 'no notes', verdict: 'got it' } }),
      row(t('practise.shaky'), t('practise.shakyWhy'), { chev: false, go: { do: 'no notes', verdict: 'shaky' } }),
      row(t('chat.didnt'), t('chat.didntWhy'), { chev: false, go: { do: 'no notes', verdict: "didn't start" } }),
    ),
  );
  return {
    is: 'page',
    id: 'chat',
    key: 'chat',
    top: topBack(t('chat.title')),
    body,
  };
}

export function pasteView(s: AppState, u: UiState): PageView {
  const makePage = (body: Block[]): PageView => ({
    is: 'page',
    id: 'paste',
    key: 'paste',
    top: topBack(t('chat.paste')),
    body,
  });
  const { paste } = u;
  if (paste === null || paste.is === 'empty') {
    return makePage([notice(t('chat.empty')), choiceBlock(btn(t('chat.paste'), { do: 'paste notes' }))]);
  }
  if (paste.is === 'nothing') {
    return makePage([
      empty(t('chat.none'), t('chat.noneWhy')),
      group({ is: 'words', said: paste.text }),
      choiceBlock(btn(t('chat.keep'), { do: 'plain note' }), act(t('share.discard'), { do: 'discard' })),
    ]);
  }

  const { items, chosen } = paste;
  if (items.length === 0) {
    return makePage([notice(t('chat.empty')), choiceBlock(btn(t('chat.paste'), { do: 'paste notes' }))]);
  }

  if (items.length > 1) {
    const unsaved = items.filter((one) => !one.saved);
    const saveLabel = unsaved.some((one) => !one.block.whole) ? t('chat.saveRead') : t('chat.save');
    return makePage([
      head(t('chat.several', { n: items.length })),
      group(
        ...items.map((one) =>
          row(
            one.topic === null ? t('chat.unknown') : titleOf(s, one.topic, u),
            one.saved ? t('chat.same') : readCount(one.block.answers.length),
          ),
        ),
      ),
      choiceBlock(
        ...(unsaved.length === 0 ? [] : [btn(saveLabel, { do: 'save notes' })]),
        act(t('share.discard'), { do: 'discard' }),
      ),
    ]);
  }

  const [item] = items;
  if (item === undefined) {
    return makePage([notice(t('chat.empty')), choiceBlock(btn(t('chat.paste'), { do: 'paste notes' }))]);
  }

  const body: Block[] = [];
  if (item.saved) {
    body.push(
      notice(t('chat.same')),
      head(readCount(item.block.answers.length), item.topic === null ? undefined : titleOf(s, item.topic, u)),
      group(...item.block.answers.map((answer) => row(answer.said, t('chat.waiting')))),
      choiceBlock(act(t('share.discard'), { do: 'discard' })),
    );
    return makePage(body);
  }

  const saveLabel = item.block.whole ? t('chat.save') : t('chat.saveRead');
  if (!item.block.whole) {
    body.push(notice(t('chat.noEnd')));
  }
  if (item.topic === null) {
    const picked = chosen[0];
    body.push(
      notice(t('chat.unknown')),
      group(
        ...topicCandidates(s, u).map((id) =>
          pick('topic', titleOf(s, id, u), undefined, { do: 'notes topic', index: 0, topic: id }, picked === id),
        ),
      ),
      choiceBlock(
        ...(picked === undefined ? [] : [btn(saveLabel, { do: 'save notes' })]),
        act(t('chat.keep'), { do: 'plain note' }),
      ),
    );
    return makePage(body);
  }

  body.push(
    head(readCount(item.block.answers.length), titleOf(s, item.topic, u)),
    group(...item.block.answers.map((answer) => row(answer.said, t('chat.waiting')))),
    choiceBlock(btn(saveLabel, { do: 'save notes' }), act(t('share.discard'), { do: 'discard' })),
  );
  return makePage(body);
}

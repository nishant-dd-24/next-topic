import type { AppState, ModelNow } from '../../app/app.ts';
import { searchTopics, subjects, topicPage } from '../../app/pages.ts';
import type { TopicPage } from '../../app/pages.ts';
import { presentName, undoneCodes } from '../../core/list.ts';
import type { ListedTopic } from '../../core/list.ts';
import { daysBetween, momentOf } from '../../core/time.ts';
import type { ChangeFile, Day, Model } from '../../core/types.ts';
import {
  act,
  block,
  btn,
  choices,
  empty,
  field,
  find,
  group,
  head,
  notice,
  pick,
  plainNotice,
  row,
  says,
  section,
  seg,
  title,
  topBack,
} from '../blocks.ts';
import type { Block, Button, PageView, Row } from '../blocks.ts';
import { comesBack, date, dayAndTime, dayName } from '../format.ts';
import type { UiState } from '../state.ts';
import { t } from '../t.ts';
import { nameOf } from './learn.ts';
import { knownOf, levelName, markOf, marksOfTopic, topicLine } from './words.ts';

function listedTopic(s: AppState, id: string): ListedTopic | undefined {
  const { topics } = s.knowledge.list;
  return Object.hasOwn(topics, id) ? topics[id] : undefined;
}

function isHidden(s: AppState, topic: ListedTopic): boolean {
  return topic.hidden_until !== null && daysBetween(s.today, topic.hidden_until) > 0;
}

function topicRow(s: AppState, topic: ListedTopic): Row {
  const parts = marksOfTopic(s, topic.id);
  return row(topic.title, topicLine(s, topic), {
    go: { do: 'go', to: { page: 'topic', id: topic.id } },
    ...(parts === '' ? {} : { end: { parts } }),
  });
}

function groupBySubject<T>(items: readonly T[], subjectOf: (item: T) => string, ownLast: boolean): [string, T[]][] {
  const yours = t('topics.yours');
  const groups = new Map<string, T[]>();
  const own: T[] = [];
  for (const item of items) {
    const raw = subjectOf(item);
    if (ownLast && (raw === '' || raw === yours)) {
      own.push(item);
      continue;
    }
    const key = raw === '' ? yours : raw;
    const bucket = groups.get(key);
    if (bucket !== undefined) bucket.push(item);
    else groups.set(key, [item]);
  }
  const result = [...groups.entries()];
  if (own.length > 0) result.push([yours, own]);
  return result;
}

function activeChangesFor(s: AppState, topicId: string): { path: string; file: ChangeFile }[] {
  const { renamed } = s.knowledge.source;
  const { entries } = s.knowledge.known;
  const undone = undoneCodes(entries);
  const found: { path: string; file: ChangeFile }[] = [];
  for (const entry of entries) {
    if (entry.old || entry.file.kind !== 'change') continue;
    if (undone.has(entry.file.code)) continue;
    const { file } = entry;
    if (file.do === 'undo' || file.do === 'service' || file.do === 'distrust' || file.do === 'trust') continue;
    if (presentName(file.topic, renamed) !== topicId) continue;
    found.push({ path: entry.path, file });
  }
  found.sort((a, b) => {
    const diff = momentOf(a.file.at) - momentOf(b.file.at);
    if (diff !== 0) return diff;
    if (a.file.code === b.file.code) return 0;
    return a.file.code < b.file.code ? -1 : 1;
  });
  return found;
}

function firstOwnName(s: AppState, topicId: string): string | null {
  for (const { file } of activeChangesFor(s, topicId)) {
    if (file.do === 'add') return file.now.title;
    if (file.do === 'edit' && file.was.title !== undefined) return file.was.title;
  }
  return null;
}

function versionWhere(
  s: AppState,
  u: UiState,
  topicId: string,
  fieldName: 'title' | 'note',
  wanted: string,
): string | undefined {
  const matches = activeChangesFor(s, topicId).filter(({ file }) => {
    if (file.do === 'edit') return file.now[fieldName] === wanted;
    if (file.do === 'add') return file.now[fieldName] === wanted;
    return false;
  });
  const newest = matches.at(-1);
  if (newest === undefined) return undefined;
  const when = dayAndTime(momentOf(newest.file.at), u.now, u.offset);
  return t(newest.path.startsWith('laptop/') ? 'topics.laptop' : 'topics.phone', { when });
}

function partDueLine(due: Day | null, today: Day): string | null {
  if (due === null) return null;
  const late = daysBetween(due, today);
  if (late < 0) return t('topic.back', { date: date(due, today) });
  if (late === 0) return t('topics.dueToday');
  return t('topics.due', { day: dayName(due, today) });
}

function judgedLine(s: AppState, part: TopicPage['parts'][number], due: string | null): string {
  const { judged } = part;
  if (judged === null) return due ?? '';
  const level = judged.thinking === null ? '' : levelName(judged.thinking);
  const raw = t('topic.byTutor', { model: nameOf(s, judged.model), level });
  const who = judged.thinking === null ? raw.replace(/, $/, '') : raw;
  return due === null ? who : `${who}. ${due}`;
}

function checkerOf(s: AppState): { model: Model; now: ModelNow } | null {
  const { models, teach, check } = s.knowledge.settings;
  const byName = new Map(models.map((item) => [item.name, item]));
  const distrustedCheck = new Set(s.distrusted.filter((item) => item.role === 'check').map((item) => item.model));
  const candidates: Model[] = [];
  const seen = new Set<string>();
  const add = (name: string | null): void => {
    if (name === null || seen.has(name)) return;
    const found = byName.get(name);
    if (found === undefined || found.removed === true) return;
    seen.add(name);
    candidates.push(found);
  };
  add(check);
  for (const name of teach) {
    const found = byName.get(name);
    if (found !== undefined && found.mark === 'free') add(name);
  }
  for (const model of candidates) {
    if (distrustedCheck.has(model.name)) continue;
    if (!model.tried_check.some((trial) => trial.passed)) continue;
    const now = s.models[model.name];
    if (now === undefined || now.key !== 'ok') continue;
    return { model, now };
  }
  return null;
}

function secondLook(s: AppState, u: UiState, checked: boolean): string {
  if (checked) return t('topic.agreed');
  const checker = checkerOf(s);
  if (checker === null) return t('topic.notLooked');
  if (!u.online) return t('topic.lookSignal');
  const { now } = checker;
  const usedUp = now.pause?.why === 'day used' || now.free_left === 0;
  if (usedUp) {
    const until = now.pause?.why === 'day used' ? now.pause.until : now.free_until;
    if (until !== null) {
      return t('topic.lookFree', { time: comesBack(until, u.now, u.offset) });
    }
  }
  return t('topic.notLooked');
}

export function topicsView(s: AppState, u: UiState, list: 'mine' | 'all'): PageView {
  const rawFind = u.text.find ?? '';
  const query = rawFind.trim();
  const base = {
    is: 'page' as const,
    id: 'topics',
    key: `topics ${list}`,
    tab: 'topics' as const,
    foot: find(t('topics.find'), rawFind),
  };

  if (query !== '') {
    const hits = searchTopics(knownOf(s), query);
    const addRow = row(t('topics.addThis', { text: query }), t('topics.addWhy'), {
      go: { do: 'add topic', title: query },
    });
    if (hits.length === 0) {
      return {
        ...base,
        body: [says(t('topics.nothing', { text: query })), group(addRow)],
      };
    }
    const body: Block[] = [];
    for (const [subject, items] of groupBySubject(hits, (hit) => hit.subject, false)) {
      const rows = items.map((hit) => {
        const onList = hit.on_list && s.knowledge.list.order.includes(hit.id);
        const listed = onList ? listedTopic(s, hit.id) : undefined;
        let line: string;
        if (!onList) {
          line = t('topics.new');
        } else if (listed !== undefined && listed.hidden_until !== null && isHidden(s, listed)) {
          line = t('topics.hidden', { date: date(listed.hidden_until, s.today) });
        } else {
          line = t('topics.onList');
        }
        return row(hit.title, line, { go: { do: 'go', to: { page: 'topic', id: hit.id } } });
      });
      body.push(section(subject), group(...rows));
    }
    body.push(block(group(addRow)));
    return { ...base, body };
  }

  const segBlock = seg(
    'list',
    t('topics.title'),
    [
      ['mine', t('topics.mine'), { do: 'go', to: { page: 'topics', list: 'mine' } }],
      ['all', t('topics.all'), { do: 'go', to: { page: 'topics', list: 'all' } }],
    ],
    list,
  );

  if (list === 'all') {
    const rows = subjects(knownOf(s)).map((sub) =>
      row(sub.name, sub.topics.length === 1 ? t('one.topic') : t('topics.count', { n: sub.topics.length }), {
        go: { do: 'go', to: { page: 'subject', name: sub.name } },
      }),
    );
    return {
      ...base,
      body: [title(t('topics.title')), segBlock, block(group(...rows))],
    };
  }

  const { order, conflicts } = s.knowledge.list;
  const visible: ListedTopic[] = [];
  for (const id of order) {
    const topic = listedTopic(s, id);
    if (topic !== undefined && !isHidden(s, topic)) visible.push(topic);
  }
  const moveAction = order.length > 0 ? act(t('topics.move'), { do: 'go', to: { page: 'move' } }) : undefined;
  const body: Block[] = [title(t('topics.title'), undefined, moveAction), segBlock];

  const firstConflict = conflicts[0];
  if (firstConflict !== undefined) {
    body.push(
      block(
        notice(
          t('notice.conflict'),
          act(t('notice.conflictDo'), { do: 'go', to: { page: 'compare', topic: firstConflict.topic } }),
        ),
      ),
    );
  }

  if (visible.length === 0) {
    body.push(empty(t('topics.empty'), t('topics.emptyWhy'), btn(t('topics.all'), { do: 'go', to: { page: 'topics', list: 'all' } })));
    return { ...base, body };
  }

  for (const [subject, items] of groupBySubject(visible, (topic) => topic.subject, true)) {
    body.push(section(subject), group(...items.map((topic) => topicRow(s, topic))));
  }
  return { ...base, body };
}

export function subjectView(s: AppState, name: string): PageView {
  const found = subjects(knownOf(s)).find((sub) => sub.name === name);
  const rows = (found?.topics ?? []).map((item) => {
    const onList = item.on_list && s.knowledge.list.order.includes(item.id);
    const parts = onList ? marksOfTopic(s, item.id) : '';
    return row(item.title, t(onList ? 'topics.onList' : 'topics.new'), {
      go: { do: 'go', to: { page: 'topic', id: item.id } },
      ...(parts === '' ? {} : { end: { parts } }),
    });
  });
  return {
    is: 'page',
    id: 'subject',
    key: `subject ${name}`,
    tab: 'topics',
    top: topBack(name),
    body: [group(...rows)],
  };
}

export function moveView(s: AppState): PageView {
  const { order } = s.knowledge.list;
  const rows: Row[] = order.map((id, index) => {
    const name = listedTopic(s, id)?.title ?? id;
    return {
      is: 'move',
      topic: id,
      a: name,
      up: index === 0 ? null : t('topics.up', { topic: name }),
      down: index === order.length - 1 ? null : t('topics.down', { topic: name }),
    };
  });
  return {
    is: 'page',
    id: 'move',
    key: 'move',
    tab: 'topics',
    top: topBack(t('topics.move')),
    body: [says(t('topics.moveHint')), group(...rows), choices(btn(t('do.done'), { do: 'back' }))],
  };
}

export function compareView(s: AppState, u: UiState, topic: string): PageView {
  const { renamed } = s.knowledge.source;
  const topicId = presentName(topic, renamed);
  const conflict = s.knowledge.list.conflicts.find((item) => presentName(item.topic, renamed) === topicId);
  if (conflict === undefined) {
    return {
      is: 'page',
      id: 'compare',
      key: 'compare',
      tab: 'topics',
      top: topBack(t('topics.both')),
      body: [choices(btn(t('do.done'), { do: 'back' }))],
    };
  }
  return {
    is: 'page',
    id: 'compare',
    key: 'compare',
    tab: 'topics',
    top: topBack(t('topics.both')),
    body: [
      says(t('topics.bothWhy')),
      group(
        pick(
          'version',
          conflict.newest,
          versionWhere(s, u, topicId, conflict.field, conflict.newest),
          { do: 'choose version', code: 'newest' },
          u.version === 'newest',
        ),
        pick(
          'version',
          conflict.other,
          versionWhere(s, u, topicId, conflict.field, conflict.other),
          { do: 'choose version', code: 'other' },
          u.version === 'other',
        ),
      ),
      choices(btn(t('topics.useThis'), { do: 'use version' })),
    ],
  };
}

/** One part of the topic page. Without a name it is only Part 7, because a name can be half the answer */
export function partRow(s: AppState, u: UiState, part: TopicPage['parts'][number], i: number): Row {
  const { state } = part;
  const mark = markOf(state);
  const label = part.name ?? t('topic.hidden', { n: i + 1 });
  const due = partDueLine(state?.due ?? null, s.today);
  const lines: string[] = [];

  if (mark === 'e') {
    lines.push(t('topic.notYet'));
    if (state !== null && due !== null) lines.push(due);
  } else if (mark === 's') {
    lines.push(t('topic.skipped'));
  } else if (state?.ends_as === 'corrected') {
    lines.push(t('topic.takenBack'));
    if (state.open === null && due !== null) lines.push(due);
  } else if (mark === 'o') {
    lines.push(t('topic.open'));
    if (state?.open === null && due !== null) lines.push(due);
  } else if (state?.ends_as === 'confirmed' || state?.judged_by === 'laptop') {
    lines.push(t('topic.byLaptop'));
    if (due !== null) lines.push(due);
  } else if (state?.ends_as === 'got it' || state?.ends_as === 'shaky' || state?.judged_by === 'you') {
    lines.push(t('topic.self'));
    if (due !== null) lines.push(due);
  } else if (state?.ends_as === 'explained') {
    lines.push(t('topic.explained'));
    if (due !== null) lines.push(due);
  } else if (state?.ends_as === 'with help') {
    lines.push(t('topic.help'));
    const detail = judgedLine(s, part, due);
    if (detail !== '') lines.push(detail);
  } else {
    lines.push(`${t('topic.alone')}. ${secondLook(s, u, state?.checked === true)}`);
    const detail = judgedLine(s, part, due);
    if (detail !== '') lines.push(detail);
  }

  return { is: 'part', parts: mark, a: label, lines };
}

export function topicView(s: AppState, u: UiState, id: string): PageView {
  const page = topicPage(knownOf(s), id);
  if (page === null) {
    return {
      is: 'page',
      id: 'topic',
      key: `topic ${id}`,
      tab: 'topics',
      top: topBack(t('topics.title')),
      body: [empty(t('topics.nothing', { text: id }))],
    };
  }

  const onList = page.on_list && s.knowledge.list.order.includes(page.id);
  const listed = listedTopic(s, page.id);
  const baseLine = onList && listed !== undefined ? topicLine(s, listed) : t('topics.new');
  const firstName = page.id.startsWith('new-') ? firstOwnName(s, page.id) : null;
  const under = firstName !== null && firstName !== page.title ? `${baseLine}. ${t('topics.renamed', { old: firstName })}` : baseLine;

  const body: Block[] = [head(page.title, under)];
  if (page.parts.some((part) => part.state?.ends_as === 'key wrong')) {
    body.push(plainNotice(t('topic.corrected')));
  } else if (page.parts.length > 0 && !page.checked) {
    body.push(plainNotice(t('topic.unchecked')));
  }

  if (page.sentence !== null) {
    body.push(section(t('topic.sentence')), group({ is: 'words', said: page.sentence }));
  }
  if (page.parts.length > 0) {
    body.push(section(t('topic.parts')), group(...page.parts.map((part, i) => partRow(s, u, part, i))));
  }
  if (page.needs.length > 0) {
    body.push(
      section(t('topic.needs')),
      group(
        ...page.needs.map((need) =>
          row(
            need.title,
            t(need.standing === 'known' ? 'topic.known' : need.standing === 'open' ? 'topic.stateOpen' : 'topic.nothing'),
            { go: { do: 'go', to: { page: 'topic', id: need.id } } },
          ),
        ),
      ),
    );
  }
  if (page.leads_to.length > 0) {
    body.push(
      section(t('topic.leads')),
      group(
        ...page.leads_to.map((lead) => {
          const leadListed = s.knowledge.list.order.includes(lead.id) ? listedTopic(s, lead.id) : undefined;
          return leadListed !== undefined
            ? topicRow(s, leadListed)
            : row(lead.title, t('topics.new'), { go: { do: 'go', to: { page: 'topic', id: lead.id } } });
        }),
      ),
    );
  }

  let action: Button;
  if (!onList) {
    action = btn(t('topic.start'), { do: 'put on list', topic: page.id });
  } else {
    const topicState = Object.hasOwn(s.knowledge.states, page.id) ? s.knowledge.states[page.id] : undefined;
    const go = { do: 'open lesson', topic: page.id, how: 'lesson' } as const;
    if (topicState?.in_the_middle === true) {
      action = btn(t('topic.carryOn'), go);
    } else if (topicState?.begun !== true) {
      action = btn(t('topic.start'), go);
    } else if (page.due !== null && page.due <= s.today) {
      action = btn(t('topic.revise'), go);
    } else {
      action = btn(t('topic.carryOn'), go);
    }
  }

  return {
    is: 'page',
    id: 'topic',
    key: `topic ${page.id}`,
    tab: 'topics',
    top: topBack(t('topics.title'), { menu: { do: 'menu' } }),
    body,
    foot: choices(action),
  };
}

export function editTopicView(s: AppState, u: UiState, id: string): PageView {
  const topicId = presentName(id, s.knowledge.source.renamed);
  const listed = listedTopic(s, topicId);
  const name = u.text['topic name'] ?? listed?.title ?? topicId;
  const note = u.text['topic note'] ?? listed?.note ?? '';
  const nameBad = u.bad['topic name'];
  const noteBad = u.bad['topic note'];
  return {
    is: 'page',
    id: 'topic.edit',
    key: `edit ${topicId}`,
    tab: 'topics',
    top: topBack(t('do.edit')),
    body: [
      group(
        field('topic name', t('topic.name'), name, nameBad === undefined ? {} : { bad: nameBad }),
        field('topic note', t('topic.note'), note, {
          type: 'area',
          ...(noteBad === undefined ? {} : { bad: noteBad }),
        }),
      ),
      choices(btn(t('topic.save'), { do: 'save topic', topic: topicId })),
    ],
  };
}

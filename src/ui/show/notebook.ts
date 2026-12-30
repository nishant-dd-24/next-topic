import type { AppState } from '../../app/app.ts';
import { monthPage, months, notebook, searchNotebook } from '../../app/pages.ts';
import type { Known, NotebookEntry } from '../../app/pages.ts';
import { SAY_BACK_QUESTION } from '../../core/lesson.ts';
import { momentOf } from '../../core/time.ts';
import type { Day } from '../../core/types.ts';
import { act, block, btn, empty, find, group, notice, pair, row, section, title, topBack, value } from '../blocks.ts';
import type { Block, PageView, Row, Under } from '../blocks.ts';
import { clockTime, heading, monthName, spell } from '../format.ts';
import type { UiState } from '../state.ts';
import { t } from '../t.ts';
import { knownOf } from './words.ts';

const MAX_HITS = 100;
const SEARCH_ONLY: ReadonlySet<NotebookEntry['stands']> = new Set(['not yet', 'unclear', 'question']);

function knownWithOlder(s: AppState, u: UiState): Known {
  const base = knownOf(s);
  if (u.older.entries.length === 0) return base;
  return { ...base, entries: [...base.entries, ...u.older.entries] };
}

function isFromMemory(entry: NotebookEntry): boolean {
  return entry.stands === 'got it' || entry.stands === 'shaky';
}

function isShown(entry: NotebookEntry): boolean {
  return entry.said !== null || isFromMemory(entry);
}

function noteRow(entry: NotebookEntry, offset: number): Row {
  let a: string;
  let b: Under;

  if (entry.seems_wrong) {
    a = entry.reply ?? entry.said ?? entry.asked ?? '';
    b = { problem: t('notebook.marked') };
  } else {
    switch (entry.stands) {
      case 'taken back':
        a = entry.said ?? '';
        b = { problem: t('notebook.taken') };
        break;
      case 'counted again':
        a = entry.said ?? '';
        b = t('notebook.counted');
        break;
      case 'skipped':
        a = entry.asked ?? entry.said ?? '';
        b = t('notebook.skipped', { text: entry.said ?? '' });
        break;
      case 'objection':
        a = entry.reply ?? entry.said ?? '';
        b = t('notebook.objection', { text: entry.said ?? '' });
        break;
      case 'not judged yet':
        a = entry.said ?? '';
        b = t('notebook.notJudged');
        break;
      case 'said back':
        a = entry.said ?? '';
        b = `${entry.title}, ${t(entry.asked === SAY_BACK_QUESTION ? 'notebook.said' : 'notebook.explained')}`;
        break;
      case 'got it':
      case 'shaky':
        a = entry.said ?? entry.asked ?? '';
        b = `${entry.title}, ${t('notebook.memory')}`;
        break;
      case 'right':
        a = entry.said ?? '';
        b = `${entry.title}, ${t(entry.alone ? 'notebook.alone' : 'notebook.help')}`;
        break;
      case 'explained':
        a = entry.said ?? '';
        b = `${entry.title}, ${t('topic.explained').toLowerCase()}`;
        break;
      case 'not yet':
      case 'unclear':
      case 'question':
        a = entry.said ?? '';
        b = `${entry.title}, ${t('topic.notYet').toLowerCase()}`;
        break;
    }
  }

  return {
    is: 'note',
    time: clockTime(momentOf(entry.at), offset),
    a,
    b,
    go: { do: 'go', to: { page: 'topic', id: entry.topic } },
  };
}

function dayBlocks(entries: readonly NotebookEntry[], today: Day, offset: number): Block[] {
  const byDay = new Map<Day, NotebookEntry[]>();
  for (const entry of entries) {
    const bucket = byDay.get(entry.day);
    if (bucket !== undefined) bucket.push(entry);
    else byDay.set(entry.day, [entry]);
  }
  const blocks: Block[] = [];
  for (const [day, items] of byDay) {
    blocks.push(section(heading(day, today)), group(...items.map((entry) => noteRow(entry, offset))));
  }
  return blocks;
}

/** The months whose texts are here, and the newest one whose texts aren't */
export function monthsHere(s: AppState, u: UiState): { all: string[]; here: string[]; missing: string | null } {
  const all = months(knownOf(s));
  const fetched = new Set(u.older.months);
  const whole = new Set(
    s.knowledge.known.entries
      .filter((entry) => entry.file.kind === 'lesson' && !entry.old)
      .map((entry) => entry.path),
  );
  const here: string[] = [];
  let missing: string | null = null;
  for (const month of all) {
    const hasMissingLesson = s.knowledge.known.entries.some(
      (entry) =>
        entry.file.kind === 'lesson' &&
        entry.old &&
        entry.file.day.slice(0, 7) === month &&
        !whole.has(entry.path),
    );
    if (fetched.has(month) || !hasMissingLesson) {
      here.push(month);
    } else if (missing === null) {
      missing = month;
    }
  }
  return { all, here, missing };
}

export function notebookView(s: AppState, u: UiState): PageView {
  const rawFind = u.text.find ?? '';
  const query = rawFind.trim();
  const base = {
    is: 'page' as const,
    id: 'notebook',
    key: 'notebook',
    tab: 'notebook' as const,
    foot: find(t('notebook.find'), rawFind),
  };

  const { all, here, missing } = monthsHere(s, u);
  const known = knownWithOlder(s, u);
  const entriesHere = here.flatMap((month) => notebook(known, month)).filter(isShown);

  if (query !== '') {
    const hits = searchNotebook(entriesHere, query).slice(0, MAX_HITS);
    if (hits.length === 0) {
      const noHit =
        missing === null
          ? empty(t('notebook.nohit', { text: query }))
          : empty(
              t('notebook.nohit', { text: query }),
              t('notebook.nohitOlder'),
              btn(t('notebook.searchOlder'), { do: 'search older' }),
            );
      return { ...base, body: [noHit] };
    }
    return { ...base, body: dayBlocks(hits, s.today, u.offset) };
  }

  if (all.length === 0) {
    return {
      ...base,
      body: [
        title(t('notebook.title')),
        empty(t('notebook.empty'), t('notebook.emptyWhy'), btn(t('topic.carryOn'), { do: 'go', to: { page: 'now' } })),
      ],
    };
  }

  const current = monthPage(knownOf(s), s.today.slice(0, 7));
  const listed = entriesHere.filter((entry) => entry.seems_wrong || !SEARCH_ONLY.has(entry.stands));
  const body: Block[] = [
    title(
      t('notebook.title'),
      t('notebook.hours', { h: spell(current.total), l: spell(current.longest) }),
      act(t('notebook.month'), { do: 'go', to: { page: 'month' } }),
    ),
    ...dayBlocks(listed, s.today, u.offset),
  ];

  if (missing !== null) {
    const name = monthName(missing, s.today);
    if (u.older.failed && u.older.wanted === missing) {
      body.push(
        block(
          notice(
            `${t('notebook.older', { month: name })}. ${t('notebook.olderWhy')}`,
            act(t('do.tryAgain'), { do: 'load month', month: missing }),
          ),
        ),
      );
    } else {
      body.push(pair(act(t('notebook.load', { month: name }), { do: 'load month', month: missing })));
    }
  }

  return { ...base, body };
}

export function monthView(s: AppState): PageView {
  const month = s.today.slice(0, 7);
  const page = monthPage(knownOf(s), month);
  const body: Block[] = [
    group(value(t('notebook.learned'), spell(page.total)), value(t('notebook.longest'), spell(page.longest))),
  ];
  if (page.minutes.length > 0) {
    body.push(
      section(t('notebook.bySubject')),
      group(...page.minutes.map((item) => value(item.subject === '' ? t('topics.yours') : item.subject, spell(item.minutes)))),
    );
  }
  if (page.ready_for_level.length > 0) {
    body.push(
      section(t('notebook.ready')),
      group(
        ...page.ready_for_level.map((topic) =>
          row(topic.title, t('notebook.readyWhy'), { go: { do: 'go', to: { page: 'topic', id: topic.id } } }),
        ),
      ),
    );
  }
  return {
    is: 'page',
    id: 'month',
    key: 'month',
    tab: 'notebook',
    top: topBack(monthName(month, s.today)),
    body,
  };
}

import type { AppState, ModelNow } from '../../app/app.ts';
import type { LessonView } from '../../app/session.ts';
import { presentName } from '../../core/list.ts';
import type { Model } from '../../core/types.ts';
import { act, btn, choices, empty, group, pick, push, row, section, seg, toggle, topBack } from '../blocks.ts';
import type { Act, Block, Place, Row, Sheet, View } from '../blocks.ts';
import { comesBack, exact, longDate } from '../format.ts';
import type { UiState } from '../state.ts';
import { t } from '../t.ts';
import { breakView, chatView, fixesView, fixView, pasteView, practiseView, quickEndView, shareView } from './learn.ts';
import { askView, lessonView } from './lesson.ts';
import { monthView, notebookView } from './notebook.ts';
import { nowView } from './now.ts';
import { addModelView, connectionView, firstRepliesView, keysView, limitView, lookView, modelsView, modelView, serviceView, settingsView, testView } from './settings.ts';
import { compareView, editTopicView, moveView, subjectView, topicsView, topicView } from './topics.ts';
import { levelName, levelWords, place } from './words.ts';

type ModelSheet = Extract<NonNullable<UiState['sheet']>, { is: 'model' }>;

/** The lesson that this page shows, or null when it isn't open yet or the page shows none */
function lessonAt(u: UiState, at: Place): LessonView | null {
  const { view } = u.lesson;
  if (at.page === 'quick') return view;
  return at.page === 'lesson' && view?.topic === at.topic ? view : null;
}

function licencesView(u: UiState): View {
  return {
    is: 'page',
    id: 'licences',
    key: 'licences',
    tab: 'settings',
    top: topBack(t('settings.licences')),
    body: (u.licences ?? []).flatMap(({ name, text }): Block[] => [section(name), { is: 'says', words: text }]),
  };
}

function pageAt(s: AppState, u: UiState, at: Place): View {
  switch (at.page) {
    case 'now':
      return nowView(s, u);
    case 'topics':
      return topicsView(s, u, at.list);
    case 'notebook':
      return notebookView(s, u);
    case 'settings':
      return settingsView(s, u);
    case 'lesson':
    case 'quick': {
      const lesson = lessonAt(u, at);
      if (lesson !== null) return lessonView(s, u, lesson);
      return { is: 'page', id: 'lesson', key: at.page === 'lesson' ? `lesson ${at.topic}` : 'quick', body: [] };
    }
    case 'ask':
      return askView(u);
    case 'break':
      return breakView(s, u, at.topic);
    case 'quick end':
      return quickEndView(s, u);
    case 'practise':
      return practiseView(u);
    case 'share':
      return shareView(s, u);
    case 'chat':
      return chatView(u);
    case 'paste':
      return pasteView(s, u);
    case 'fixes':
      return fixesView(s);
    case 'fix':
      return fixView(s, at);
    case 'subject':
      return subjectView(s, at.name);
    case 'move':
      return moveView(s);
    case 'compare':
      return compareView(s, u, at.topic);
    case 'topic':
      return topicView(s, u, at.id);
    case 'edit topic':
      return editTopicView(s, u, at.id);
    case 'month':
      return monthView(s);
    case 'look':
      return lookView(u);
    case 'models':
      return modelsView(s, u);
    case 'model':
      return modelView(s, at.name);
    case 'limit':
      return limitView(s, u);
    case 'test':
      return testView(s, u, at.role, at.model);
    case 'first replies':
      return firstRepliesView(u, at.model);
    case 'add model':
      return addModelView(s, u, at.edit);
    case 'service':
      return serviceView(s, u, at.edit);
    case 'connection':
      return connectionView(s, u);
    case 'keys':
      return keysView(s, u, at.only);
    case 'licences':
      return licencesView(u);
  }
}

// ---- the sheet

/** A row of a sheet that does one thing */
function line(words: string, go: Act, under?: string): Row {
  return row(words, under, { go, kind: 'slim plain' });
}

function daylight(u: UiState): Row {
  const on = u.look.light === 'day';
  return toggle('daylight', t('menu.daylight'), undefined, on, { do: 'daylight', on: !on });
}

function menuSheet(rows: (Row | null)[], head = t('do.menu')): Sheet {
  return { head, kids: [group(...rows)], bottom: [] };
}

function topicMenu(s: AppState, wanted: string): Sheet {
  const topic = presentName(wanted, s.knowledge.source.renamed);
  const next = line(t('topics.next'), { do: 'learn next', topic });
  if (!s.knowledge.list.order.includes(topic)) return menuSheet([next]);
  const begun = s.knowledge.states[topic]?.begun === true;
  return menuSheet(
    [
      next,
      line(t('topics.later'), { do: 'later', topic }, t('topics.laterWhy')),
      begun ? line(t('topic.quick'), { do: 'open lesson', topic, how: 'one question' }) : null,
      line(t('do.edit'), { do: 'go', to: { page: 'edit topic', id: topic } }),
      line(t('topics.drop'), { do: 'drop', topic }, t('topics.dropWhy')),
    ],
    s.knowledge.list.topics[topic]?.title ?? topic,
  );
}

function lessonMenu(s: AppState, u: UiState, v: LessonView): Sheet {
  const { topic, model } = v;
  const used = model === null ? null : `${model.name}, ${levelName(model.thinking)}`;
  const aloud = s.settings['aloud'] === true;
  const listed = s.knowledge.list.order.includes(topic);
  return menuSheet([
    row(t('menu.model'), used, { go: { do: 'model sheet' }, kind: 'plain' }),
    v.turns.some((one) => one.reply !== '') ? line(t('menu.wrong'), { do: 'seems wrong' }) : null,
    u.laptop ? null : toggle('aloud', t('menu.aloud'), undefined, aloud, { do: 'aloud', on: !aloud }),
    daylight(u),
    listed ? line(t('menu.about'), { do: 'go', to: { page: 'topic', id: topic } }) : null,
    listed ? line(t('menu.other'), { do: 'other app', topic }) : null,
  ]);
}

function menuAt(s: AppState, u: UiState, at: Place): Sheet {
  if (at.page === 'topic') return topicMenu(s, at.id);
  const lesson = lessonAt(u, at);
  if (lesson !== null) return lessonMenu(s, u, lesson);
  return menuSheet([
    line(t('menu.practise'), { do: 'go', to: { page: 'practise', topic: null } }),
    line(t('menu.paste'), { do: 'go', to: { page: 'paste' } }),
    line(t('menu.other'), { do: 'other app', topic: null }),
    daylight(u),
  ]);
}

/** Until when a model can't be used, or why. null: it can */
function whyNot(s: AppState, u: UiState, model: Model, now: ModelNow): string | null {
  if (now.key !== 'ok') return t('models.refused');
  if (model.mark === 'paid' && s.money.state === 'reached') return t('pick.paused', { date: longDate(s.today.slice(0, 7), 1) });
  const { pause } = now;
  if (pause === null) return null;
  switch (pause.why) {
    case 'busy':
      return null;
    case 'day used':
      return pause.until === null ? t('models.down') : t('pick.again', { time: comesBack(pause.until, u.now, u.offset) });
    case 'key':
      return t('models.refused');
    case 'gone':
      return t('models.gone');
    case 'charged': {
      const paid = [model.thinking, ...model.levels].map((level) => now.pace[level]).find((one) => one !== undefined && one.usd > 0);
      return t('models.charged', { cost: exact((paid?.usd ?? 0) * s.knowledge.settings.inr_per_usd) });
    }
    case 'credit':
      return t('models.credit');
    case 'refused':
      return t('models.content');
    case 'down':
      return t('models.down');
  }
}

function modelSheet(s: AppState, u: UiState, at: Place, sheet: ModelSheet): Sheet {
  const { teach, models, inr_per_usd } = s.knowledge.settings;
  const kids: Block[] = [];
  let usable = false;
  for (const model of teach.flatMap((name) => models.filter((one) => one.name === name))) {
    const now = s.models[model.name];
    if (model.removed === true || now === undefined || now.key === 'none') continue;
    const why = whyNot(s, u, model, now);
    kids.push(section(model.name));
    if (why !== null) {
      kids.push(group(row(levelName(model.thinking), why)));
      continue;
    }
    usable = true;
    kids.push(
      group(
        ...model.levels.map((level) =>
          pick(
            'model',
            levelName(level),
            levelWords(model, level, now, inr_per_usd),
            { do: 'pick model', model: model.name, level },
            sheet.model === model.name && sheet.level === level,
          ),
        ),
      ),
    );
  }

  const manage = act(t('pick.manage'), { do: 'go', to: { page: 'models' } });
  const head = t('pick.title');
  if (usable) {
    const hold = seg(
      'hold',
      t('pick.hold'),
      [
        ['next', t('pick.next'), { do: 'pick for', for: 'next' }],
        ['lesson', t('pick.lesson'), { do: 'pick for', for: 'lesson' }],
        ['always', t('pick.always'), { do: 'pick for', for: 'always' }],
      ],
      sheet.for,
    );
    const use = btn(t('pick.use', { model: sheet.model, level: levelName(sheet.level) }), { do: 'use model' });
    return { head, kids, bottom: [section(t('pick.hold')), hold, choices(use, manage)] };
  }
  const topic = lessonAt(u, at)?.topic ?? (at.page === 'lesson' ? at.topic : null);
  // A question of their own that isn't on the list can't go to another chat app
  const own = topic !== null && topic.startsWith('new-') && !s.knowledge.list.order.includes(topic);
  const other = own ? [] : [btn(t('lesson.otherApp'), { do: 'other app', topic })];
  return { head, kids, bottom: [choices(...other, manage)] };
}

function sheetOf(s: AppState, u: UiState, at: Place): Sheet | null {
  if (u.sheet === null) return null;
  return u.sheet.is === 'menu' ? menuAt(s, u, at) : modelSheet(s, u, at, u.sheet);
}

/** The whole screen: the page on top of the stack, its sheet and its message */
export function viewOf(s: AppState, u: UiState): View {
  const at = place(u);
  const view = pageAt(s, u, at);
  const over = sheetOf(s, u, at);
  const { toast } = u;
  return {
    ...view,
    ...(over === null ? {} : { over }),
    ...(toast === null ? {} : { toast: { words: toast.words, ...(toast.undo ? { act: act(t('do.undo'), { do: 'undo' }) } : {}) } }),
  };
}
/** The page is open in another tab. The app isn't started then, so this needs nothing */
export function elsewhereView(): View {
  const use = btn(t('connect.hereDo'), { do: 'use here' });
  return { is: 'page', id: 'elsewhere', key: 'elsewhere', body: [push(empty(t('connect.here'), t('connect.hereWhy'), use)), push()] };
}

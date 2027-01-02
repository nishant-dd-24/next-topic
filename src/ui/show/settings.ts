import type { AiKey, AppState, ModelNow } from '../../app/app.ts';
import { trialCost } from '../../app/trying.ts';
import type { ErrorCode } from '../../core/errors.ts';
import { readAddress } from '../../core/services.ts';
import { addDays, daysBetween, isDay, longDay, stampFrom } from '../../core/time.ts';
import type { Day, Level, Model, TriedChecker, TriedTutor, UsedKind } from '../../core/types.ts';
import {
  act,
  block,
  btn,
  choices,
  empty,
  field,
  group,
  head,
  notice,
  pair,
  pick,
  plainNotice,
  row,
  says,
  section,
  seg,
  title,
  toggle,
  topBack,
  value,
} from '../blocks.ts';
import type { Block, Button, FieldName, PageView, Row } from '../blocks.ts';
import { errorText } from '../errors.ts';
import { clockTime, comesBack, date, dayAndTime, dayName, exact, monthName, rough, seconds } from '../format.ts';
import { THEMES } from '../generated.ts';
import type { UiState } from '../state.ts';
import { t } from '../t.ts';
import { NO_ANSWER, SERVICES } from './known.ts';
import { keyAct, levelName, levelWords, paceOf } from './words.ts';

const AI_KEYS: readonly AiKey[] = ['openrouter', 'google', 'meta'];
const TOKEN_PROBLEMS: ReadonlySet<ErrorCode> = new Set<ErrorCode>([
  'TOKEN_REFUSED',
  'TOKEN_READ_ONLY',
  'TOKEN_KIND',
  'REPO_WRONG',
]);
const DEFAULT_LEVELS: readonly Level[] = ['low', 'high', 'max'];
/** What services that work like OpenAI know in common */
const OWN_LEVELS: readonly Level[] = ['low', 'medium', 'high'];
const MAX_LEFT_OUT = 50;
const MAX_FIRST_REPLIES = 10;
const TUTOR_COUNT = 60;
const CHECKER_COUNT = 16;

function lightLabel(u: UiState): string {
  if (u.look.light === 'night') return t('settings.night');
  if (u.look.light === 'day') return t('settings.day');
  return t(u.laptop ? 'settings.autoLaptop' : 'settings.auto');
}

function waitingText(count: number): string {
  return count === 1 ? t('one.notSent') : t('connect.waiting', { n: count });
}

function dayAfterOn(day: Day, today: Day): string {
  const name = dayName(day, today);
  return name === 'today' || name === 'yesterday' ? date(day, today) : name;
}

function tokenDay(day: Day, today: Day): string {
  const base = longDay(day);
  return day.slice(0, 4) === today.slice(0, 4) ? base : `${base} ${day.slice(0, 4)}`;
}

function activeModels(s: AppState): Model[] {
  return s.knowledge.settings.models.filter((model) => model.removed !== true);
}

function findActive(s: AppState, name: string): Model | undefined {
  return activeModels(s).find((model) => model.name === name);
}

function firstTutorName(s: AppState): string | undefined {
  const active = new Set(activeModels(s).map((model) => model.name));
  return s.knowledge.settings.teach.find((name) => active.has(name));
}

function chargedCost(s: AppState, model: Model, now: ModelNow): string {
  const onLevel = now.pace[model.thinking]?.usd ?? 0;
  const highest = Object.values(now.pace).reduce((max, one) => Math.max(max, one?.usd ?? 0), 0);
  const usd = onLevel > 0 ? onLevel : highest;
  return exact(usd * s.knowledge.settings.inr_per_usd);
}

function modelRow(s: AppState, u: UiState, model: Model, label: string, tested: boolean): Row {
  const now = s.models[model.name];
  if (now !== undefined) {
    if (now.key === 'none') {
      return row(model.name, t('connect.paste'), { go: keyAct(s, model.service) });
    }
    if (now.key === 'unreadable' || now.pause?.why === 'key') {
      return {
        is: 'no',
        a: model.name,
        problem: t('models.refused'),
        acts: [act(t('lesson.replaceKey'), keyAct(s, model.service))],
      };
    }
    if (now.pause !== null && now.pause.why !== 'busy') {
      switch (now.pause.why) {
        case 'credit':
          return { is: 'no', a: model.name, problem: t('models.credit'), acts: [] };
        case 'refused':
          return { is: 'no', a: model.name, problem: t('models.content'), acts: [] };
        case 'gone':
          return {
            is: 'no',
            a: model.name,
            problem: t('models.gone'),
            acts: [
              act(t('do.edit'), { do: 'go', to: { page: 'add model', edit: model.name } }),
              act(t('do.remove'), { do: 'remove model', model: model.name }),
            ],
          };
        case 'down':
          return { is: 'no', a: model.name, problem: t('models.down'), acts: [] };
        case 'charged':
          return {
            is: 'no',
            a: model.name,
            problem: t('models.charged', { cost: chargedCost(s, model, now) }),
            acts: [
              act(t('models.markPaid'), { do: 'mark paid', model: model.name }),
              act(t('do.remove'), { do: 'remove model', model: model.name }),
            ],
          };
        case 'day used': {
          const under =
            now.pause.until === null
              ? t('models.down')
              : t('models.usedUp', { time: comesBack(now.pause.until, u.now, u.offset) });
          return row(model.name, under, { go: { do: 'go', to: { page: 'model', name: model.name } } });
        }
      }
    }
  }

  let under: string;
  if (!tested) {
    under = t('models.untested');
  } else {
    const pace = paceOf(model, model.thinking, now, s.knowledge.settings.inr_per_usd);
    const level = levelName(model.thinking);
    if (pace === null) {
      under = `${level}. ${t('pick.unmeasured')}`;
    } else if (model.mark === 'free') {
      under = t('models.rowFree', { level, s: seconds(pace.ms) });
    } else {
      under = t('models.row', { level, cost: exact(pace.inr), s: seconds(pace.ms) });
    }
  }
  return row(label, under, { go: { do: 'go', to: { page: 'model', name: model.name } } });
}

function testErrorNotice(s: AppState, code: ErrorCode | null | undefined): Block | null {
  if (code === null || code === undefined) return null;
  const words = NO_ANSWER.has(code)
    ? t('more.noReply')
    : code === 'LIMIT_REACHED'
      ? t('lesson.limit', { sum: rough(s.money.limit_inr) })
      : errorText(code);
  return block(notice(words));
}

type Asked = Extract<NonNullable<NonNullable<UiState['add']>['asked']>, { error: ErrorCode }>;

/** What a service said no to. address: that of an added one, whose own ways of saying no have sentences of their own */
function addErrorNotice(s: AppState, { error: code, field: name }: Asked, service: string, address: string | null, level: Level): Block | null {
  if (code === 'AI_NO_MODEL') return null;
  if (code === 'OFFLINE') return block(notice(t('add.offline')));
  if (code === 'AI_KEY') {
    const own = s.services.find((one) => one.code === service);
    const state = service === 'openrouter' || service === 'google' || service === 'meta' ? s.keys[service].state : own?.key;
    // On the page of the service itself the key stands right above
    if (service === '') return block(notice(t('add.wrongKey')));
    if (state === 'none') return block(notice(t('more.keyFirst'), act(t('connect.paste'), keyAct(s, service))));
    return block(notice(t('add.wrongKey'), act(t('lesson.replaceKey'), keyAct(s, service))));
  }
  if (code === 'AI_BLOCKED') return block(notice(t('add.noPages')));
  if (code === 'AI_FIELD') return block(notice(t('add.noField', { field: name ?? '' })));
  if (address !== null && code === 'AI_LEVEL') return block(notice(t('add.noLevel', { level: levelName(level) })));
  if (address !== null && code === 'AI_DOWN') return block(notice(t('add.nobody', { address })));
  if (NO_ANSWER.has(code)) return block(notice(t('more.noReply')));
  return block(notice(errorText(code)));
}

export function settingsView(s: AppState, u: UiState): PageView {
  const tutor = firstTutorName(s);
  const used = rough(s.money.spent_inr);
  const limit = rough(s.money.limit_inr);
  const modelsLine = tutor === undefined ? t('models.of', { used, limit }) : t('more.teaches', { model: tutor, used, limit });
  const connectionLine =
    s.sync.unsent > 0
      ? waitingText(s.sync.unsent)
      : s.connected
        ? t('connect.allSent')
        : t('notice.connectDo');
  const breaks = s.settings['breaks'] !== false;
  const aloud = s.settings['aloud'] === true;

  return {
    is: 'page',
    id: 'settings',
    key: 'settings',
    tab: 'settings',
    body: [
      title(t('settings.title')),
      group(
        row(t('settings.look'), `${THEMES[u.look.theme].name}, ${lightLabel(u).toLowerCase()}`, {
          go: { do: 'go', to: { page: 'look' } },
        }),
        row(t('settings.models'), modelsLine, { go: { do: 'go', to: { page: 'models' } } }),
        row(t('settings.connection'), connectionLine, { go: { do: 'go', to: { page: 'connection' } } }),
      ),
      section(t('settings.lessons')),
      group(
        toggle('breaks', t('settings.breaks'), t('settings.breaksWhy'), breaks, { do: 'breaks', on: !breaks }),
        u.laptop
          ? null
          : toggle('aloud', t('settings.aloud'), t('settings.aloudWhy'), aloud, { do: 'aloud', on: !aloud }),
      ),
      section(t('settings.about')),
      group(
        row(t('settings.version', { v: u.version_name }), t(u.laptop ? 'settings.versionLaptop' : 'settings.versionWhy')),
        row(t('settings.licences'), undefined, { go: { do: 'go', to: { page: 'licences' } } }),
      ),
    ],
  };
}

export function lookView(u: UiState): PageView {
  const headText = t('settings.look');
  return {
    is: 'page',
    id: 'look',
    key: `look ${headText}`,
    tab: 'settings',
    top: topBack(headText),
    body: [
      section(t('settings.theme')),
      {
        is: 'tiles',
        label: t('settings.theme'),
        tiles: (['charcoal', 'rosewood', 'gold'] as const).map((theme) => ({ theme, name: THEMES[theme].name, says: `${THEMES[theme].about}. ${t('settings.themeWhy')}` })),
        on: u.look.theme,
        light: u.look.light,
        sample: t('settings.preview'),
      },
      section(t('settings.light')),
      seg(
        'light',
        t('settings.light'),
        [
          ['night', t('settings.night'), { do: 'light', light: 'night' }],
          ['day', t('settings.day'), { do: 'light', light: 'day' }],
          ['auto', t(u.laptop ? 'settings.autoLaptop' : 'settings.auto'), { do: 'light', light: 'auto' }],
        ],
        u.look.light,
      ),
      section(t('settings.size')),
      group(row(t(u.laptop ? 'settings.sizeLaptop' : 'settings.sizeWhy'), undefined, { kind: 'slim plain' })),
    ],
  };
}

export function passedTest(model: Model | undefined): TriedChecker | undefined {
  if (model === undefined) return undefined;
  const passed = model.tried_check.filter((one) => one.passed);
  return passed.find((one) => one.thinking === model.thinking) ?? passed[0];
}

export function modelsView(s: AppState, u: UiState): PageView {
  const headText = t('settings.models');
  const active = activeModels(s);
  if (active.length === 0) {
    return {
      is: 'page',
      id: 'models',
      key: `models ${headText}`,
      tab: 'settings',
      top: topBack(headText),
      body: [
        empty(
          t('models.noTutor'),
          t('models.noTutorWhy'),
          btn(t('models.add'), { do: 'go', to: { page: 'add model', edit: null } }),
          act(t('lesson.otherApp'), { do: 'other app', topic: null }),
        ),
      ],
    };
  }

  const byName = new Map(active.map((model) => [model.name, model]));
  const { teach, check, inr_per_usd } = s.knowledge.settings;
  const teachRows: Row[] = [];
  const shown = new Set<string>();
  for (const name of teach) {
    const model = byName.get(name);
    if (model === undefined || shown.has(name)) continue;
    const label = shown.size === 0 ? model.name : t('models.then', { model: model.name });
    teachRows.push(modelRow(s, u, model, label, true));
    shown.add(name);
  }
  for (const model of active) {
    if (shown.has(model.name)) continue;
    teachRows.push(modelRow(s, u, model, model.name, false));
  }

  const checkerCandidates: Model[] = [];
  const seenCheckers = new Set<string>();
  const addChecker = (name: string | null): void => {
    if (name === null || seenCheckers.has(name)) return;
    const found = byName.get(name);
    if (found === undefined) return;
    seenCheckers.add(name);
    checkerCandidates.push(found);
  };
  addChecker(check);
  for (const name of teach) {
    const found = byName.get(name);
    if (found?.mark === 'free') addChecker(name);
  }

  let checker: { model: Model; passed: TriedChecker } | null = null;
  for (const model of checkerCandidates) {
    const passed = passedTest(model);
    if (passed !== undefined) {
      checker = { model, passed };
      break;
    }
  }

  const fallbackTarget =
    (check !== null && byName.has(check) ? check : undefined) ?? checkerCandidates[0]?.name ?? active[0]?.name;
  const checkerBlock: Block[] =
    checker !== null
      ? [
          section(t('models.check')),
          group(
            row(
              checker.model.name,
              `${levelName(checker.passed.thinking)}. ${t('models.passedOn', { day: dayAfterOn(checker.passed.on, s.today) })}`,
              { go: { do: 'go', to: { page: 'test', role: 'check', model: checker.model.name } } },
            ),
          ),
          says(t('models.checkWhy')),
        ]
      : [
          section(t('models.check')),
          group(
            row(
              t('models.nobody'),
              t('models.nobodyWhy'),
              fallbackTarget === undefined
                ? {}
                : { go: { do: 'go', to: { page: 'test', role: 'check', model: fallbackTarget } } },
            ),
          ),
          says(t('notice.noChecker')),
        ];

  const { month, limit_inr } = s.money;
  const monthInr = month.usd * inr_per_usd;
  const pct = limit_inr > 0 ? Math.round((monthInr / limit_inr) * 100) : 0;
  const purposeRow = (label: string, kind: UsedKind, alwaysSum: boolean): Row => {
    const inr = month.by_kind[kind].usd * inr_per_usd;
    return value(label, !alwaysSum && inr === 0 ? t('models.free') : exact(inr));
  };

  const body: Block[] = [
    section(t('models.teach')),
    group(...teachRows),
    ...checkerBlock,
    pair(
      act(t('models.add'), { do: 'go', to: { page: 'add model', edit: null } }),
      act(t('models.service'), { do: 'go', to: { page: 'service' } }),
    ),
    section(monthName(s.today.slice(0, 7), s.today)),
    group(
      {
        is: 'meter',
        head: t('models.of', { used: rough(monthInr), limit: rough(limit_inr) }),
        used: monthInr,
        limit: limit_inr,
        tick: 80,
        words: `${String(pct)}%`,
      },
      purposeRow(t('models.teaching'), 'teach', true),
      purposeRow(t('models.again'), 'again', true),
      purposeRow(t('models.second'), 'look', false),
      purposeRow(t('models.drafts'), 'draft', false),
      purposeRow(t('models.tests'), 'test', false),
      row(t('models.limit'), rough(limit_inr), { go: { do: 'go', to: { page: 'limit' } } }),
    ),
  ];

  if (month.replies > 0) {
    const share = t('models.share', { n: Math.round(month.again * 100) });
    body.push(says(month.estimated ? `${share}. ${t('models.estimate')}.` : `${share}.`));
  } else if (month.estimated) {
    body.push(says(`${t('models.estimate')}.`));
  }

  return {
    is: 'page',
    id: 'models',
    key: `models ${headText}`,
    tab: 'settings',
    top: topBack(headText),
    body,
  };
}

export function limitView(s: AppState, u: UiState): PageView {
  const headText = t('models.limit');
  const bad = u.bad.limit;
  return {
    is: 'page',
    id: 'limit',
    key: `limit ${headText}`,
    tab: 'settings',
    top: topBack(headText),
    body: [
      group(field('limit', headText, u.text.limit ?? String(s.money.limit_inr), bad === undefined ? {} : { bad })),
      choices(btn(t('do.done'), { do: 'save limit' })),
    ],
  };
}

export function modelView(s: AppState, name: string): PageView {
  const found = findActive(s, name);
  if (found === undefined) {
    return {
      is: 'page',
      id: 'model',
      key: `model ${name}`,
      tab: 'settings',
      top: topBack(name),
      body: [empty(t('models.gone'))],
    };
  }

  const now = s.models[found.name];
  const { inr_per_usd } = s.knowledge.settings;
  const levelRows = found.levels.map((level) => {
    const failed = found.tried?.thinking === level && !tutorPassed(found.tried);
    const under = failed
      ? t('models.notPassed', { level: levelName(level) })
      : levelWords(found, level, now, inr_per_usd);
    return pick('level', levelName(level), under, { do: 'model level', model: found.name, level }, level === found.thinking);
  });

  const tutorLine =
    found.tried === null
      ? t('models.untested')
      : tutorPassed(found.tried)
        ? t('models.passedOn', { day: dayAfterOn(found.tried.on, s.today) })
        : t('models.notPassed', { level: levelName(found.tried.thinking ?? found.thinking) });

  const showChecker =
    found.mark === 'free' || s.knowledge.settings.check === found.name || found.tried_check.length > 0;
  const checkOnLevel = found.tried_check.find((one) => one.thinking === found.thinking);
  const checkPassed = passedTest(found);
  const checkLine =
    checkOnLevel !== undefined
      ? checkOnLevel.passed
        ? t('models.passedOn', { day: dayAfterOn(checkOnLevel.on, s.today) })
        : t('models.notPassed', { level: levelName(checkOnLevel.thinking) })
      : checkPassed !== undefined
        ? t('models.passedOn', { day: dayAfterOn(checkPassed.on, s.today) })
        : found.tried_check[0] !== undefined
          ? t('models.notPassed', { level: levelName(found.tried_check[0].thinking) })
          : t('models.untested');

  const testRows: (Row | null)[] = [
    row(t('test.tutor'), tutorLine, { go: { do: 'go', to: { page: 'test', role: 'teach', model: found.name } } }),
    showChecker
      ? row(t('test.checker'), checkLine, { go: { do: 'go', to: { page: 'test', role: 'check', model: found.name } } })
      : null,
  ];

  const teachDistrusted = s.distrusted.some((one) => one.model === found.model && one.role === 'teach');
  const checkDistrusted = s.distrusted.some((one) => one.model === found.model && one.role === 'check');
  const body: Block[] = [
    section(t('models.level')),
    group(...levelRows),
    section('Tests'),
    group(...testRows),
    block(
      group(
        row(t('do.edit'), undefined, {
          go: { do: 'go', to: { page: 'add model', edit: found.name } },
          kind: 'slim plain',
        }),
        teachDistrusted
          ? row(t('models.trust'), t('models.trustWhy'), {
              go: { do: 'trust', model: found.model, role: 'teach' },
              chev: false,
            })
          : row(t('models.distrust'), t('models.distrustWhy'), {
              go: { do: 'distrust', model: found.model, role: 'teach' },
              chev: false,
            }),
        checkDistrusted
          ? row(t('models.trust'), t('models.trustWhy'), {
              go: { do: 'trust', model: found.model, role: 'check' },
              chev: false,
            })
          : null,
        row(t('do.remove'), undefined, {
          go: { do: 'remove model', model: found.name },
          kind: 'slim plain',
          chev: false,
        }),
      ),
    ),
  ];

  if (firstTutorName(s) !== found.name) {
    body.push(choices(btn(t('models.useFor'), { do: 'let teach', model: found.name })));
  }

  return {
    is: 'page',
    id: 'model',
    key: `model ${found.name}`,
    tab: 'settings',
    top: topBack(found.name),
    body,
  };
}

export function tutorPassed(tried: TriedTutor): boolean {
  return tried.wrong_accepted <= 3 && tried.right_refused <= 2 && tried.hidden_words <= 8;
}

export function testView(s: AppState, u: UiState, role: 'teach' | 'check', name: string): PageView {
  const headText = t(role === 'teach' ? 'test.tutor' : 'test.checker');
  const found = findActive(s, name);
  if (found === undefined) {
    return {
      is: 'page',
      id: 'test',
      key: `test ${headText}`,
      tab: 'settings',
      top: topBack(headText),
      body: [empty(t('models.gone'))],
    };
  }

  const all = role === 'teach' ? TUTOR_COUNT : CHECKER_COUNT;
  const now = s.models[found.name];
  const { inr_per_usd } = s.knowledge.settings;
  const uiTrial = u.trial !== null && u.trial.model === found.name && u.trial.role === role ? u.trial : null;
  const keptTrial =
    s.trial !== null && s.trial.model === found.name && s.trial.role === role && s.trial.thinking === found.thinking
      ? s.trial
      : null;
  const err = testErrorNotice(s, uiTrial?.error);
  const progressText = (done: number): string =>
    t(role === 'teach' ? 'test.running' : 'test.runningCheck', { n: done, all });
  const body: Block[] = [];

  if (uiTrial?.running === true) {
    const done = uiTrial.trial?.done ?? keptTrial?.done ?? 0;
    const usd = uiTrial.trial?.usd ?? 0;
    body.push(
      head(progressText(done)),
      group({
        is: 'meter',
        head: `${found.name}, ${levelName(found.thinking)}`,
        used: done,
        limit: all,
        words: found.mark === 'free' ? t('models.free') : exact(usd * inr_per_usd),
      }),
      choices(act(t('test.stop'), { do: 'stop test' })),
    );
  } else if (keptTrial !== null) {
    const pauseUntil = now?.pause?.why === 'day used' ? now.pause.until : null;
    let under: string | undefined;
    if (pauseUntil !== null) {
      const todayLocal = stampFrom(u.now, u.offset).slice(0, 10);
      const untilDay = stampFrom(pauseUntil, u.offset).slice(0, 10);
      if (untilDay === addDays(todayLocal, 1)) {
        under = t('test.tomorrow', { time: clockTime(pauseUntil, u.offset) });
      } else if (untilDay === todayLocal) {
        under = t('more.goesOn', { time: clockTime(pauseUntil, u.offset) });
      } else {
        under = t('more.goesOn', { time: comesBack(pauseUntil, u.now, u.offset) });
      }
    }
    body.push(head(progressText(keptTrial.done), under));
    if (err !== null) body.push(err);
    const usd = uiTrial?.trial?.usd ?? 0;
    body.push(
      group({
        is: 'meter',
        head: `${found.name}, ${levelName(found.thinking)}`,
        used: keptTrial.done,
        limit: all,
        words: found.mark === 'free' ? t('models.free') : exact(usd * inr_per_usd),
      }),
      pauseUntil !== null
        ? choices(act(t('test.stop'), { do: 'stop test' }))
        : choices(btn(t('test.run'), { do: 'run test' }), act(t('test.stop'), { do: 'stop test' })),
    );
  } else if (role === 'teach' && found.tried !== null && found.tried.thinking === found.thinking) {
    const res = found.tried;
    const passed = tutorPassed(res);
    body.push(
      head(
        t(passed ? 'test.passed' : 'test.failed', { level: levelName(found.thinking) }),
        `${found.name}, ${dayName(res.on, s.today)}`,
      ),
    );
    if (err !== null) body.push(err);
    body.push(
      group(
        {
          is: 'count',
          a: t('test.accepted'),
          b: t('test.limit', { n: res.wrong_accepted, all: 40, max: 3 }),
          bad: res.wrong_accepted > 3,
        },
        {
          is: 'count',
          a: t('test.refused'),
          b: t('test.limit', { n: res.right_refused, all: 20, max: 2 }),
          bad: res.right_refused > 2,
        },
        {
          is: 'count',
          a: t('test.hidden'),
          b: t('test.limit', { n: res.hidden_words, all: 40, max: 8 }),
          bad: res.hidden_words > 8,
        },
        res.wait_ms === undefined ? null : value(t('test.wait'), `${String(seconds(res.wait_ms))} s`),
        found.mark === 'free'
          ? value(t('test.price'), t('models.free'))
          : res.usd === undefined
            ? null
            : value(t('test.price'), exact(res.usd * inr_per_usd)),
        row(t('test.read'), undefined, {
          go: { do: 'go', to: { page: 'first replies', model: found.name } },
          kind: 'slim plain',
        }),
      ),
    );
    if (!passed) {
      body.push(choices(btn(t('lesson.change'), { do: 'go', to: { page: 'model', name: found.name } })));
    }
  } else if (role === 'check' && found.tried_check.some((one) => one.thinking === found.thinking)) {
    const res = found.tried_check.find((one) => one.thinking === found.thinking);
    if (res !== undefined) {
      const worst = res.worst ?? 0;
      const bigKind = worst > 10 || (res.passed && worst > 5);
      const kindAll = bigKind ? 20 : 10;
      const kindMax = bigKind ? 10 : 5;
      const hasOther =
        found.levels.includes('xhigh') &&
        found.thinking !== 'xhigh' &&
        !found.tried_check.some((one) => one.thinking === 'xhigh');
      const under = res.passed
        ? `${found.name}, ${dayName(res.on, s.today)}`
        : hasOther
          ? t('test.failedNext', { level: levelName('xhigh') })
          : t('test.failedHelium');
      body.push(head(t(res.passed ? 'test.passed' : 'test.failed', { level: levelName(found.thinking) }), under));
      if (err !== null) body.push(err);
      body.push(
        group(
          {
            is: 'count',
            a: t('test.missed'),
            b: t('test.limit', { n: res.missed, all: 40, max: 10 }),
            bad: res.missed > 10,
          },
          {
            is: 'count',
            a: t('test.kinds'),
            b: t('test.limit', { n: worst, all: kindAll, max: kindMax }),
            bad: worst > kindMax,
          },
          {
            is: 'count',
            a: t('test.alarms'),
            b: t('test.limit', { n: res.false_alarms, all: 130, max: 2 }),
            bad: res.false_alarms > 2,
          },
          { is: 'count', a: t('test.given'), v: t('test.found', { n: res.gave_away_found, all: 8 }) },
        ),
      );
      if (res.passed) {
        const checkDistrusted = s.distrusted.some((one) => one.model === found.model && one.role === 'check');
        body.push(
          block(
            group(
              checkDistrusted
                ? row(t('models.trust'), t('models.trustWhy'), {
                    go: { do: 'trust', model: found.model, role: 'check' },
                    chev: false,
                  })
                : row(t('models.distrust'), t('models.distrustCheckWhy'), {
                    go: { do: 'distrust', model: found.model, role: 'check' },
                    chev: false,
                  }),
            ),
          ),
        );
      } else if (!hasOther) {
        body.push(choices(btn(t('test.addHelium'), { do: 'go', to: { page: 'add model', edit: null } })));
      }
    }
  } else {
    body.push(
      head(
        t('test.none', { level: levelName(found.thinking) }),
        t(role === 'teach' ? 'test.tutorWhy' : 'test.checkerWhy'),
      ),
    );
    if (err !== null) body.push(err);
    if (found.mark === 'free') {
      body.push(says(t('test.costFree', { n: all })), choices(btn(t('test.run'), { do: 'run test' })));
    } else {
      const hasPrices = found.usd_per_million_in !== undefined && found.usd_per_million_out !== undefined;
      const cost = hasPrices ? trialCost(found, role) * inr_per_usd : 0;
      const left = Math.max(0, s.money.limit_inr - s.money.spent_inr);
      if (hasPrices && cost > left) {
        body.push(block(notice(t('test.tooDear', { cost: rough(cost), left: exact(left) }))));
      } else {
        const pace = paceOf(found, found.thinking, now, inr_per_usd);
        const m = Math.max(1, Math.round(((pace?.ms ?? 6_000) * all) / 60_000));
        body.push(says(t('test.cost', { cost: rough(cost), m })), choices(btn(t('test.run'), { do: 'run test' })));
      }
    }
  }

  return {
    is: 'page',
    id: 'test',
    key: `test ${headText}`,
    tab: 'settings',
    top: topBack(headText),
    body,
  };
}

export function firstRepliesView(u: UiState, name: string): PageView {
  const headText = t('test.replies');
  const shown = u.replies.slice(0, MAX_FIRST_REPLIES);
  const body: Block[] = [says(t('test.repliesWhy'))];
  if (shown.length === 0) {
    body.push(empty(t('models.untested')));
  } else {
    body.push(
      block(
        group(
          ...shown.map(
            (one): Row => ({
              is: 'facts',
              rows: [
                [t('fix.asked'), one.question],
                [t('test.prepared'), one.said],
                [t('fix.tutor', { model: name }), one.reply],
              ],
            }),
          ),
        ),
      ),
    );
  }
  return {
    is: 'page',
    id: 'replies',
    key: `replies ${headText}`,
    tab: 'settings',
    top: topBack(headText),
    body,
  };
}

/** Paid or free, and what belongs to it */
function costBlocks(s: AppState, u: UiState, edited: Model | undefined, name: string, mark: 'paid' | 'free', google: boolean): Block[] {
  const typed = (field: 'price in' | 'price out' | 'a day' | 'resets', known: number | string | null | undefined): string =>
    u.text[field] ?? (known === undefined || known === null ? '' : String(known));
  const bad = (field: FieldName): { bad?: string } => (u.bad[field] === undefined ? {} : { bad: u.bad[field] });
  const body: Block[] = [
    seg(
      'mark',
      name,
      [
        ['paid', t('add.paid'), { do: 'mark', mark: 'paid' }],
        ['free', t('add.free'), { do: 'mark', mark: 'free' }],
      ],
      mark,
    ),
  ];
  if (mark === 'free') {
    const ph = t('add.dontKnow');
    body.push(
      block(
        group(
          field('a day', t('add.perDay'), typed('a day', edited?.replies_a_day), { ph, ...bad('a day') }),
          field('resets', t('add.resets'), typed('resets', edited?.resets?.at), { ph, ...bad('resets') }),
        ),
      ),
    );
    if (google) body.push(says(t('add.billing')));
    return body;
  }
  const priceIn = typed('price in', edited?.usd_per_million_in);
  const priceOut = typed('price out', edited?.usd_per_million_out);
  body.push(
    block(
      group(
        field('price in', t('add.in'), priceIn, bad('price in')),
        field('price out', t('add.out'), priceOut, bad('price out')),
      ),
    ),
  );
  const numIn = Number(priceIn.trim());
  const numOut = Number(priceOut.trim());
  if (priceIn.trim() !== '' && priceOut.trim() !== '' && Number.isFinite(numIn) && Number.isFinite(numOut) && numIn > 0 && numOut > 0) {
    const usd = (1300 * numIn + 1000 * numOut) / 1_000_000;
    body.push(says(t('add.rupees', { cost: exact(usd * s.knowledge.settings.inr_per_usd) })));
  }
  return body;
}

function levelBlocks(levels: readonly Level[], level: Level): Block[] {
  return [
    section(t('add.level')),
    seg(
      'level',
      t('add.level'),
      levels.map((lv): [Level, string, { do: 'form level'; level: Level }] => [
        lv,
        levelName(lv),
        { do: 'form level', level: lv },
      ]),
      level,
    ),
  ];
}

/** The one test question: its button, the waiting, and what came of it. save: what can be done once it has answered */
function askedBlocks(s: AppState, u: UiState, service: string, address: string | null, level: Level, save: Button): Block[] {
  const asked = u.add?.asked ?? null;
  const ask = choices(btn(t('add.test'), { do: 'test question' }));
  if (asked === null) return [ask];
  if ('since' in asked) {
    return [block(says(t('add.testing', { n: seconds(Math.max(0, u.now - asked.since)) }), { status: true }))];
  }
  if ('ms' in asked) {
    return [block(plainNotice(t('add.works', { s: seconds(asked.ms), cost: exact(asked.inr) }))), choices(save)];
  }
  const why = addErrorNotice(s, asked, service, address, level);
  return why === null ? [ask] : [why, ask];
}

export function addModelView(s: AppState, u: UiState, edit: string | null): PageView {
  const headText = t('add.title');
  const edited = edit === null ? undefined : findActive(s, edit);
  const own = s.services.filter((one) => one.address !== null);
  const service = u.add?.service ?? edited?.service ?? 'openrouter';
  const mark: 'paid' | 'free' = u.add?.mark ?? edited?.mark ?? 'paid';
  const levels: readonly Level[] = u.add?.levels ?? edited?.levels ?? DEFAULT_LEVELS;
  const level: Level = u.add?.level ?? edited?.thinking ?? 'high';
  const bad = (name: FieldName): { bad?: string } => (u.bad[name] === undefined ? {} : { bad: u.bad[name] });

  const body: Block[] = [
    group(
      ...AI_KEYS.map((key) =>
        pick('service', SERVICES[key], undefined, { do: 'service of model', service: key }, key === service),
      ),
      ...own.map((one) =>
        pick('service', one.title, one.address ?? undefined, { do: 'service of model', service: one.code }, one.code === service),
      ),
    ),
    group(
      field('model id', t('add.id'), u.text['model id'] ?? edited?.model ?? '', { ph: t('add.idHelp'), ...bad('model id') }),
      field('model name', t('add.name'), u.text['model name'] ?? edited?.name ?? '', bad('model name')),
    ),
  ];
  if (service === 'openrouter') body.push(pair(act(t('add.search'), { do: 'look up' })));
  const address = own.find((one) => one.code === service)?.address ?? null;
  body.push(
    ...costBlocks(s, u, edited, headText, mark, address === null),
    ...levelBlocks(levels, level),
    ...askedBlocks(s, u, service, address, level, btn(t('add.save'), { do: 'save model' })),
  );

  return {
    is: 'page',
    id: 'add',
    key: `add ${headText}`,
    tab: 'settings',
    top: topBack(headText),
    body,
  };
}

/** A service that works like OpenAI: a new one, or one that is there. edit: its code */
export function serviceView(s: AppState, u: UiState, edit: string | undefined): PageView {
  const edited = s.services.find((one) => one.code === edit);
  const headText = edited?.title ?? t('models.service');
  const models = edited === undefined ? [] : activeModels(s).filter((model) => model.service === edited.code);
  const bad = (name: FieldName): { bad?: string } => (u.bad[name] === undefined ? {} : { bad: u.bad[name] });
  const typed = u.text['service address'] ?? edited?.address ?? '';
  const read = readAddress(typed);
  const address = 'address' in read ? read.address : null;
  const saved = edited?.key === 'ok';
  const moved = saved && address !== edited.address;
  const level = u.add?.level ?? models[0]?.thinking ?? 'high';

  const body: Block[] = [];
  if (edited?.key === 'unreadable') body.push(notice(t('notice.keys')));
  body.push(
    group(
      field('service name', t('add.serviceName'), u.text['service name'] ?? edited?.title ?? '', bad('service name')),
      field('service address', t('add.serviceAddress'), typed, { ph: t('add.serviceAddressHelp'), ...bad('service address') }),
      field('service key', t('add.serviceKey'), u.text['service key'] ?? '', {
        type: 'password',
        ph: t(saved && !moved ? 'add.serviceKeySaved' : 'connect.paste'),
        ...bad('service key'),
      }),
      models.length > 0
        ? null
        : field('model id', t('add.id'), u.text['model id'] ?? '', { ph: t('add.idHelp'), ...bad('model id') }),
    ),
    says(t(moved ? 'add.keyAgain' : 'add.serviceWhy')),
  );
  if (models.length === 0) {
    body.push(
      // The switch stands below a sentence here, and needs the room of a block to it
      ...costBlocks(s, u, undefined, headText, u.add?.mark ?? 'paid', false).map((one, i) => (i === 0 ? block(one) : one)),
      ...levelBlocks(u.add?.levels ?? OWN_LEVELS, level),
    );
  }
  body.push(...askedBlocks(s, u, '', address ?? typed, level, btn(t(edited === undefined ? 'add.serviceSave' : 'add.serviceChange'), { do: 'save service' })));

  if (edited === undefined) {
    body.push(
      section(t('add.services')),
      group(
        ...s.services.map((one) =>
          row(
            one.title,
            one.address === null ? t('add.notSetUp') : { lines: [one.address, t(one.key === 'ok' ? 'add.keyHere' : 'add.keyMissing')] },
            { go: { do: 'go', to: { page: 'service', edit: one.code } } },
          ),
        ),
        ...AI_KEYS.map((key) => value(SERVICES[key], t('add.builtIn'))),
      ),
    );
  } else {
    if (models.length > 0) {
      body.push(
        section(t('settings.models')),
        group(...models.map((model) => row(model.name, model.model, { go: { do: 'go', to: { page: 'model', name: model.name } } }))),
      );
    }
    body.push(block(group(row(t('add.serviceRemove'), t('add.serviceRemoveWhy'), { go: { do: 'remove service', code: edited.code }, chev: false }))));
  }

  return {
    is: 'page',
    id: 'service',
    key: `service ${edited?.code ?? ''}`,
    tab: 'settings',
    top: topBack(headText),
    body,
  };
}

export function connectionView(s: AppState, u: UiState): PageView {
  const headText = t('connect.title');
  const body: Block[] = [];
  const { problem, unsent, oldest, last } = s.sync;

  if (problem !== null && problem !== 'OFFLINE') {
    if (TOKEN_PROBLEMS.has(problem)) {
      body.push(notice(errorText(problem), act(t('notice.tokenDo'), { do: 'replace key', key: 'github' })));
    } else {
      body.push(notice(errorText(problem)));
    }
  } else if (oldest !== null && daysBetween(oldest, s.today) >= 2) {
    body.push(notice(t('notice.unsent', { day: dayName(oldest, s.today) })));
  }

  const lessonRows: (Row | null)[] = [];
  if (unsent > 0) {
    lessonRows.push(
      row(waitingText(unsent), t('connect.waitingWhy'), { end: act(t('do.tryNow'), { do: 'sync' }) }),
    );
  } else if (s.connected) {
    let when: string | undefined;
    if (last !== null) {
      const todayLocal = stampFrom(u.now, u.offset).slice(0, 10);
      const lastDay = stampFrom(last, u.offset).slice(0, 10);
      when =
        lastDay === todayLocal
          ? t('connect.lastSent', { time: clockTime(last, u.offset) })
          : t('more.lastSent', { when: dayAndTime(last, u.now, u.offset) });
    }
    lessonRows.push(row(t('connect.allSent'), when));
  }
  lessonRows.push(
    value(t('connect.left'), s.left_out.length === 0 ? t('connect.leftNone') : String(s.left_out.length)),
  );
  if (u.laptop && u.keeps_storage !== null) {
    lessonRows.push(row(t(u.keeps_storage ? 'connect.storage' : 'connect.storageNo'), undefined, { kind: 'plain' }));
  }

  body.push(section(t('connect.sync')), group(...lessonRows));

  if (s.left_out.length > 0) {
    const fileRows = s.left_out.slice(0, MAX_LEFT_OUT).map((item) => {
      const base = item.path.split('/').at(-1) ?? item.path;
      const reason =
        item.problem === 'FILE_NEWER'
          ? t('connect.newer')
          : item.problem === 'FILE_FUTURE'
            ? t('connect.future', { date: date(item.detail.slice(0, 10), s.today) })
            : t('connect.unreadable');
      return row(base, reason);
    });
    body.push(section(t('connect.left')), group(...fileRows), says(t('connect.kept')));
  }

  const keyRows: (Row | null)[] = [];
  const presentAiKeys = AI_KEYS.filter((key) => s.keys[key].state !== 'none');
  if (presentAiKeys.length === 0) {
    keyRows.push({
      is: 'key',
      a: t('connect.ai'),
      act: act(t('connect.paste'), { do: 'replace key', key: 'ai' }),
    });
  } else {
    for (const key of presentAiKeys) {
      const info = s.keys[key];
      const under = t(info.state === 'ok' ? 'connect.saved' : 'notice.keys');
      keyRows.push({
        is: 'key',
        a: `${t('connect.ai')}, ${SERVICES[key]}`,
        b: under,
        act: act(t('connect.replace'), { do: 'replace key', key: 'ai' }),
      });
    }
  }

  for (const one of s.services) {
    if (one.address === null) continue;
    keyRows.push({
      is: 'key',
      a: `${t('connect.ai')}, ${one.title}`,
      b: one.key === 'ok' ? t('connect.saved') : one.key === 'unreadable' ? t('notice.keys') : one.address,
      act: act(t(one.key === 'none' ? 'connect.paste' : 'connect.replace'), keyAct(s, one.code)),
    });
  }

  const gh = s.keys.github;
  if (gh.state === 'none') {
    keyRows.push({
      is: 'key',
      a: t('connect.github'),
      act: act(t('connect.paste'), { do: 'replace key', key: 'github' }),
    });
  } else {
    keyRows.push({
      is: 'key',
      a: t('connect.github'),
      b: t(gh.state === 'ok' ? 'connect.saved' : 'notice.keys'),
      act: act(t('connect.replace'), { do: 'replace key', key: 'github' }),
    });
  }

  if (s.token.until !== null) {
    keyRows.push(value(t('connect.until'), tokenDay(s.token.until, s.today)));
  }

  body.push(section(t('connect.keys')), group(...keyRows));

  return {
    is: 'page',
    id: 'connection',
    key: `connection ${headText}`,
    tab: 'settings',
    top: topBack(headText),
    body,
  };
}

/** The form for one key, or for both at the first set-up */
export function keysView(s: AppState, u: UiState, only?: 'ai' | 'github'): PageView {
  const headText = t(only === undefined ? 'connect.title' : only === 'ai' ? 'connect.ai' : 'connect.github');
  const withAi = only !== 'github';
  const withToken = only !== 'ai';
  const unreadable = (withAi && AI_KEYS.some((key) => s.keys[key].state === 'unreadable')) || (withToken && s.keys.github.state === 'unreadable');
  const until = u.text['token until'] ?? '';
  const body: Block[] = [];

  if (unreadable) {
    body.push(notice(t('notice.keys')));
  }

  const ai = field('ai key', t('connect.ai'), u.text['ai key'] ?? '', {
    type: 'password',
    ph: t('connect.paste'),
    ...(u.bad['ai key'] === undefined ? {} : { bad: u.bad['ai key'] }),
  });
  const token = [
    field('github token', t('connect.github'), u.text['github token'] ?? '', {
      type: 'password',
      ph: t('connect.paste'),
      ...(u.bad['github token'] === undefined ? {} : { bad: u.bad['github token'] }),
    }),
    field('token until', t('connect.until'), until, {
      type: 'date',
      ...(u.bad['token until'] === undefined ? {} : { bad: u.bad['token until'] }),
    }),
  ];
  body.push(group(withAi ? ai : null, withToken ? token : null));

  if (withToken && isDay(until)) {
    body.push(says(t('connect.untilSays', { date: date(until, s.today) })));
  }

  // An AI key is only put away on this device. Nobody is asked about it, so there is nothing to wait for
  if (u.checking && withToken) {
    body.push(says(t('connect.checking'), { status: true }));
  } else {
    body.push(choices(btn(t(withToken ? 'connect.save' : 'connect.saveKey'), { do: 'save keys' })));
  }

  return {
    is: 'page',
    id: 'keys',
    key: `keys ${headText}`,
    tab: 'settings',
    top: topBack(headText),
    body,
  };
}

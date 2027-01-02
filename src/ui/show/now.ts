import type { AppState } from '../../app/app.ts';
import { daysBetween, momentOf } from '../../core/time.ts';
import { act, bones, btn, choices, empty, notice, plainNotice, topOpen } from '../blocks.ts';
import type { Act, Foot, Notice, NowView, PageView } from '../blocks.ts';
import { date, dayName, onDay, rough, whenBefore } from '../format.ts';
import type { UiState } from '../state.ts';
import { t } from '../t.ts';
import { firstQuestion, lastAnswer, marksOfTopic } from './words.ts';

const HOUR_MS = 3_600_000;
const UNSENT_DAYS = 2;

/** The money of the month is used, and no free model is left that could answer */
function moneyUsed(s: AppState): boolean {
  if (s.money.state !== 'reached') return false;
  return !s.knowledge.settings.models.some((model) => {
    const now = s.models[model.name];
    return model.removed !== true && model.mark === 'free' && now?.key === 'ok' && now.pause === null;
  });
}

function correctionNotice(s: AppState, u: UiState): Notice | null {
  const open = s.corrections.filter((one) => !one.put_off);
  const [first] = open;
  if (first === undefined) return null;
  const newest = open.reduce((best, next) => (momentOf(next.found_at) > momentOf(best.found_at) ? next : best), first);
  const when = whenBefore(momentOf(newest.found_at), u.now, u.offset);
  if (open.length > 1) {
    return notice(t('notice.corrections', { n: open.length, when }), act(t('notice.seeThem'), { do: 'go', to: { page: 'fixes' } }));
  }
  const { lesson, n, kind } = first;
  return notice(t('notice.correction', { when }), act(t('notice.seeIt'), { do: 'go', to: { page: 'fix', lesson, n, kind } }));
}

/** The only notice on Now: the first that applies */
export function nowNotice(s: AppState, u: UiState): Notice | null {
  const replaceToken = act(t('notice.tokenDo'), { do: 'replace key', key: 'github' });
  const tryNow = act(t('do.tryNow'), { do: 'sync' });
  if (Object.values(s.keys).some((key) => key.state === 'unreadable')) {
    return notice(t('notice.keys'), act(t('notice.keysDo'), { do: 'go', to: { page: 'keys' } }));
  }
  if (s.sync.problem === 'TOKEN_REFUSED' || s.sync.problem === 'TOKEN_READ_ONLY') {
    const n = s.sync.unsent;
    const words = n === 0 ? t('one.refusedNone') : n === 1 ? t('one.refused') : t('notice.refused', { n });
    return notice(words, replaceToken);
  }
  if (s.left_out.some((file) => file.problem === 'FILE_NEWER')) return notice(t('notice.newer'));
  const correction = correctionNotice(s, u);
  if (correction !== null) return correction;
  if (moneyUsed(s)) return notice(t('lesson.limit', { sum: rough(s.money.limit_inr) }));
  const { oldest } = s.sync;
  if (s.connected && oldest !== null && daysBetween(oldest, s.today) >= UNSENT_DAYS) {
    return notice(t('notice.unsent', { day: dayName(oldest, s.today) }), tryNow);
  }
  if (s.loading !== null && !s.loading.first && s.loading.missing > 0) {
    const n = s.loading.missing;
    return notice(n === 1 ? t('one.notLoaded') : t('notice.notLoaded', { n }), tryNow);
  }
  if (s.token.soon && s.token.until !== null) {
    return notice(t('notice.token', { date: date(s.token.until, s.today) }), replaceToken);
  }
  if (s.money.state !== 'fine' && s.settings['told_80'] !== s.today.slice(0, 7)) {
    const words = t('notice.eighty', { used: rough(s.money.spent_inr), limit: rough(s.money.limit_inr) });
    return notice(words, act(t('notice.eightyDo'), { do: 'go', to: { page: 'models' } }));
  }
  if (!u.online) return notice(t('notice.offline'));
  const noAiKey = [s.keys.openrouter.state, s.keys.google.state, s.keys.meta.state, ...s.services.map((one) => one.key)].every((key) => key === 'none');
  if (!s.connected && noAiKey) {
    return plainNotice(t('notice.connect'), act(t('notice.connectDo'), { do: 'go', to: { page: 'keys' } }));
  }
  return null;
}

/** "Yesterday you wrote …", or null when the last thing there was no answer */
function wrote(s: AppState, id: string): string | null {
  const last = lastAnswer(s, id);
  if (last === null) return null;
  const when = onDay(last.day, s.today);
  return t('now.wrote', { when: when.charAt(0).toUpperCase() + when.slice(1), text: last.said });
}

function titleOf(s: AppState, id: string): string {
  return s.knowledge.list.topics[id]?.title ?? id;
}

export function nowView(s: AppState, u: UiState): NowView | PageView {
  const menu: Act = { do: 'menu' };
  const page = { is: 'page', id: 'now', key: 'now', tab: 'now' } as const;
  const top = topOpen('', null, menu);
  if (s.loading?.first === true || !s.ready) {
    return { ...page, top, body: [empty(t('now.loading'), t('now.loadingWhy')), bones(3)], still: true };
  }
  const tapped = s.suggestions.find((one) => one.topic === u.first);
  const [lead, ...rest] = tapped === undefined ? s.suggestions : [tapped, ...s.suggestions.filter((one) => one !== tapped)];
  if (lead === undefined) {
    const add = btn(t('do.add'), { do: 'go', to: { page: 'topics', list: 'mine' } });
    const nothing = s.knowledge.list.order.length === 0 ? empty(t('now.empty'), t('now.emptyWhy'), add) : empty(t('now.noOthers'), undefined, add);
    const above = nowNotice(s, u);
    return { ...page, top, body: [...(above === null ? [] : [above]), nothing], foot: { is: 'box', key: 'ask', field: 'answer', value: '', place: t('ask.box') } };
  }

  const id = lead.topic;
  const kept = s.kept !== null && s.kept.topic === id && u.now - s.kept.last_at <= HOUR_MS ? s.kept : null;
  const question = kept === null ? firstQuestion(s, id) : kept.question;
  const beforeFirst = s.knowledge.known.list === null && s.knowledge.last_lesson === null;
  const why = lead.kind === 'carry on' ? wrote(s, id) : beforeFirst ? t('now.starter') : lead.line;
  const used = moneyUsed(s);
  const practise = act(t('now.practise'), { do: 'go', to: { page: 'practise', topic: null } });
  const open = s.knowledge.states[id]?.in_the_middle === true;
  const box: Foot =
    question === ''
      ? choices(btn(t(open ? 'topic.carryOn' : 'topic.start'), { do: 'open lesson', topic: id, how: 'lesson' }))
      : {
          is: 'box',
          key: `now ${id}`,
          field: 'answer',
          value: u.text.answer ?? kept?.typed ?? '',
          place: t('now.answer'),
          ...(used || !u.online ? { left: practise } : {}),
          ...(used ? { right: btn(t('lesson.otherApp'), { do: 'other app', topic: id }) } : {}),
        };
  const above = nowNotice(s, u);

  return {
    is: 'now',
    id: 'now',
    key: 'now',
    name: titleOf(s, id),
    parts: marksOfTopic(s, id),
    ...(question === '' ? {} : { question }),
    ...(why === null ? {} : { why }),
    ...(above === null ? {} : { notice: above }),
    quick: s.quick_check.length >= 3,
    others:
      s.shown_all || rest.length === 0
        ? null
        : rest.map((one) => ({ topic: one.topic, name: titleOf(s, one.topic), why: one.line ?? wrote(s, one.topic) ?? t('topic.stateOpen') })),
    box,
    menu,
  };
}

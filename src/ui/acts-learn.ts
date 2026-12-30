import { chatBack, chatOut, judgeCard, readPaste, savePaste } from '../app/practice.ts';
import type { Card, Pasted } from '../app/practice.ts';
import { freshCode } from '../app/saving.ts';
import type { Correction } from '../core/answers.ts';
import { toAppError } from '../core/errors.ts';
import { baseCode } from '../core/ids.ts';
import { presentName } from '../core/list.ts';
import { cleanText, MAX_BLOCK } from '../core/text.ts';
import { addDays } from '../core/time.ts';
import type { TopicWords } from '../core/types.ts';
import { date } from './format.ts';
import type { Actions, Inner } from './inner.ts';
import { backOn, shareName } from './show/learn.ts';
import { monthsHere } from './show/notebook.ts';
import type { UiState } from './state.ts';
import { t } from './t.ts';

const MAX_TOPIC_TITLE = 120;
const MAX_TOPIC_NOTE = 1000;
const LATER_DAYS = 30;

const cardKey = (card: Card): string => `${card.topic}:${card.key_id}`;

/** Corrections, practice from memory, another chat app, sharing, topics, the notebook */
export function learnActs({ app, out, state, ui, here, set, say, show, replace, back, home, run }: Inner): Actions {
  let hinted: { cards: Card[]; key: string } | null = null;

  function currentCorrection(): Correction | undefined {
    const at = here();
    if (at.page !== 'fix') return undefined;
    return state().corrections.find(
      (one) => one.lesson === at.lesson && one.n === at.n && one.kind === at.kind,
    );
  }

  function topicTitle(id: string): string {
    const s = state();
    const { topics } = s.knowledge.list;
    if (Object.hasOwn(topics, id)) {
      const listed = topics[id];
      if (listed !== undefined) return listed.title;
    }
    const row = s.knowledge.known.syllabus?.topics.find(([rowId]) => rowId === id);
    return row !== undefined ? row[1] : id;
  }

  async function readPasted(raw: string): Promise<NonNullable<UiState['paste']>> {
    const text = cleanText(raw);
    if (text.trim() === '') return { is: 'empty' };
    try {
      const items = await readPaste(app, text);
      return { is: 'read', items, chosen: {} };
    } catch (error) {
      if (toAppError(error).code === 'NOTES_NONE') return { is: 'nothing', text };
      throw error;
    }
  }

  async function addOwnTopic(rawTitle: string, rawNote: string, beforeShow?: () => void): Promise<void> {
    const title = cleanText(rawTitle).trim().slice(0, MAX_TOPIC_TITLE).toWellFormed();
    const note = cleanText(rawNote).slice(0, MAX_TOPIC_NOTE).toWellFormed();
    const topic = `new-${await freshCode(app.deps)}`;
    const code = await app.change({ do: 'add', topic, now: { title, note, before: null } });
    beforeShow?.();
    show({ page: 'topics', list: 'mine' });
    say(t('share.added'), () => app.undo(code));
  }

  async function moveTopic(topic: string, rawTo: number): Promise<void> {
    const { order } = state().knowledge.list;
    const from = order.indexOf(topic);
    if (from === -1) return;
    const to = Math.max(0, Math.min(order.length - 1, rawTo));
    if (to === from) return;
    const rest = order.filter((id) => id !== topic);
    const wasBefore = order[from + 1] ?? null;
    const nowBefore = rest[to] ?? null;
    await app.change({ do: 'move', topic, was: { before: wasBefore }, now: { before: nowBefore } });
  }

  async function loadOlderMonth(month: string): Promise<void> {
    set({ older: { ...ui().older, wanted: month, failed: false } });
    try {
      const loaded = await app.month(month);
      const current = ui().older;
      if (loaded.missing > 0) {
        set({ older: { ...current, wanted: month, failed: true } });
        return;
      }
      set({
        older: {
          entries: [...current.entries, ...loaded.entries],
          months: current.months.includes(month) ? current.months : [...current.months, month],
          wanted: null,
          failed: false,
        },
      });
    } catch {
      set({ older: { ...ui().older, wanted: month, failed: true } });
    }
  }

  return async (what) => {
    switch (what.do) {
      case 'work it out': {
        const correction = currentCorrection();
        if (correction !== undefined) {
          await run({ do: 'open lesson', topic: correction.topic, how: 'lesson' });
        }
        return true;
      }
      case 'was right': {
        const correction = currentCorrection();
        if (correction !== undefined) {
          await app.settle(correction, 'right');
        }
        return true;
      }
      case 'keep for later': {
        const correction = currentCorrection();
        if (correction !== undefined) {
          await app.settle(correction, 'later');
          back();
        }
        return true;
      }

      case 'show points': {
        const { practise } = ui();
        if (practise !== null) {
          set({ practise: { ...practise, shown: 'points' } });
        }
        return true;
      }
      case 'card hint': {
        const { practise } = ui();
        const card = practise?.cards[practise.at];
        if (practise !== null && card !== undefined) {
          hinted = { cards: practise.cards, key: cardKey(card) };
          set({ practise: { ...practise, shown: 'hint' } });
        }
        return true;
      }
      case 'judge': {
        const { practise } = ui();
        if (practise === null) return true;
        const { cards, at } = practise;
        const card = cards[at];
        if (card === undefined) return true;
        const withHint = hinted !== null && hinted.cards === cards && hinted.key === cardKey(card);
        hinted = null;
        const code = await judgeCard(app, card, what.verdict, withHint);
        const after = ui().practise;
        if (after !== null) {
          set({ practise: { ...after, at: at + 1, shown: 'question' } });
        }
        say(t('practise.saved', { date: backOn(state(), what.verdict) }), async () => {
          await app.forget(baseCode(code), 1);
          const current = ui().practise;
          if (current !== null) {
            if (withHint) hinted = { cards, key: cardKey(card) };
            set({ practise: { ...current, cards, at, shown: 'points' } });
          }
        });
        return true;
      }

      case 'other app': {
        const topic = what.topic ?? state().suggestions[0]?.topic ?? null;
        if (topic === null) return true;
        const sent = await chatOut(app, topic);
        await out.copy(sent.prompt);
        const opened = sent.link !== null && out.open(sent.link);
        set({ chat: { topic, opened, code: sent.code, prompt: sent.prompt }, paste: null });
        show({ page: 'chat', topic });
        return true;
      }
      case 'copy prompt': {
        const { chat } = ui();
        if (chat === null) return true;
        await out.copy(chat.prompt);
        const current = ui().chat;
        if (current !== null) {
          set({ chat: { ...current, opened: false } });
        }
        return true;
      }
      case 'paste notes': {
        const paste = await readPasted(await out.paste());
        set({ paste });
        if (paste.is !== 'empty' && here().page !== 'paste') {
          show({ page: 'paste' });
        }
        return true;
      }
      case 'notes topic': {
        const { paste } = ui();
        if (paste?.is === 'read') {
          set({ paste: { ...paste, chosen: { ...paste.chosen, [what.index]: what.topic } } });
        }
        return true;
      }
      case 'save notes': {
        const { paste } = ui();
        if (paste?.is !== 'read') return true;
        const toSave: Pasted[] = paste.items
          .map((item, index) => ({
            ...item,
            topic: item.topic ?? (Object.hasOwn(paste.chosen, index) ? (paste.chosen[index] ?? null) : null),
          }))
          .filter((item) => !item.saved);
        await savePaste(app, toSave);
        app.dropShared();
        home();
        say(t('chat.saved'));
        return true;
      }
      case 'no notes': {
        const { chat } = ui();
        if (chat !== null) {
          await chatBack(app, chat.code, what.verdict);
        }
        home();
        return true;
      }
      case 'plain note': {
        const { paste } = ui();
        const raw =
          paste?.is === 'nothing'
            ? paste.text
            : paste?.is === 'read'
              ? paste.items.map((item) => item.block.text).join('\n\n')
              : null;
        if (raw === null) return true;
        const text = raw.slice(0, MAX_BLOCK).toWellFormed();
        const plain: Pasted = {
          block: {
            code: null,
            topic: null,
            whole: true,
            answers: [],
            stopped: null,
            shaky: null,
            text,
          },
          topic: null,
          saved: false,
        };
        await savePaste(app, [plain]);
        app.dropShared();
        home();
        say(t('chat.saved'));
        return true;
      }

      case 'share add': {
        const s = state();
        const u = ui();
        const name = u.text['share name'] ?? shareName(s.shared);
        const note = u.text['share text'] ?? s.shared?.text ?? '';
        if (cleanText(name).trim() === '') return true;
        await addOwnTopic(name, note, () => {
          app.dropShared();
        });
        return true;
      }
      case 'share notes': {
        const s = state();
        const u = ui();
        const text = u.text['share text'] ?? s.shared?.text ?? '';
        const paste = await readPasted(text);
        app.dropShared();
        set({ paste });
        replace({ page: 'paste' });
        return true;
      }
      case 'discard': {
        app.dropShared();
        home();
        return true;
      }

      case 'add topic': {
        if (cleanText(what.title).trim() === '') return true;
        await addOwnTopic(what.title, '');
        return true;
      }
      case 'put on list': {
        const topic = presentName(what.topic, state().knowledge.source.renamed);
        const title = topicTitle(topic);
        if (!state().knowledge.list.order.includes(topic)) {
          await app.change({ do: 'add', topic, now: { title, note: '', before: null } });
        }
        await run({ do: 'open lesson', topic, how: 'lesson' });
        return true;
      }
      case 'move': {
        const topic = presentName(what.topic, state().knowledge.source.renamed);
        const from = state().knowledge.list.order.indexOf(topic);
        if (from !== -1) {
          await moveTopic(topic, from + what.by);
        }
        return true;
      }
      case 'drag': {
        const topic = presentName(what.topic, state().knowledge.source.renamed);
        await moveTopic(topic, what.to);
        return true;
      }
      case 'learn next': {
        const { list, source } = state().knowledge;
        const topic = presentName(what.topic, source.renamed);
        const { order } = list;
        const first = order[0] ?? null;
        const index = order.indexOf(topic);
        if (index === -1) {
          await app.change({ do: 'add', topic, now: { title: topicTitle(topic), note: '', before: first } });
        } else if (index > 0) {
          await app.change({
            do: 'move',
            topic,
            was: { before: order[index + 1] ?? null },
            now: { before: first },
          });
        }
        show({ page: 'topics', list: 'mine' });
        return true;
      }
      case 'later': {
        const { knowledge, today } = state();
        const topic = presentName(what.topic, knowledge.source.renamed);
        const until = addDays(today, LATER_DAYS);
        const code = await app.change({ do: 'later', topic, until });
        show({ page: 'topics', list: 'mine' });
        say(t('topics.hidden', { date: date(until, state().today) }), () => app.undo(code));
        return true;
      }
      case 'drop': {
        const topic = presentName(what.topic, state().knowledge.source.renamed);
        const title = topicTitle(topic);
        const code = await app.change({ do: 'drop', topic });
        show({ page: 'topics', list: 'mine' });
        say(t('topics.dropped', { topic: title }), () => app.undo(code));
        return true;
      }
      case 'save topic': {
        const s = state();
        const u = ui();
        const topic = presentName(what.topic, s.knowledge.source.renamed);
        const listed = Object.hasOwn(s.knowledge.list.topics, topic) ? s.knowledge.list.topics[topic] : undefined;
        if (listed === undefined) {
          back();
          return true;
        }
        const was: TopicWords = {};
        const now: TopicWords = {};
        if (u.text['topic name'] !== undefined) {
          const title = cleanText(u.text['topic name']).trim().slice(0, MAX_TOPIC_TITLE).toWellFormed();
          if (title !== '' && title !== listed.title) {
            was.title = listed.title;
            now.title = title;
          }
        }
        if (u.text['topic note'] !== undefined) {
          const note = cleanText(u.text['topic note']).slice(0, MAX_TOPIC_NOTE).toWellFormed();
          if (note !== listed.note) {
            was.note = listed.note;
            now.note = note;
          }
        }
        if (now.title !== undefined || now.note !== undefined) {
          await app.change({ do: 'edit', topic, was, now });
        }
        back();
        return true;
      }
      case 'choose version': {
        set({ version: what.code === 'other' ? 'other' : 'newest' });
        return true;
      }
      case 'use version': {
        const at = here();
        if (at.page !== 'compare') {
          back();
          return true;
        }
        const s = state();
        const topic = presentName(at.topic, s.knowledge.source.renamed);
        const conflict = s.knowledge.list.conflicts.find(
          (one) => presentName(one.topic, s.knowledge.source.renamed) === topic,
        );
        if (conflict !== undefined) {
          const chosen = ui().version === 'other' ? conflict.other : conflict.newest;
          const was: TopicWords = conflict.field === 'title' ? { title: conflict.newest } : { note: conflict.newest };
          const now: TopicWords = conflict.field === 'title' ? { title: chosen } : { note: chosen };
          await app.change({ do: 'edit', topic, was, now });
        }
        back();
        return true;
      }

      case 'load month': {
        await loadOlderMonth(what.month);
        return true;
      }
      case 'search older': {
        const { missing } = monthsHere(state(), ui());
        if (missing !== null) {
          await loadOlderMonth(missing);
        }
        return true;
      }

      default:
        return false;
    }
  };
}

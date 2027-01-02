import type { AiKey, AppState } from '../app/app.ts';
import { lookUp, runTrial, testQuestion } from '../app/trying.ts';
import { toAppError } from '../core/errors.ts';
import { cleanText } from '../core/text.ts';
import { readAddress } from '../core/services.ts';
import { isDay } from '../core/time.ts';
import type { Level, Model } from '../core/types.ts';
import { stampNow } from '../io/clock.ts';
import { tidyKey } from '../io/keys.ts';
import type { FieldName, Light } from './blocks.ts';
import { errorText } from './errors.ts';
import type { Actions, Inner } from './inner.ts';
import type { UiState } from './state.ts';
import { t } from './t.ts';

const MAX_MODEL_NAME = 60;
const MAX_PER_DAY = 100_000;
const MAX_LIMIT_INR = 100_000;
const MAX_SERVICE_TITLE = 120;
const LEVEL_ORDER: readonly Level[] = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
const DEFAULT_LEVELS: readonly Level[] = ['low', 'high', 'max'];
const OWN_LEVELS: readonly Level[] = ['low', 'medium', 'high'];
const PRICE_RE = /^\d+(?:\.\d{1,6})?$/;
const WHOLE_RE = /^\d+$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;

function withoutFields(
  record: Partial<Record<FieldName, string>>,
  keys: readonly FieldName[],
): Partial<Record<FieldName, string>> {
  const drop = new Set<string>(keys);
  return Object.fromEntries(Object.entries(record).filter(([key]) => !drop.has(key)));
}

function withoutRemoved(model: Model): Model {
  const next: Model = {
    name: model.name,
    at: model.at,
    service: model.service,
    model: model.model,
    mark: model.mark,
    levels: [...model.levels],
    thinking: model.thinking,
    tried: model.tried === null ? null : { ...model.tried },
    tried_check: model.tried_check.map((one) => ({ ...one })),
  };
  if (model.usd_per_million_in !== undefined) next.usd_per_million_in = model.usd_per_million_in;
  if (model.usd_per_million_out !== undefined) next.usd_per_million_out = model.usd_per_million_out;
  if (model.replies_a_day !== undefined) next.replies_a_day = model.replies_a_day;
  if (model.resets !== undefined) next.resets = { ...model.resets };
  return next;
}

function stripKeyQuotes(pasted: string): string {
  let value = pasted.trim();
  const first = value.charAt(0);
  if (value.length >= 2 && (first === '"' || first === "'" || first === '`') && value.endsWith(first)) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

/** The service a key belongs to, by how it begins. null: nobody here knows it, so it is stored nowhere and sent nowhere */
function keyService(cleaned: string): AiKey | null {
  if (cleaned.startsWith('sk-or-')) return 'openrouter';
  if (cleaned.startsWith('AQ.') || cleaned.startsWith('AIza')) return 'google';
  if (cleaned.startsWith('LLM_')) return 'meta';
  return null;
}

function parsePrice(raw: string): number | null {
  if (!PRICE_RE.test(raw)) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function isTime(raw: string): boolean {
  const match = TIME_RE.exec(raw);
  if (match === null) return false;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

function deviceZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone === '' ? 'UTC' : zone;
}

function pickLevel(levels: readonly Level[]): Level {
  if (levels.includes('high')) return 'high';
  for (let i = LEVEL_ORDER.length - 1; i >= 0; i -= 1) {
    const candidate = LEVEL_ORDER[i];
    if (candidate !== undefined && levels.includes(candidate)) return candidate;
  }
  return 'high';
}

function takenModelNames(s: AppState): Set<string> {
  const names = new Set<string>(s.knowledge.settings.models.map((one) => one.name));
  for (const entry of s.knowledge.known.entries) {
    if (entry.file.kind !== 'models') continue;
    for (const model of entry.file.models) {
      names.add(model.name);
    }
  }
  return names;
}

function uniqueModelName(base: string, taken: ReadonlySet<string>): string {
  let candidate = base;
  for (let n = 2; taken.has(candidate); n += 1) {
    const suffix = ` ${String(n)}`;
    candidate = `${base.slice(0, MAX_MODEL_NAME - suffix.length).trimEnd()}${suffix}`;
  }
  return candidate;
}

function countDistrustedParts(s: AppState, modelId: string): number {
  let count = 0;
  for (const topic of Object.values(s.knowledge.states)) {
    for (const part of topic.parts) {
      if (part.model === modelId && part.ends_as === 'distrusted') count += 1;
    }
  }
  return count;
}

/** Look, breaks, aloud, models, tests, the monthly limit, keys, sending */
export function settingsActs({ app, clock, out, state, ui, here, set, say, show, back, put }: Inner): Actions {
  let trialAbort: AbortController | null = null;
  let trialDone: Promise<void> | null = null;
  const isTrialFree = (): boolean => trialAbort === null;

  function findModel(name: string): Model | undefined {
    return state().knowledge.settings.models.find((one) => one.name === name && one.removed !== true);
  }

  function editedModel(): Model | undefined {
    const at = here();
    if (at.page !== 'add model' || at.edit === null) return undefined;
    return findModel(at.edit);
  }

  function formState(edited: Model | undefined): NonNullable<UiState['add']> {
    return {
      service: edited?.service ?? 'openrouter',
      mark: edited?.mark ?? 'paid',
      level: edited?.thinking ?? 'high',
      levels: edited !== undefined ? [...edited.levels] : here().page === 'service' ? [...OWN_LEVELS] : [...DEFAULT_LEVELS],
      asked: null,
    };
  }

  function currentAdd(edited: Model | undefined): NonNullable<UiState['add']> {
    return ui().add ?? formState(edited);
  }

  function paintLook(theme: UiState['look']['theme'], light: Light): void {
    const look = { ...ui().look, theme, light };
    out.paint(look.theme, look.light);
    set({ look });
  }

  function readModelForm(others: Partial<Record<FieldName, string>> = {}): Model | null {
    const edited = editedModel();
    const s = state();
    const u = ui();
    const add = currentAdd(edited);
    const bad: Partial<Record<FieldName, string>> = { ...others };

    const id = (u.text['model id'] ?? edited?.model ?? '').trim();
    if (id === '') bad['model id'] = t('more.id');

    let usdIn: number | undefined;
    let usdOut: number | undefined;
    let repliesADay: number | null = null;
    let resets: { at: string; zone: string } | undefined;

    if (add.mark === 'paid') {
      const rawIn = (
        u.text['price in'] ??
        (edited?.usd_per_million_in === undefined ? '' : String(edited.usd_per_million_in))
      ).trim();
      const rawOut = (
        u.text['price out'] ??
        (edited?.usd_per_million_out === undefined ? '' : String(edited.usd_per_million_out))
      ).trim();
      const parsedIn = parsePrice(rawIn);
      const parsedOut = parsePrice(rawOut);
      if (parsedIn === null) bad['price in'] = t('more.price');
      else usdIn = parsedIn;
      if (parsedOut === null) bad['price out'] = t('more.price');
      else usdOut = parsedOut;
    } else {
      const rawDay = (
        u.text['a day'] ??
        (edited?.replies_a_day === undefined || edited.replies_a_day === null ? '' : String(edited.replies_a_day))
      ).trim();
      if (rawDay === '') {
        repliesADay = null;
      } else if (!WHOLE_RE.test(rawDay)) {
        bad['a day'] = t('more.perDay');
      } else {
        const count = Number(rawDay);
        if (!Number.isSafeInteger(count) || count < 1 || count > MAX_PER_DAY) {
          bad['a day'] = t('more.perDay');
        } else {
          repliesADay = count;
        }
      }

      const typedResets = u.text['resets'];
      const rawResets = (typedResets ?? edited?.resets?.at ?? '').trim();
      if (edited?.resets !== undefined && (typedResets === undefined || rawResets === edited.resets.at)) {
        resets = { ...edited.resets };
      } else if (rawResets === '') {
        resets = { at: '00:00', zone: 'UTC' };
      } else if (isTime(rawResets)) {
        resets = { at: rawResets, zone: deviceZone() };
      } else {
        bad['resets'] = t('more.resets');
      }
    }

    if (Object.keys(bad).length > 0) {
      set({ bad });
      return null;
    }

    const rawName = cleanText(u.text['model name'] ?? '').trim();
    const base = (rawName === '' ? id : rawName).slice(0, MAX_MODEL_NAME).toWellFormed();
    const name = edited !== undefined ? edited.name : uniqueModelName(base, takenModelNames(s));
    const sameId = edited !== undefined && edited.model === id;
    const baseModel: Model = {
      name,
      at: edited?.at ?? stampNow(clock),
      service: add.service,
      model: id,
      mark: add.mark,
      levels: [...add.levels],
      thinking: add.level,
      tried: sameId && edited.tried !== null ? { ...edited.tried } : null,
      tried_check: sameId ? edited.tried_check.map((one) => ({ ...one })) : [],
    };
    if (add.mark === 'paid') {
      return {
        ...baseModel,
        ...(usdIn === undefined ? {} : { usd_per_million_in: usdIn }),
        ...(usdOut === undefined ? {} : { usd_per_million_out: usdOut }),
      };
    }
    return {
      ...baseModel,
      replies_a_day: repliesADay,
      ...(resets === undefined ? {} : { resets }),
    };
  }

  const isOwn = (service: string): boolean => !['openrouter', 'google', 'meta'].includes(service);

  /** The form of a service. undefined: another page is shown. null: something is wrong, and it stands at its field */
  function readServiceForm():
    | { code: string | null; title: string; address: `https://${string}`; key: string | null; model: Model; /** The model is on the list already */ known: boolean }
    | null
    | undefined {
    const at = here();
    if (at.page !== 'service') return undefined;
    const { text } = ui();
    const edited = state().services.find((one) => one.code === at.edit);
    const bad: Partial<Record<FieldName, string>> = {};

    const title = cleanText(text['service name'] ?? edited?.title ?? '').trim().slice(0, MAX_SERVICE_TITLE).toWellFormed();
    if (title === '') bad['service name'] = t('add.badName');
    const read = readAddress(text['service address'] ?? edited?.address ?? '');
    const address = 'address' in read ? read.address : null;
    if ('bad' in read) {
      bad['service address'] = t(read.bad === 'not https' ? 'add.badHttps' : read.bad === 'with more' ? 'add.badMore' : 'add.badBuiltIn');
    }
    let key: string | null = null;
    const raw = text['service key'] ?? '';
    if (raw.trim() !== '' || edited?.key !== 'ok' || (address !== null && edited.address !== address)) {
      try {
        key = tidyKey(address ?? 'https://', raw);
      } catch {
        bad['service key'] = t('add.badKey');
      }
    }
    const held = state().knowledge.settings.models.find((one) => one.removed !== true && one.service === edited?.code);
    const model = held ?? readModelForm(bad);
    if (Object.keys(bad).length > 0) set({ bad: { ...ui().bad, ...bad } });
    if (model === null || address === null || Object.keys(bad).length > 0) return null;
    return { code: edited?.code ?? null, title, address, key, model: held ?? { ...model, service: edited?.code ?? 'new' }, known: held !== undefined };
  }

  return async (what) => {
    switch (what.do) {
      case 'theme':
        paintLook(what.theme, ui().look.light);
        return true;
      case 'light':
        paintLook(ui().look.theme, what.light);
        return true;
      case 'daylight': {
        if (what.on) {
          await app.setSetting('light_before', ui().look.light);
          paintLook(ui().look.theme, 'day');
        } else {
          const before = state().settings['light_before'];
          paintLook(ui().look.theme, before === 'auto' ? 'auto' : 'night');
        }
        return true;
      }
      case 'breaks':
        await app.setSetting('breaks', what.on);
        return true;
      case 'aloud':
        await app.setSetting('aloud', what.on);
        if (!what.on) out.speak(null);
        return true;

      case 'model level': {
        const model = findModel(what.model);
        if (model !== undefined) {
          await put({ ...withoutRemoved(model), thinking: what.level });
        }
        return true;
      }
      case 'let teach': {
        const model = findModel(what.model);
        if (model !== undefined) {
          const { teach } = state().knowledge.settings;
          await put(withoutRemoved(model), {
            teach: [model.name, ...teach.filter((name) => name !== model.name)],
          });
          show({ page: 'models' });
        }
        return true;
      }
      case 'distrust': {
        const code = await app.change({ do: 'distrust', model: what.model, role: what.role });
        if (what.role === 'teach') {
          const count = countDistrustedParts(state(), what.model);
          const words =
            count === 0
              ? t('one.backNone')
              : count === 1
                ? t('one.back')
                : t('models.distrusted', { n: count });
          say(words, () => app.undo(code));
        }
        return true;
      }
      case 'trust':
        await app.change({ do: 'trust', model: what.model, role: what.role });
        return true;
      case 'remove model': {
        const model = findModel(what.model);
        if (model === undefined) return true;
        const original = withoutRemoved(model);
        const { teach, check } = state().knowledge.settings;
        const nextTeach = teach.filter((name) => name !== model.name);
        const nextCheck = check === model.name ? null : check;
        await put({ ...original, removed: true }, { teach: nextTeach, check: nextCheck });
        show({ page: 'models' });
        const words =
          check === model.name
            ? t('models.removedChecker', { model: model.name })
            : `${model.name} removed`;
        say(words, async () => {
          await put(original, { teach, check });
        });
        return true;
      }
      case 'mark paid': {
        const model = findModel(what.model);
        if (model === undefined) return true;
        show({ page: 'add model', edit: model.name });
        set({ add: { ...formState(model), mark: 'paid', asked: null } });
        return true;
      }
      case 'save limit': {
        const raw = (ui().text.limit ?? String(state().money.limit_inr)).replace(/[₹,\s]/g, '');
        const limitInr = WHOLE_RE.test(raw) ? Number(raw) : NaN;
        if (!Number.isSafeInteger(limitInr) || limitInr > MAX_LIMIT_INR) {
          set({ bad: { ...ui().bad, limit: t('more.limit') } });
          return true;
        }
        await app.saveModels({ ...state().knowledge.settings, limit_inr: limitInr });
        back();
        return true;
      }

      case 'service of model': {
        const add = currentAdd(editedModel());
        set({ add: { ...add, service: what.service, asked: null } });
        return true;
      }
      case 'mark': {
        const add = currentAdd(editedModel());
        set({ add: { ...add, mark: what.mark, asked: null } });
        return true;
      }
      case 'form level': {
        const add = currentAdd(editedModel());
        set({ add: { ...add, level: what.level, asked: null } });
        return true;
      }
      case 'look up': {
        const edited = editedModel();
        const u = ui();
        const s = state();
        const add = currentAdd(edited);
        if (!u.online) {
          set({ add: { ...add, asked: { error: 'OFFLINE' } } });
          return true;
        }
        const id = (u.text['model id'] ?? edited?.model ?? '').trim();
        if (id === '') {
          set({ bad: { ...u.bad, 'model id': t('more.id') } });
          return true;
        }
        if (s.keys.openrouter.state !== 'ok') {
          set({ bad: { ...u.bad, 'model id': t('more.keyFirst') } });
          return true;
        }
        const found = await lookUp(app, id, out.fetcher);
        const current = ui();
        const currentAddState = currentAdd(editedModel());
        if (found === null) {
          set({ bad: { ...current.bad, 'model id': t('add.unknown') } });
          return true;
        }
        const levels = found.levels.length > 0 ? [...found.levels] : [...DEFAULT_LEVELS];
        const free = found.usd_per_million_in === 0 && found.usd_per_million_out === 0;
        set({
          text: {
            ...current.text,
            'model name': found.name,
            'price in': String(found.usd_per_million_in),
            'price out': String(found.usd_per_million_out),
          },
          bad: withoutFields(current.bad, ['model id', 'model name', 'price in', 'price out']),
          add: {
            ...currentAddState,
            mark: free ? 'free' : 'paid',
            levels,
            level: pickLevel(levels),
            asked: null,
          },
        });
        return true;
      }
      case 'test question': {
        const service = readServiceForm();
        const model = service === undefined ? readModelForm() : (service?.model ?? null);
        if (model === null) return true;
        // Nobody looks for what was tried on a page that was left
        const place = JSON.stringify(here());
        const isHere = (): boolean => JSON.stringify(here()) === place;
        const add = currentAdd(editedModel());
        const asking = { ...add, asked: { since: clock.now() } };
        set({ bad: {}, add: asking });
        const { text } = ui();
        // What is changed meanwhile wasn't tested
        const isSame = (): boolean => ui().text === text && ui().add === asking;
        const askAnew = (): void => {
          set({ add: { ...currentAdd(editedModel()), asked: null } });
        };
        try {
          const reply = await testQuestion(app, model, service == null ? undefined : { address: service.address, key: service.key });
          if (!isHere()) return true;
          if (!isSame()) {
            askAnew();
            return true;
          }
          const inr = reply.usd * state().knowledge.settings.inr_per_usd;
          const latestAdd = currentAdd(editedModel());
          set({ add: { ...latestAdd, asked: { ms: reply.ms, inr } } });
        } catch (error) {
          if (!isHere()) return true;
          if (!isSame()) {
            askAnew();
            return true;
          }
          const { code, detail } = toAppError(error);
          const latest = ui();
          const latestAdd = currentAdd(editedModel());
          set({
            add: { ...latestAdd, asked: { error: code, ...(code === 'AI_FIELD' ? { field: detail } : {}) } },
            ...(code === 'AI_NO_MODEL' ? { bad: { ...latest.bad, 'model id': t(isOwn(model.service) ? 'add.unknownOwn' : 'add.unknown') } } : {}),
          });
        }
        return true;
      }
      case 'save model': {
        const edited = editedModel();
        const model = readModelForm();
        if (model === null) return true;
        const saved = withoutRemoved(model);
        const { teach, check } = state().knowledge.settings;
        const nextTeach = teach.includes(saved.name) ? teach : [...teach, saved.name];
        await put(saved, { teach: nextTeach });
        show({ page: 'models' });
        if (edited === undefined) {
          say(t('add.saved'), async () => {
            await put({ ...saved, removed: true }, { teach, check });
          });
        }
        return true;
      }
      case 'save service': {
        const form = readServiceForm();
        if (form == null) return true;
        const { code, title, address, key, model, known } = form;
        await app.saveService({ code, title, address, key, model: known ? null : model });
        show({ page: 'models' });
        say(t('add.serviceSaved', { name: title }));
        return true;
      }
      case 'remove service': {
        const one = state().services.find((each) => each.code === what.code);
        if (one === undefined) return true;
        await app.removeService(one.code);
        show({ page: 'models' });
        say(t('add.serviceRemoved', { name: one.title }));
        return true;
      }

      case 'run test': {
        const at = here();
        if (at.page !== 'test' || trialDone !== null) return true;
        const model = findModel(at.model);
        if (model === undefined) return true;
        const { role } = at;
        const control = new AbortController();
        const isCurrent = (): boolean => trialAbort === control && !control.signal.aborted;
        trialAbort = control;
        set({ trial: { model: model.name, role, running: true, trial: null, error: null } });
        const work = (async (): Promise<void> => {
          try {
            const result = await runTrial(
              app,
              model,
              role,
              model.thinking,
              (trial) => {
                if (!isCurrent()) return;
                set({ trial: { model: model.name, role, running: true, trial, error: null } });
              },
              control.signal,
            );
            if (isCurrent()) {
              set({ trial: { model: model.name, role, running: false, trial: result, error: null } });
            }
          } catch (error) {
            if (isCurrent()) {
              const code = toAppError(error).code;
              set({
                trial: {
                  model: model.name,
                  role,
                  running: false,
                  trial: ui().trial?.trial ?? null,
                  error: code,
                },
              });
            }
          } finally {
            if (trialAbort === control) {
              trialAbort = null;
              trialDone = null;
            }
          }
        })();
        trialDone = work;
        await work;
        return true;
      }
      case 'stop test': {
        const control = trialAbort;
        const done = trialDone;
        control?.abort();
        if (done !== null) await done;
        await app.alone(() => app.deps.store.set('trial', null));
        if (isTrialFree()) {
          set({ trial: null });
        }
        return true;
      }

      case 'save keys': {
        const u = ui();
        // A second tap would save it all again and go back twice
        if (u.checking) return true;
        // A form saves only what it shows
        const place = here();
        const only = place.page === 'keys' ? place.only : undefined;
        const rawAi = only === 'github' ? '' : (u.text['ai key'] ?? '');
        const rawToken = only === 'ai' ? '' : (u.text['github token'] ?? '');
        const rawUntil = (u.text['token until'] ?? '').trim();
        const hasAi = rawAi.trim() !== '';
        const hasToken = rawToken.trim() !== '';
        if (!hasAi && !hasToken) return true;

        set({ checking: true, bad: {} });
        const bad: Partial<Record<FieldName, string>> = {};

        if (hasAi) {
          const cleaned = stripKeyQuotes(rawAi);
          const service = keyService(cleaned);
          if (service === null) {
            bad['ai key'] = t('add.wrongKey');
          } else {
            const err = await app.putKey(service, cleaned);
            if (err !== null) {
              bad['ai key'] = t('add.wrongKey');
            }
          }
        }

        if (hasToken) {
          if (rawUntil === '' || !isDay(rawUntil)) {
            bad['token until'] = t('connect.until');
          } else {
            const cleanedToken = stripKeyQuotes(rawToken);
            try {
              const repo = await out.ownRepo(cleanedToken);
              const err = await app.connect({ repo, token: cleanedToken, until: rawUntil });
              if (err !== null) {
                bad['github token'] = errorText(err);
              }
            } catch (error) {
              bad['github token'] = errorText(toAppError(error).code);
            }
          }
        }

        const aiFine = hasAi && bad['ai key'] === undefined;
        const tokenFine = hasToken && bad['github token'] === undefined && bad['token until'] === undefined;
        const allFine = Object.keys(bad).length === 0;
        const cleared: FieldName[] = [];
        if (aiFine) cleared.push('ai key');
        if (tokenFine) cleared.push('github token', 'token until');

        set({
          checking: false,
          bad,
          text: withoutFields(ui().text, cleared),
        });
        if (allFine) back();
        return true;
      }
      case 'sync':
        await app.sync();
        return true;
      case 'use here':
        out.useHere();
        return true;

      default:
        return false;
    }
  };
}

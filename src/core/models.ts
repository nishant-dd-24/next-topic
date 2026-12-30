import { momentOf } from './time.ts';
import type { Entry, Level, Model, ModelsFile, Stamp, TriedChecker, TriedTutor } from './types.ts';

const LEVEL_ORDER: readonly Level[] = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

export interface ModelSettings {
  services: ModelsFile['services'];
  models: Model[];
  teach: string[];
  check: string | null;
  limit_inr: number;
  inr_per_usd: number;
}

interface ModelVersion {
  model: Model;
  atMoment: number;
  fileIndex: number;
}

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function compareFiles(a: ModelsFile, b: ModelsFile): number {
  const byTime = momentOf(a.at) - momentOf(b.at);
  if (byTime !== 0) return byTime;
  return compareText(a.code, b.code);
}

function isNewerResult(
  on: string,
  version: ModelVersion,
  bestOn: string,
  bestVersion: ModelVersion,
): boolean {
  if (on !== bestOn) return on > bestOn;
  if (version.atMoment !== bestVersion.atMoment) return version.atMoment > bestVersion.atMoment;
  return version.fileIndex >= bestVersion.fileIndex;
}

function cloneModel(model: Model): Model {
  const copy: Model = {
    ...model,
    levels: [...model.levels],
    tried: model.tried === null ? null : { ...model.tried },
    tried_check: model.tried_check.map((item) => ({ ...item })),
  };
  if (model.resets !== undefined) {
    copy.resets = { ...model.resets };
  }
  return copy;
}

function mergeTried(versions: readonly ModelVersion[]): TriedTutor | null {
  let best: { result: TriedTutor; version: ModelVersion } | null = null;
  for (const version of versions) {
    const tried = version.model.tried;
    if (tried === null) continue;
    if (best === null || isNewerResult(tried.on, version, best.result.on, best.version)) {
      best = { result: tried, version };
    }
  }
  return best === null ? null : { ...best.result };
}

function mergeTriedCheck(versions: readonly ModelVersion[]): TriedChecker[] {
  const byLevel = new Map<Level, { result: TriedChecker; version: ModelVersion }>();
  for (const version of versions) {
    for (const check of version.model.tried_check) {
      const current = byLevel.get(check.thinking);
      if (current === undefined || isNewerResult(check.on, version, current.result.on, current.version)) {
        byLevel.set(check.thinking, { result: check, version });
      }
    }
  }
  return Array.from(byLevel.values(), (item) => ({ ...item.result }));
}

function baseModelId(id: string): string {
  const slash = id.lastIndexOf('/');
  return slash === -1 ? id : id.slice(slash + 1);
}

/** Every model by its own newest entry; order, checker and limit from the newest file. start comes with the app. */
export function currentModels(entries: readonly Entry[], start: ModelsFile): ModelSettings {
  const files: ModelsFile[] = [];
  for (const entry of entries) {
    if (entry.file.kind === 'models') {
      files.push(entry.file);
    }
  }
  files.sort(compareFiles);

  const newest = files.length > 0 ? (files[files.length - 1] ?? start) : start;
  const sources: ModelsFile[] = [start, ...files];

  const versionsByName = new Map<string, ModelVersion[]>();
  const keptByName = new Map<string, ModelVersion>();
  const seenInTeach = new Set<string>();

  for (let fileIndex = 0; fileIndex < sources.length; fileIndex++) {
    const source = sources[fileIndex];
    if (source === undefined) continue;
    for (const name of source.teach) {
      seenInTeach.add(name);
    }
    for (const model of source.models) {
      const version: ModelVersion = {
        model,
        atMoment: momentOf(model.at),
        fileIndex,
      };
      const versions = versionsByName.get(model.name);
      if (versions === undefined) {
        versionsByName.set(model.name, [version]);
      } else {
        versions.push(version);
      }
      const kept = keptByName.get(model.name);
      if (
        kept === undefined ||
        version.atMoment > kept.atMoment ||
        (version.atMoment === kept.atMoment && version.fileIndex >= kept.fileIndex)
      ) {
        keptByName.set(model.name, version);
      }
    }
  }

  const models: Model[] = [];
  const existingNames = new Set<string>();
  for (const [name, versions] of versionsByName) {
    const kept = keptByName.get(name);
    if (kept === undefined || kept.model.removed === true) continue;
    const sameId = versions.filter((v) => v.model.model === kept.model.model);
    const merged = cloneModel(kept.model);
    merged.tried = mergeTried(sameId);
    merged.tried_check = mergeTriedCheck(sameId);
    models.push(merged);
    existingNames.add(name);
  }

  const teach: string[] = [];
  const inTeach = new Set<string>();
  for (const name of newest.teach) {
    if (existingNames.has(name) && !inTeach.has(name)) {
      teach.push(name);
      inTeach.add(name);
    }
  }

  const rest: { name: string; atMoment: number }[] = [];
  for (const name of seenInTeach) {
    if (existingNames.has(name) && !inTeach.has(name)) {
      const kept = keptByName.get(name);
      if (kept !== undefined) {
        rest.push({ name, atMoment: kept.atMoment });
      }
    }
  }
  rest.sort((a, b) => (a.atMoment !== b.atMoment ? a.atMoment - b.atMoment : compareText(a.name, b.name)));
  for (const item of rest) {
    teach.push(item.name);
  }

  const services: ModelsFile['services'] = {};
  for (let i = sources.length - 1; i >= 0; i--) {
    const source = sources[i];
    if (source === undefined) continue;
    for (const [key, value] of Object.entries(source.services)) {
      if (!Object.hasOwn(services, key)) {
        services[key] = { ...value };
      }
    }
  }

  const check = newest.check !== null && existingNames.has(newest.check) ? newest.check : null;

  return {
    services,
    models,
    teach,
    check,
    limit_inr: newest.limit_inr,
    inr_per_usd: newest.inr_per_usd,
  };
}

/** Why a model can't be used at the moment. until is a moment in milliseconds, or null for "until something is changed". */
export interface Pause {
  why: 'key' | 'credit' | 'refused' | 'busy' | 'day used' | 'gone' | 'down' | 'charged';
  until: number | null;
}
export interface Choice {
  model: Model | null;
  /** The next one is paid, and the person hasn't agreed to it today */
  ask_first: Model | null;
}
export interface ChoiceInput {
  settings: ModelSettings;
  /** By name of the model */
  pauses: Readonly<Record<string, Pause>>;
  now: number;
  /** Paid models can't be used any more this month */
  limit_reached: boolean;
  /** Names of the models whose key is on this device */
  has_key: ReadonlySet<string>;
  /** The model that teaches in this lesson so far, or null at the beginning */
  teaching: string | null;
  /** Paid models the person agreed to today, by name */
  agreed: ReadonlySet<string>;
  /** Paid models the person said no to today, by name */
  declined: ReadonlySet<string>;
}

function canAnswer(model: Model, input: ChoiceInput): boolean {
  if (!input.has_key.has(model.name)) return false;
  if (model.mark === 'paid') {
    if (model.usd_per_million_in === undefined || model.usd_per_million_out === undefined) return false;
    if (input.limit_reached) return false;
  }
  const pause = Object.hasOwn(input.pauses, model.name) ? input.pauses[model.name] : undefined;
  if (pause !== undefined && (pause.until === null || pause.until > input.now)) {
    return false;
  }
  return true;
}

/** The first in the order that can teach now. */
export function nextTeacher(input: ChoiceInput): Choice {
  const byName = new Map<string, Model>();
  for (const model of input.settings.models) {
    byName.set(model.name, model);
  }

  if (input.teaching !== null) {
    const current = byName.get(input.teaching);
    if (current !== undefined && canAnswer(current, input)) {
      return { model: current, ask_first: null };
    }
  }

  let sawKeyedAbove = false;
  for (const name of input.settings.teach) {
    const model = byName.get(name);
    if (model === undefined) continue;
    const isDeclinedPaid = model.mark === 'paid' && input.declined.has(model.name);
    if (canAnswer(model, input) && !isDeclinedPaid) {
      if (model.mark === 'paid' && sawKeyedAbove && !input.agreed.has(model.name)) {
        return { model: null, ask_first: model };
      }
      return { model, ask_first: null };
    }
    if (input.has_key.has(model.name)) {
      sawKeyedAbove = true;
    }
  }

  return { model: null, ask_first: null };
}

/** Who may check a lesson of this tutor: passed the test on its level, isn't the tutor, has a key and no pause. */
export function checkerFor(tutor: string, input: ChoiceInput): { model: Model; thinking: Level } | null {
  const byName = new Map<string, Model>();
  for (const model of input.settings.models) {
    byName.set(model.name, model);
  }

  const candidates: Model[] = [];
  const seen = new Set<string>();
  if (input.settings.check !== null) {
    const preferred = byName.get(input.settings.check);
    if (preferred !== undefined) {
      candidates.push(preferred);
      seen.add(preferred.name);
    }
  }
  for (const name of input.settings.teach) {
    if (seen.has(name)) continue;
    const model = byName.get(name);
    if (model !== undefined && model.mark === 'free') {
      candidates.push(model);
      seen.add(name);
    }
  }

  const tutorBase = baseModelId(tutor);
  for (const model of candidates) {
    if (baseModelId(model.model) === tutorBase) continue;
    if (!canAnswer(model, input)) continue;
    const passing = model.tried_check.filter((item) => item.passed);
    if (passing.length === 0) continue;

    let chosen: Level | null = null;
    if (passing.some((item) => item.thinking === model.thinking)) {
      chosen = model.thinking;
    } else {
      let lowestIndex = LEVEL_ORDER.length;
      for (const item of passing) {
        const index = LEVEL_ORDER.indexOf(item.thinking);
        if (index !== -1 && index < lowestIndex) {
          lowestIndex = index;
          chosen = item.thinking;
        }
      }
    }
    if (chosen !== null) {
      return { model, thinking: chosen };
    }
  }

  return null;
}

/** The next lower level this model has, or null. */
export function lowerLevel(model: Model, level: Level): Level | null {
  const index = LEVEL_ORDER.indexOf(level);
  for (let i = index - 1; i >= 0; i--) {
    const candidate = LEVEL_ORDER[i];
    if (candidate !== undefined && model.levels.includes(candidate)) {
      return candidate;
    }
  }
  return null;
}

/** What a change on the Models page writes: only the changed model gets the new time. */
export function changeModel(settings: ModelSettings, changed: Model, at: Stamp): ModelSettings {
  const updated = cloneModel(changed);
  updated.at = at;

  const services: ModelsFile['services'] = {};
  for (const [key, value] of Object.entries(settings.services)) {
    services[key] = { ...value };
  }

  const models = settings.models.map(cloneModel);
  const teach = [...settings.teach];
  const existingIndex = models.findIndex((item) => item.name === changed.name);
  if (existingIndex === -1) {
    models.push(updated);
    if (!teach.includes(changed.name)) {
      teach.push(changed.name);
    }
  } else {
    models[existingIndex] = updated;
  }

  return {
    services,
    models,
    teach,
    check: settings.check,
    limit_inr: settings.limit_inr,
    inr_per_usd: settings.inr_per_usd,
  };
}

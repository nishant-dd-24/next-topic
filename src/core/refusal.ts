import type { ErrorCode } from './errors.ts';

const SECOND_MS = 1_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const MAX_DEPTH = 6;
const PLAIN_NUMBER_RE = /^\d+(?:\.\d+)?$/;
const RETRY_DELAY_RE = /^(\d+(?:\.\d+)?)s$/;

/** What the app sends with every question. A service that doesn't take one of them can't be used */
const FIELDS = ['reasoning_effort', 'max_tokens', 'stream'] as const;
const UNKNOWN_RE = /unknown|unrecogni[sz]ed|unexpected|unsupported (?:parameter|field|argument)|extra (?:inputs?|fields?|forbidden)|additional propert|not permitted|not allowed|not supported with/;
const NO_MODEL_RE = /model[^.]{0,140}(?:not found|not exist|unknown|invalid)|(?:unknown|invalid|no such) model/;

export interface Refusal {
  code: Extract<ErrorCode, `AI_${string}`>;
  /** Wait this long before asking the same service again. null: until something is changed. 0: ask again at once is fine. */
  wait_ms: number | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function collectStrings(value: unknown, depth: number, out: string[]): void {
  if (depth > MAX_DEPTH) return;
  if (typeof value === 'string') {
    out.push(value);
    return;
  }
  if (isUnknownArray(value)) {
    for (const item of value) {
      collectStrings(item, depth + 1, out);
    }
    return;
  }
  if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) {
      if (key === 'flagged_input') continue;
      collectStrings(item, depth + 1, out);
    }
  }
}

function hasKey(value: unknown, target: string, depth: number): boolean {
  if (depth > MAX_DEPTH) return false;
  if (isUnknownArray(value)) {
    return value.some((item) => hasKey(item, target, depth + 1));
  }
  if (isRecord(value)) {
    if (Object.hasOwn(value, target)) return true;
    for (const [key, item] of Object.entries(value)) {
      if (key === 'flagged_input') continue;
      if (hasKey(item, target, depth + 1)) return true;
    }
  }
  return false;
}

function findStringByKey(value: unknown, target: string, depth: number): string | null {
  if (depth > MAX_DEPTH) return null;
  if (isUnknownArray(value)) {
    for (const item of value) {
      const found = findStringByKey(item, target, depth + 1);
      if (found !== null) return found;
    }
    return null;
  }
  if (isRecord(value)) {
    if (Object.hasOwn(value, target) && typeof value[target] === 'string') {
      return value[target];
    }
    for (const [key, item] of Object.entries(value)) {
      if (key === 'flagged_input') continue;
      const found = findStringByKey(item, target, depth + 1);
      if (found !== null) return found;
    }
  }
  return null;
}

function busyWaitMs(retryAfter: string | null, details: unknown): number {
  let seconds: number | null = null;
  if (retryAfter !== null) {
    const trimmed = retryAfter.trim();
    if (PLAIN_NUMBER_RE.test(trimmed)) {
      seconds = Number(trimmed);
    }
  }
  if (seconds === null && details !== undefined) {
    const delay = findStringByKey(details, 'retryDelay', 0);
    if (delay !== null) {
      const match = RETRY_DELAY_RE.exec(delay);
      if (match !== null) {
        seconds = Number(match[1]);
      }
    }
  }
  if (seconds === null) {
    seconds = 60;
  }
  if (seconds >= 3_600) return HOUR_MS;
  if (seconds <= 1) return SECOND_MS;
  return Math.min(HOUR_MS, Math.max(SECOND_MS, Math.ceil(Number((seconds * SECOND_MS).toFixed(6)))));
}

/** What a "no" from a service means. body is what came back, already read as JSON, or null when it was no JSON. */
export function readRefusal(status: number, retryAfter: string | null, body: unknown): Refusal {
  const root: unknown = isUnknownArray(body) ? (body.length > 0 ? body[0] : null) : body;

  let code = status;
  let text = '';
  let hasLimitSource = false;
  let details: unknown = undefined;

  if (isRecord(root)) {
    const errorField = root['error'];
    if (typeof errorField === 'string') {
      text = errorField.toLowerCase();
    } else if (isRecord(errorField)) {
      if (typeof errorField['code'] === 'number' && errorField['code'] >= 400) {
        code = errorField['code'];
      }
      const parts: string[] = [];
      if (typeof errorField['message'] === 'string') {
        parts.push(errorField['message']);
      }
      if (typeof errorField['status'] === 'string') {
        parts.push(errorField['status']);
      }
      details = errorField['details'];
      if (details !== undefined) {
        collectStrings(details, 0, parts);
      }
      const metadata = errorField['metadata'];
      if (metadata !== undefined) {
        collectStrings(metadata, 0, parts);
        hasLimitSource = hasKey(metadata, 'limit_source', 0);
      }
      text = parts.join(' ').toLowerCase();
    }
  }

  if (code === 401 || ((code === 400 || code === 403) && (text.includes('api key') || text.includes('api_key')))) {
    return { code: 'AI_KEY', wait_ms: null };
  }
  if (
    code === 402 ||
    (code === 403 && (text.includes('limit exceeded') || text.includes('key limit') || hasLimitSource)) ||
    text.includes('credits are depleted') ||
    text.includes('insufficient credits')
  ) {
    return { code: 'AI_CREDIT', wait_ms: 6 * HOUR_MS };
  }
  if (code === 429 && (text.includes('perday') || text.includes('per-day'))) {
    return { code: 'AI_DAY_USED', wait_ms: null };
  }
  if (code === 429) {
    return { code: 'AI_BUSY', wait_ms: busyWaitMs(retryAfter, details) };
  }
  if (code === 404 || (code === 400 && text.includes('not a valid model'))) {
    return { code: 'AI_NO_MODEL', wait_ms: null };
  }
  if (
    code === 400 &&
    (text.includes('thinking') || text.includes('reasoning') || text.includes('effort'))
  ) {
    return { code: 'AI_LEVEL', wait_ms: 0 };
  }
  if (code === 408 || code >= 500) {
    return { code: 'AI_DOWN', wait_ms: 5 * MINUTE_MS };
  }
  return { code: 'AI_REFUSED', wait_ms: 0 };
}

/**
 * The same for a service that the person added. Those word it in their own ways, so the whole body is searched.
 * field: the name of ours that it didn't take. Never a word of the service itself.
 */
export function readOwnRefusal(status: number, retryAfter: string | null, body: unknown): Refusal & { field?: string } {
  const known = readRefusal(status, retryAfter, body);
  if ((status !== 400 && status !== 422) || (known.code !== 'AI_REFUSED' && known.code !== 'AI_LEVEL')) return known;
  const parts: string[] = [];
  collectStrings(body, 0, parts);
  const text = parts.join(' ').toLowerCase();
  const field = FIELDS.find((name) => text.includes(name));
  if (field !== undefined && (field !== 'reasoning_effort' || UNKNOWN_RE.test(text))) return { code: 'AI_FIELD', wait_ms: 0, field };
  if (field !== undefined || known.code === 'AI_LEVEL') return { code: 'AI_LEVEL', wait_ms: 0 };
  return NO_MODEL_RE.test(text) ? { code: 'AI_NO_MODEL', wait_ms: null } : known;
}

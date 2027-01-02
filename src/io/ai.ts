import type { ErrorCode } from '../core/errors.ts';
import { AppError } from '../core/errors.ts';
import { costOf } from '../core/money.ts';
import { readOwnRefusal, readRefusal } from '../core/refusal.ts';
import type { ChatRequest } from '../core/request.ts';
import { readAddress } from '../core/services.ts';
import { cleanText, countTokens } from '../core/text.ts';
import type { Level, Model } from '../core/types.ts';
import type { Clock } from './clock.ts';
import type { Fetch } from './github.ts';

const TIMEOUT_MS = 90_000;
const DOWN_WAIT_MS = 300_000;
const TIMEOUT_OUT_TOKENS = 2000;
const ESTIMATED_THINKING_TOKENS = 1000;
const SERVICE_NAME_RE = /^[a-z0-9]{2,20}$/;

type Cost = { in: number; out: number; usd: number };

export interface AiReply {
  text: string;
  /** The model that really answered */
  model: string;
  in: number;
  out: number;
  usd: number;
  /** The service gave no figures, so they are worked out from the length */
  estimated: boolean;
  ms: number;
}
export class AiError extends AppError {
  /** See Refusal.wait_ms */
  readonly wait_ms: number | null;
  /** What it may have cost all the same */
  readonly cost: Cost | null;
  constructor(code: ErrorCode, detail: string, wait_ms: number | null, cost: Cost | null = null) {
    super(code, detail);
    this.name = 'AiError';
    this.wait_ms = wait_ms;
    this.cost = cost;
  }
}
export interface AiInput {
  service: string;
  /** Only for a service that the person added: its address, which the key was entered for */
  address?: `https://${string}`;
  key: string;
  model: Model;
  thinking: Level;
  request: ChatRequest;
  /** Thinking and answer together: 8000 for teaching, 16000 for checks and drafts */
  max_tokens: number;
  /** Stopped by the person: another model was chosen, or the lesson was left */
  signal: AbortSignal;
}
export interface AiDeps {
  fetch: Fetch;
  clock: Clock;
  online: () => boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function timeoutCost(model: Model, request: ChatRequest): Cost {
  return {
    in: request.tokens,
    out: TIMEOUT_OUT_TOKENS,
    usd: costOf(model, request.tokens, TIMEOUT_OUT_TOKENS),
  };
}

function timeoutError(reason: 'timeout' | 'stopped', model: Model, request: ChatRequest): AiError {
  return new AiError('AI_TIMEOUT', reason === 'stopped' ? 'stopped' : '', 0, timeoutCost(model, request));
}

function readUsage(
  usage: unknown,
  content: string,
  model: Model,
  request: ChatRequest,
): { in: number; out: number; usd: number; estimated: boolean } {
  if (isRecord(usage)) {
    const promptTokens = usage['prompt_tokens'];
    const completionTokens = usage['completion_tokens'];
    const totalTokens = usage['total_tokens'];
    const hasPrompt = isFiniteNumber(promptTokens);
    const hasCompletion = isFiniteNumber(completionTokens);
    const hasTotal = isFiniteNumber(totalTokens);
    if (hasPrompt && (hasCompletion || hasTotal)) {
      const fromCompletion = hasCompletion ? completionTokens : 0;
      const fromTotal = hasTotal ? totalTokens - promptTokens : 0;
      const tokensOut = Math.max(0, fromCompletion, fromTotal);
      const rawCost = usage['cost'];
      const usd = isFiniteNumber(rawCost) ? rawCost : costOf(model, promptTokens, tokensOut);
      return { in: promptTokens, out: tokensOut, usd, estimated: false };
    }
  }
  const tokensIn = request.tokens;
  const tokensOut = countTokens(content) + ESTIMATED_THINKING_TOKENS;
  return {
    in: tokensIn,
    out: tokensOut,
    usd: costOf(model, tokensIn, tokensOut),
    estimated: true,
  };
}

/** Service names and addresses from services.txt: the ones that are built in. */
export function readServices(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = text.split(/\r?\n|\r/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    const parts = trimmed.split('|');
    if (parts.length !== 2) {
      throw new AppError('AI_ADDRESS', (parts[0] ?? '').trim());
    }
    const name = (parts[0] ?? '').trim();
    const address = (parts[1] ?? '').trim();
    if (!SERVICE_NAME_RE.test(name) || Object.hasOwn(result, name)) {
      throw new AppError('AI_ADDRESS', name);
    }
    if (!address.startsWith('https://') || address.endsWith('/')) {
      throw new AppError('AI_ADDRESS', name);
    }
    result[name] = address;
  }
  return result;
}

/** The address that gets the request: one of services.txt, or that of an added service, written the one way. Throws for any other */
function addressOf(input: AiInput, addresses: Readonly<Record<string, string>>): string {
  const { service, address: own } = input;
  const built_in = Object.hasOwn(addresses, service) && service !== 'github' ? addresses[service] : undefined;
  if (own === undefined) {
    if (built_in === undefined) throw new AiError('AI_ADDRESS', service, null);
    return built_in;
  }
  const read = readAddress(own);
  if (Object.hasOwn(addresses, service) || !('address' in read) || read.address !== own) throw new AiError('AI_ADDRESS', service, null);
  return own;
}

/** Whether anything answers there at all. Asks without the key and without a question, and can read nothing of what comes back */
async function answers(address: string, { fetch }: AiDeps, signal: AbortSignal): Promise<boolean> {
  try {
    await fetch(address + '/models', { method: 'GET', mode: 'no-cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal });
    return true;
  } catch {
    return false;
  }
}

/** One request, one complete reply. Throws AiError. Never repeats anything by itself. */
export async function ask(input: AiInput, addresses: Readonly<Record<string, string>>, deps: AiDeps): Promise<AiReply> {
  const address = addressOf(input, addresses);
  if (input.signal.aborted) {
    throw new AiError('AI_TIMEOUT', 'stopped', 0);
  }

  const messages = [
    { role: 'system', content: input.request.system },
    { role: 'user', content: input.request.user },
  ];
  const requestBody =
    input.service === 'openrouter'
      ? {
          model: input.model.model,
          messages,
          max_tokens: input.max_tokens,
          reasoning: { effort: input.thinking, exclude: true },
          stream: false,
        }
      : {
          model: input.model.model,
          messages,
          max_tokens: input.max_tokens,
          reasoning_effort: input.thinking,
          stream: false,
        };

  const { fetch, clock, online } = deps;
  const requestController = new AbortController();
  const timerController = new AbortController();
  let stopReason: 'timeout' | 'stopped' | null = null;
  const getStopReason = (): 'timeout' | 'stopped' | null => stopReason;

  const onUserAbort = (): void => {
    if (getStopReason() === null) {
      stopReason = 'stopped';
      requestController.abort();
    }
  };
  input.signal.addEventListener('abort', onUserAbort, { once: true });

  void clock.wait(TIMEOUT_MS, timerController.signal).then(
    () => {
      if (getStopReason() === null) {
        stopReason = 'timeout';
        requestController.abort();
      }
    },
    () => false,
  );

  const startMs = clock.now();
  const init: RequestInit = {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + input.key,
      'content-type': 'application/json',
    },
    body: JSON.stringify(requestBody),
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: requestController.signal,
  };

  try {
    let response: Response;
    try {
      response = await fetch(address + '/chat/completions', init);
    } catch {
      const reason = getStopReason();
      if (reason !== null) {
        throw timeoutError(reason, input.model, input.request);
      }
      if (!online()) {
        throw new AiError('OFFLINE', '', null, null);
      }
      // The browser doesn't say why it failed. If the server answers all the same, it lets no page read its replies (CORS), or it sends us elsewhere
      const there = input.address !== undefined && (await answers(address, deps, requestController.signal));
      const late = getStopReason();
      if (late !== null) throw timeoutError(late, input.model, input.request);
      throw new AiError(there ? 'AI_BLOCKED' : 'AI_DOWN', '', DOWN_WAIT_MS, null);
    }

    const afterFetchReason = getStopReason();
    if (afterFetchReason !== null) {
      throw timeoutError(afterFetchReason, input.model, input.request);
    }

    let raw: string;
    try {
      raw = await response.text();
    } catch {
      const reason = getStopReason();
      if (reason !== null) {
        throw timeoutError(reason, input.model, input.request);
      }
      if (!online()) {
        throw new AiError('OFFLINE', '', null, null);
      }
      throw new AiError('AI_DOWN', '', DOWN_WAIT_MS, timeoutCost(input.model, input.request));
    }

    const afterBodyReason = getStopReason();
    if (afterBodyReason !== null) {
      throw timeoutError(afterBodyReason, input.model, input.request);
    }

    const status = response.status;
    const detail = `HTTP ${String(status)}`;
    let parsed: unknown = null;
    let parsedOk = false;
    try {
      parsed = JSON.parse(raw);
      parsedOk = true;
    } catch {
      parsed = null;
      parsedOk = false;
    }

    if (status !== 200) {
      const wait = response.headers.get('retry-after');
      if (input.address !== undefined) {
        const own = readOwnRefusal(status, wait, parsed);
        throw new AiError(own.code, own.field ?? detail, own.wait_ms);
      }
      const refusal = readRefusal(status, wait, parsed);
      throw new AiError(refusal.code, detail, refusal.wait_ms);
    }

    if (!parsedOk || !isRecord(parsed)) {
      throw new AiError('AI_DOWN', detail, DOWN_WAIT_MS, timeoutCost(input.model, input.request));
    }

    if (Object.hasOwn(parsed, 'error') && parsed['error'] !== null) {
      const refusal = readRefusal(status, response.headers.get('retry-after'), parsed);
      throw new AiError(refusal.code, detail, refusal.wait_ms);
    }

    const choices = parsed['choices'];
    const firstChoice = Array.isArray(choices) && choices.length > 0 && isRecord(choices[0]) ? choices[0] : null;
    const message = firstChoice !== null && isRecord(firstChoice['message']) ? firstChoice['message'] : null;
    const text = message !== null && typeof message['content'] === 'string' ? cleanText(message['content']).trim() : '';
    const usage = readUsage(parsed['usage'], text, input.model, input.request);
    const cost: Cost = { in: usage.in, out: usage.out, usd: usage.usd };

    if (firstChoice === null) {
      throw new AiError('AI_EMPTY', detail, 0, cost);
    }

    const rawReason = firstChoice['finish_reason'];
    if (rawReason !== undefined && rawReason !== null) {
      if (typeof rawReason !== 'string') {
        throw new AiError('AI_CUT_OFF', detail, 0, cost);
      }
      const finishReason = rawReason.toLowerCase();
      if (finishReason === 'content_filter') {
        throw new AiError('AI_REFUSED', detail, 0, cost);
      }
      if (finishReason === 'error') {
        throw new AiError('AI_DOWN', detail, DOWN_WAIT_MS, cost);
      }
      if (finishReason !== 'stop') {
        throw new AiError('AI_CUT_OFF', detail, 0, cost);
      }
    }

    if (text === '') {
      throw new AiError('AI_EMPTY', detail, 0, cost);
    }

    const rawModel = typeof parsed['model'] === 'string' ? cleanText(parsed['model']).trim() : '';
    const replyModel = rawModel !== '' ? rawModel : input.model.model;

    return {
      text,
      model: replyModel,
      in: usage.in,
      out: usage.out,
      usd: usage.usd,
      estimated: usage.estimated,
      ms: clock.now() - startMs,
    };
  } finally {
    timerController.abort();
    input.signal.removeEventListener('abort', onUserAbort);
  }
}

/** What a usual request costs, to be set aside before it goes out: 2,000 tokens come back, thinking included. */
export function reserve(model: Model, request: ChatRequest): number {
  return costOf(model, request.tokens, TIMEOUT_OUT_TOKENS);
}

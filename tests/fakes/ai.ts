// A tutor that says what the test tells it to. Part of the plan: never change this file.
import { AiError, reserve } from '../../src/io/ai.ts';
import type { AiInput, AiReply } from '../../src/io/ai.ts';
import type { ErrorCode } from '../../src/core/errors.ts';

/** never: no reply comes until the request is stopped */
type Script = string | { never: true } | { text: string; usd?: number; model?: string } | { error: ErrorCode; wait_ms?: number | null };
export class FakeAi {
  readonly calls: { model: string; thinking: string; service: string; key: string; system: string; user: string }[] = [];
  /** Used one after the other. The last one stays for every further request. */
  script: Script[] = [];
  /** Runs when a request arrives, before the reply */
  onCall: ((input: AiInput) => void | Promise<void>) | null = null;
  readonly ask = async (input: AiInput): Promise<AiReply> => {
    this.calls.push({ model: input.model.name, thinking: input.thinking, service: input.service, key: input.key, system: input.request.system, user: input.request.user });
    await this.onCall?.(input);
    const next = this.script.length > 1 ? this.script.shift() : this.script[0];
    if (next === undefined) throw new Error('the script is empty');
    if (typeof next === 'object' && 'never' in next) {
      return new Promise((_resolve, reject) => {
        const stop = () => { reject(new AiError('AI_TIMEOUT', 'stopped', 0, { in: input.request.tokens, out: 2000, usd: reserve(input.model, input.request) })); };
        if (input.signal.aborted) stop();
        else input.signal.addEventListener('abort', stop, { once: true });
      });
    }
    if (typeof next === 'object' && 'error' in next) throw new AiError(next.error, 'test', next.wait_ms === undefined ? 60_000 : next.wait_ms);
    const { text, usd = 0.0002, model = input.model.model } = typeof next === 'string' ? { text: next } : next;
    return { text, model, in: input.request.tokens, out: 100, usd: input.model.mark === 'free' && typeof next === 'string' ? 0 : usd, estimated: false, ms: 1000 };
  };
}

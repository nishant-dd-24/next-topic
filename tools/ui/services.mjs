// The services as whole.mjs shows them to the browser: a made-up GitHub and a made-up tutor. Part of the plan.
import { readFileSync } from 'node:fs';
import { FakeGitHub } from '../../tests/fakes/github.ts';

export const KEY = 'sk-or-FALSE-KEY-' + 'x'.repeat(24);
export const TOKEN = 'github_pat_FALSE0KEY0';
const OPEN = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, content-type, x-github-api-version', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const json = (status, body) => ({ status, headers: { ...OPEN, 'content-type': 'application/json' }, body: JSON.stringify(body) });

export function services() {
  const github = new FakeGitHub({ 'list/app.json': readFileSync('data/starter.json', 'utf8') });
  github.token = TOKEN;
  github.repo = 'made/learning-sync';
  const s = {
    github,
    /** What the tutor says, one after the other. The last one stays */
    replies: ['Not yet. What does the machine keep?\n## 1- 2- 3-'],
    asked: [],
    offline: false,
    /** While it is set, no reply goes out */
    held: null,
    /** null: this address isn't one of ours. "gone": no signal */
    async answer(method, address, headers, body) {
      const url = new URL(address);
      if (!['api.github.com', 'openrouter.ai'].includes(url.host)) return null;
      if (s.offline) return 'gone';
      if (method === 'OPTIONS') return { status: 204, headers: OPEN, body: '' };
      if (url.host === 'openrouter.ai') {
        if (headers.authorization !== 'Bearer ' + KEY) return json(401, { error: { code: 401, message: 'No auth' } });
        if (!url.pathname.endsWith('/chat/completions')) return json(200, { data: [] });
        const request = JSON.parse(body);
        s.asked.push(request);
        if (s.held !== null) await s.held;
        const text = s.replies.length > 1 ? s.replies.shift() : s.replies[0];
        return json(200, { model: request.model, choices: [{ finish_reason: 'stop', message: { content: text } }], usage: { prompt_tokens: 1000, completion_tokens: 60, cost: 0.0004 } });
      }
      if (url.pathname === '/user') return headers.authorization === 'Bearer ' + TOKEN ? json(200, { login: 'made' }) : json(401, { message: 'Bad credentials' });
      // How the page asks can't be seen from outside. tests/22-github.test.ts checks it
      const reply = await github.fetch(address, { method, headers, cache: 'no-store', redirect: 'error', credentials: 'omit', ...(body ? { body } : {}) });
      return { status: reply.status, headers: { ...OPEN, ...Object.fromEntries(reply.headers) }, body: await reply.text() };
    },
  };
  return s;
}

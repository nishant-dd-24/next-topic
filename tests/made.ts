// The whole app with everything around it made up: phone, storage, tutor, GitHub and clock. Part of the plan: never change this file.
import 'fake-indexeddb/auto';
import checker from '../data/try-the-checker.json';
import models from '../data/models.json';
import starterData from '../data/starter.json';
import tutor from '../data/try-the-tutor.json';
import { createApp } from '../src/app/app.ts';
import type { App, AppDeps } from '../src/app/app.ts';
import type { ListFile, ModelsFile } from '../src/core/types.ts';
import type { CheckerTest, TutorTest } from '../src/core/tryout.ts';
import { AiError } from '../src/io/ai.ts';
import { openGitHub } from '../src/io/github.ts';
import { openKeys } from '../src/io/keys.ts';
import { openStore } from '../src/io/store.ts';
import { secondCopy } from '../src/io/unsent.ts';
import type { View } from '../src/ui/blocks.ts';
import { viewOf } from '../src/ui/show/index.ts';
import type { UiState } from '../src/ui/state.ts';
import { FakeAi } from './fakes/ai.ts';
import { FakeClock, FakePhone, settle } from './fakes/device.ts';
import { FakeGitHub, REPO } from './fakes/github.ts';

export const TOKEN = 'github_pat_FALSE0KEY0';
export const EMBER = 'Muse Ember 1.1';
export const HYDROGEN = 'Gemini 4 Hydrogen';
export const starter = starterData as ListFile;
let count = 0;
export interface Made { app: App; ai: FakeAi; clock: FakeClock; phone: FakePhone; github: FakeGitHub; name: string; online: boolean; rest: () => Promise<void> }

/** files: what lies on GitHub. again: the same device after a restart. It isn't connected yet */
export async function make(files: Record<string, string> = {}, again: Made | null = null, keys = true): Promise<Made> {
  count += 1;
  const phone = again?.phone ?? new FakePhone();
  const w: Omit<Made, 'app'> = { ai: new FakeAi(), clock: again?.clock ?? new FakeClock(Date.UTC(2026, 11, 28, 3, 0, 0)), phone, github: again?.github ?? new FakeGitHub(files), name: again?.name ?? 'made-' + String(count), online: true,
    rest: async () => { for (let i = 0; i < 12; i++) await settle(); } };
  w.github.token = TOKEN;
  const deps: AppDeps = {
    store: await openStore(w.name, () => undefined), copy: secondCopy(phone), phone, keys: openKeys(phone, w.name + 'k'), clock: w.clock, online: () => w.online,
    ask: (input) => (w.online ? w.ai.ask(input) : Promise.reject(new AiError('OFFLINE', 'test', null))),
    github: (repo, token) => openGitHub({ repo, token, fetch: (url, init) => (w.online ? w.github.fetch(url, init) : Promise.reject(new TypeError('Failed to fetch'))) }),
    starter, models: models as ModelsFile, tutor_test: tutor as TutorTest, checker_test: checker as unknown as CheckerTest,
  };
  const all: Made = Object.assign(w, { app: createApp(deps) });
  await all.app.start();
  if (keys && again === null) { await all.app.putKey('openrouter', 'sk-or-FALSE1KEY1'); await all.app.putKey('google', 'AIzaFALSE2KEY2'); }
  await all.rest();
  return all;
}
export const connect = async (w: Made): Promise<void> => { const problem = await w.app.connect({ repo: REPO, token: TOKEN, until: '2027-03-27' }); if (problem !== null) throw new Error(problem); await w.rest(); };
type More = Partial<Omit<UiState, 'lesson'>> & { lesson?: Partial<UiState['lesson']> };
/** What the driver would know: this page is open, and everything else is as after a start */
export const uiOf = (w: Made, place: UiState['places'][number], more: More = {}): UiState => ({
  look: { theme: 'charcoal', light: 'night', wide: false }, laptop: false, now: w.clock.now(), offset: w.clock.offset(), online: w.online, places: place.page === 'now' ? [place] : [{ page: 'now' }, place], text: {}, bad: {}, sheet: null, toast: null, first: null,
  break_asked: false, quick: null, practise: null, chat: null, paste: null, version: 'newest', older: { entries: [], months: [], wanted: null, failed: false }, trial: null, replies: [], add: null, checking: false, keeps_storage: null, version_name: '1.0.0', licences: null,
  ...more, lesson: { view: null, result_of: null, result_question: null, main_open: false, earlier_open: false, waited: null, sitting: 0, ...more.lesson },
});
/** The page as the makers build it from the state of the app */
export const pageOf = (w: Made, place: UiState['places'][number], more: More = {}): View => viewOf(w.app.state(), uiOf(w, place, more));

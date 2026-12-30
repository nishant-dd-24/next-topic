import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app/app.ts';
import type { App, AppDeps } from '../../src/app/app.ts';
import { runTrial } from '../../src/app/trying.ts';
import type { ListFile, ModelsFile } from '../../src/core/types.ts';
import type { CheckerTest, TutorTest } from '../../src/core/tryout.ts';
import { openGitHub } from '../../src/io/github.ts';
import { openKeys } from '../../src/io/keys.ts';
import { openStore } from '../../src/io/store.ts';
import { secondCopy } from '../../src/io/unsent.ts';
import checker from '../../data/try-the-checker.json';
import models from '../../data/models.json';
import starterData from '../../data/starter.json';
import tutorData from '../../data/try-the-tutor.json';
import { FakeAi } from '../fakes/ai.ts';
import { FakeClock, FakePhone } from '../fakes/device.ts';

describe('the end of a trial', () => {
  it('keeps the finished trial when the model file cannot be saved', async () => {
    const ai = new FakeAi();
    ai.script = ['Yes.\n## 1+ 2+ 3+ 4+'];
    const phone = new FakePhone();
    phone.keys.set('openrouter', 'FALSE-KEY-r');
    const deps: AppDeps = { store: await openStore('found-trial-end', () => undefined), copy: secondCopy(phone), phone, keys: openKeys(phone, 'found-trial-end-k'), clock: new FakeClock(Date.UTC(2026, 11, 28, 3, 0, 0)), ask: ai.ask, online: () => true,
      github: (repo, token) => openGitHub({ repo, token, fetch: () => Promise.reject(new TypeError('no GitHub here')) }), starter: starterData as ListFile, models: models as ModelsFile, tutor_test: tutorData as TutorTest, checker_test: checker as unknown as CheckerTest };
    const app = createApp(deps);
    await app.start();
    const model = (models as ModelsFile).models.find((one) => one.name === 'Muse Ember 1.1');
    if (model === undefined) throw new Error('no model');
    const failing: App = { ...app, saveModels: () => Promise.reject(new Error('storage failed')) };

    await expect(runTrial(failing, model, 'teach', 'high', () => undefined, new AbortController().signal)).rejects.toThrow('storage failed');

    expect((await deps.store.get('trial'))?.results).toHaveLength(60);
  }, 60_000);
});

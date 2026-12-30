import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app/app.ts';
import type { AppDeps } from '../../src/app/app.ts';
import { testQuestion } from '../../src/app/trying.ts';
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

const starter = starterData as ListFile;

describe('the test question of a paid model while a lesson is open', () => {
  it('is not sent when the open lesson has used the limit of the month', async () => {
    const ai = new FakeAi();
    // One dollar, far more than the limit below. The reply leaves the part open
    ai.script = [{ text: 'Not yet. What else?\n## 1- 2-', usd: 1 }];
    const phone = new FakePhone();
    phone.keys.set('openrouter', 'FALSE-KEY-r');
    const deps: AppDeps = { store: await openStore('found-test-question-open-lesson', () => undefined), copy: secondCopy(phone), phone, keys: openKeys(phone, 'found-test-question-open-lesson-k'), clock: new FakeClock(Date.UTC(2026, 11, 28, 3, 0, 0)), ask: ai.ask, online: () => true,
      github: (repo, token) => openGitHub({ repo, token, fetch: () => Promise.reject(new TypeError('no GitHub here')) }), starter, models: models as ModelsFile, tutor_test: tutorData as TutorTest, checker_test: checker as unknown as CheckerTest };
    const app = createApp(deps);
    await app.start();
    const model = (models as ModelsFile).models.find((one) => one.name === 'Muse Ember 1.1');
    if (model === undefined) throw new Error('no model');

    const session = await app.lesson(starter.order[0] ?? '');
    await session.send('my answer');
    await vi.waitFor(() => { expect(app.state().money.spent_inr).toBeGreaterThan(100); });
    await app.saveModels({ ...app.state().knowledge.settings, limit_inr: 100 });
    expect(ai.calls).toHaveLength(1);

    await expect(testQuestion(app, model)).rejects.toMatchObject({ code: 'LIMIT_REACHED' });
    expect(ai.calls).toHaveLength(1);
  });
});

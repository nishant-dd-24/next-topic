import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import { createApp } from '../../src/app/app.ts';
import type { ListFile, ModelsFile } from '../../src/core/types.ts';
import type { CheckerTest, TutorTest } from '../../src/core/tryout.ts';
import { openGitHub } from '../../src/io/github.ts';
import { openKeys } from '../../src/io/keys.ts';
import { openStore } from '../../src/io/store.ts';
import { secondCopy } from '../../src/io/unsent.ts';
import checker from '../../data/try-the-checker.json';
import models from '../../data/models.json';
import starterData from '../../data/starter.json';
import tutor from '../../data/try-the-tutor.json';
import { FakeAi } from '../fakes/ai.ts';
import { FakeClock, FakePhone, settle } from '../fakes/device.ts';
import { FakeGitHub } from '../fakes/github.ts';

const starter = starterData as ListFile;

it('after a hint, what the app holds of the open lesson shows the hint', async () => {
  const phone = new FakePhone();
  const clock = new FakeClock(Date.UTC(2026, 11, 28, 3, 0, 0));
  const ai = new FakeAi();
  const fake = new FakeGitHub({});
  const app = createApp({
    store: await openStore('found-43-17', () => undefined), copy: secondCopy(phone), phone, keys: openKeys(phone, 'found-43-17k'), clock, ask: ai.ask, online: () => true,
    github: (repo, token) => openGitHub({ repo, token, fetch: (url, init) => fake.fetch(url, init) }),
    starter, models: models as ModelsFile, tutor_test: tutor as TutorTest, checker_test: checker as unknown as CheckerTest,
  });
  phone.keys.set('openrouter', 'FALSE-KEY-r');
  await app.start();
  ai.script = ['Not yet. What else?\n## 1- 2-'];
  const session = await app.lesson(starter.order[0] ?? '');
  await session.send('a');
  await vi.waitFor(() => { expect(app.state().kept).toMatchObject({ question: 'What else?', hint: false }); });
  expect(session.view().can.hint).toBe(true);

  await session.hint();
  for (let i = 0; i < 10; i++) await settle();

  expect(session.view().hint).not.toBeNull();
  expect(app.state().kept).toMatchObject({ topic: session.view().topic, hint: true });
  app.stop();
});

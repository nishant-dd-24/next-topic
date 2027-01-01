import { expect, it } from 'vitest';
import { page, tap, world } from '../hands.ts';
import type { World } from '../hands.ts';

async function shared(): Promise<World> {
  const w = await world();
  w.phone.launch = { kind: 'share', title: 'Why VXLAN', text: 'A note worth keeping', cut: false };
  w.phone.emit('launch');
  await w.rest();
  return w;
}

it('a share whose form stands open is there again after Android has rebuilt the app', async () => {
  const again = await world({}, await shared());
  // Here the page begins after the app, so it hears of the share with the next change
  await again.app.setSetting('breaks', true);
  expect(again.driver.view()).toMatchObject({ id: 'share' });
  expect(page(again)).toContain('A note worth keeping');
  expect(again.app.state().shared).toEqual({ title: 'Why VXLAN', text: 'A note worth keeping', cut: false });
});

it('once it is added, saved as notes or thrown away it never comes back', async () => {
  for (const choice of ['Add as a topic', 'Save as notes', 'Discard']) {
    const w = await shared();
    await tap(w, choice);
    const again = await world({}, w);
    expect(again.app.state().shared).toBeNull();
  }
});

it('a newer share takes the place of the one that was kept', async () => {
  const w = await shared();
  w.phone.launch = { kind: 'share', title: '', text: 'The newer one', cut: false };
  const again = await world({}, w);
  expect(again.app.state().shared).toMatchObject({ text: 'The newer one' });
});

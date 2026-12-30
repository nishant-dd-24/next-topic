import { describe, expect, it } from 'vitest';
import type { AppState } from '../../src/app/app.ts';
import { viewOf } from '../../src/ui/show/index.ts';
import { make, uiOf } from '../made.ts';

/** The words of every notice, wherever it stands on the page */
function noticesIn(node: unknown): string[] {
  if (typeof node !== 'object' || node === null) return [];
  const own = 'is' in node && node.is === 'notice' && 'words' in node && typeof node.words === 'string' ? [node.words] : [];
  return [...own, ...Object.values(node).flatMap(noticesIn)];
}

describe('Now with nothing on the list', () => {
  it('still says that the token is refused, or that a key can\'t be read', async () => {
    const w = await make();
    const s = w.app.state();
    const bare: AppState = { ...s, suggestions: [], knowledge: { ...s.knowledge, list: { ...s.knowledge.list, order: [], topics: {} } } };
    const shown = (change: Partial<AppState>): string[] => noticesIn(viewOf({ ...bare, ...change }, uiOf(w, { page: 'now' })));

    expect({
      token: shown({ sync: { ...s.sync, problem: 'TOKEN_REFUSED', unsent: 4 } }),
      key: shown({ keys: { ...s.keys, google: { ...s.keys.google, state: 'unreadable' } } }),
    }).toEqual({
      token: ['GitHub refused the token. 4 lessons are safe here.'],
      key: ['Android can no longer open your keys. Your lessons are fine.'],
    });
  });
});

import type { AppState } from '../../app/app.ts';
import type { Notice, NowView, PageView } from '../blocks.ts';
import type { UiState } from '../state.ts';

/** The only notice on Now: the first that applies */
export function nowNotice(s: AppState, u: UiState): Notice | null {
  throw new Error('STEP 36a: write this' + String([s, u].length));
}
export function nowView(s: AppState, u: UiState): NowView | PageView {
  throw new Error('STEP 36a: write this' + String([s, u].length));
}

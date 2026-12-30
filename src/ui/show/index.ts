import type { AppState } from '../../app/app.ts';
import type { View } from '../blocks.ts';
import type { UiState } from '../state.ts';

/** The whole screen: the page on top of the stack, its sheet and its message */
export function viewOf(s: AppState, u: UiState): View {
  throw new Error('STEP 36a: write this' + String([s, u].length));
}
/** The page is open in another tab. The app isn't started then, so this needs nothing */
export function elsewhereView(): View {
  throw new Error('STEP 36a: write this');
}

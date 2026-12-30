import type { AppState } from '../../app/app.ts';
import type { PageView } from '../blocks.ts';
import type { UiState } from '../state.ts';

/** The months whose texts are here, and the newest one whose texts aren't */
export function monthsHere(s: AppState, u: UiState): { all: string[]; here: string[]; missing: string | null } {
  throw new Error('STEP 37a: write this' + String([s, u].length));
}
export function notebookView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 37a: write this' + String([s, u].length));
}
export function monthView(s: AppState): PageView {
  throw new Error('STEP 37a: write this' + String([s].length));
}

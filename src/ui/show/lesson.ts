import type { AppState } from '../../app/app.ts';
import type { LessonView, ShownTurn } from '../../app/session.ts';
import type { Foot, LessonScreen, Notice, PageView, Said, Turn } from '../blocks.ts';
import type { UiState } from '../state.ts';

/** The explanation and its drawing: the last line is "draw: a -> b" when there is one */
export function explained(text: string): Said[] {
  throw new Error('STEP 36a: write this' + String([text].length));
}
/** on_table: the question that stands below in large letters. Where the reply ends with it, it is left out here */
export function shownTurn(one: ShownTurn, on_table: string): Turn {
  throw new Error('STEP 36a: write this' + String([one, on_table].length));
}
/** What stands at the bottom, and the notice above it */
export function bottom(s: AppState, u: UiState, v: LessonView): { foot: Foot; notice?: Notice } {
  throw new Error('STEP 36a: write this' + String([s, u, v].length));
}
/** A lesson, a quick check, or the short lesson after Ask something else */
export function lessonView(s: AppState, u: UiState, v: LessonView): LessonScreen {
  throw new Error('STEP 36a: write this' + String([s, u, v].length));
}
/** Ask something else: the empty box, and the question that waits for signal */
export function askView(u: UiState): PageView {
  throw new Error('STEP 36a: write this' + String([u].length));
}

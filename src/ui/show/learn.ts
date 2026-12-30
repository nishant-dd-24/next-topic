import type { AppState } from '../../app/app.ts';
import type { Correction } from '../../core/answers.ts';
import type { LessonScreen, PageView, Place } from '../blocks.ts';
import type { UiState } from '../state.ts';

/** First: say it back. Then: three ways on */
export function breakView(s: AppState, u: UiState, topic: string): LessonScreen | PageView {
  throw new Error('STEP 36b: write this' + String([s, u, topic].length));
}
export function placeOf({ lesson, n, kind }: Pick<Correction, 'lesson' | 'n' | 'kind'>): Place {
  throw new Error('STEP 36b: write this' + String([lesson, n, kind].length));
}
export function fixesView(s: AppState): PageView {
  throw new Error('STEP 36b: write this' + String([s].length));
}
/** What both models said about one answer */
export function fixView(s: AppState, place: Extract<Place, { page: 'fix' }>): PageView {
  throw new Error('STEP 36b: write this' + String([s, place].length));
}
/** The name in the settings, or the identifier for a model that is gone */
export function nameOf(s: AppState, model: string): string {
  throw new Error('STEP 36b: write this' + String([s, model].length));
}
export function quickEndView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 36b: write this' + String([s, u].length));
}
export function practiseView(u: UiState): LessonScreen | PageView {
  throw new Error('STEP 36b: write this' + String([u].length));
}
export function backOn(s: AppState, verdict: 'got it' | 'shaky'): string {
  throw new Error('STEP 36b: write this' + String([s, verdict].length));
}
export function shareView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 36b: write this' + String([s, u].length));
}
/** The title that came with it, or its first line without an address, at most 80 characters */
export function shareName(shared: AppState['shared']): string {
  throw new Error('STEP 36b: write this' + String([shared].length));
}
export function chatView(u: UiState): PageView {
  throw new Error('STEP 36b: write this' + String([u].length));
}
export function pasteView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 36b: write this' + String([s, u].length));
}

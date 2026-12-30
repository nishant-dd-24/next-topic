import type { AppState } from '../../app/app.ts';
import type { Model, TriedChecker, TriedTutor } from '../../core/types.ts';
import type { PageView } from '../blocks.ts';
import type { UiState } from '../state.ts';

export function settingsView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 37b: write this' + String([s, u].length));
}
export function lookView(u: UiState): PageView {
  throw new Error('STEP 37b: write this' + String([u].length));
}
export function passedTest(model: Model | undefined): TriedChecker | undefined {
  throw new Error('STEP 37b: write this' + String([model].length));
}
export function modelsView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 37b: write this' + String([s, u].length));
}
export function limitView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 37b: write this' + String([s, u].length));
}
export function modelView(s: AppState, name: string): PageView {
  throw new Error('STEP 37b: write this' + String([s, name].length));
}
export function tutorPassed(tried: TriedTutor): boolean {
  throw new Error('STEP 37b: write this' + String([tried].length));
}
export function testView(s: AppState, u: UiState, role: 'teach' | 'check', name: string): PageView {
  throw new Error('STEP 37b: write this' + String([s, u, role, name].length));
}
export function firstRepliesView(u: UiState, name: string): PageView {
  throw new Error('STEP 37b: write this' + String([u, name].length));
}
export function addModelView(s: AppState, u: UiState, edit: string | null): PageView {
  throw new Error('STEP 37b: write this' + String([s, u, edit].length));
}
export function serviceView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 37b: write this' + String([s, u].length));
}
export function connectionView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 37b: write this' + String([s, u].length));
}
export function keysView(s: AppState, u: UiState): PageView {
  throw new Error('STEP 37b: write this' + String([s, u].length));
}

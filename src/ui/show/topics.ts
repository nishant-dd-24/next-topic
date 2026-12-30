import type { AppState } from '../../app/app.ts';
import type { TopicPage } from '../../app/pages.ts';
import type { PageView, Row } from '../blocks.ts';
import type { UiState } from '../state.ts';

export function topicsView(s: AppState, u: UiState, list: 'mine' | 'all'): PageView {
  throw new Error('STEP 37a: write this' + String([s, u, list].length));
}
export function subjectView(s: AppState, name: string): PageView {
  throw new Error('STEP 37a: write this' + String([s, name].length));
}
export function moveView(s: AppState): PageView {
  throw new Error('STEP 37a: write this' + String([s].length));
}
export function compareView(s: AppState, u: UiState, topic: string): PageView {
  throw new Error('STEP 37a: write this' + String([s, u, topic].length));
}
/** One part of the topic page. Without a name it is only Part 7, because a name can be half the answer */
export function partRow(s: AppState, u: UiState, part: TopicPage['parts'][number], i: number): Row {
  throw new Error('STEP 37a: write this' + String([s, u, part, i].length));
}
export function topicView(s: AppState, u: UiState, id: string): PageView {
  throw new Error('STEP 37a: write this' + String([s, u, id].length));
}
export function editTopicView(s: AppState, u: UiState, id: string): PageView {
  throw new Error('STEP 37a: write this' + String([s, u, id].length));
}

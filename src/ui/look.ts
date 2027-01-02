// Theme, light, text size and the room for the keyboard. Part of the plan: never change this file.
import { THEMES } from './generated.ts';
import type { Light, Look, Theme } from './blocks.ts';

const root = document.documentElement;
const day = matchMedia('(prefers-color-scheme: light)');
const wide = matchMedia('(min-width: 900px)');

/** What is stored on this device. Charcoal by night when there is nothing yet */
export function storedLook(): { theme: Theme; light: Light } {
  let kept: unknown = null;
  try { kept = JSON.parse(localStorage.getItem('look') ?? 'null'); } catch { kept = null; }
  const { theme, light } = (typeof kept === 'object' && kept !== null ? kept : {}) as Record<string, unknown>;
  return { theme: theme === 'rosewood' || theme === 'gold' ? theme : 'charcoal', light: light === 'day' || light === 'auto' ? light : 'night' };
}
export function saveLook(theme: Theme, light: Light): void {
  localStorage.setItem('look', JSON.stringify({ theme, light }));
}
export const isDay = (light: Light): boolean => (light === 'auto' ? day.matches : light === 'day');
export const isWide = (): boolean => wide.matches;
/** Puts theme and light on the page. Every colour follows from these three */
export function paint({ theme, light }: Pick<Look, 'theme' | 'light'>): void {
  root.dataset['theme'] = theme;
  root.dataset['rule'] = String(THEMES[theme].rule);
  root.dataset['light'] = isDay(light) ? 'day' : 'night';
}
/** Android's text size, from 0.85 to 2 */
export function setTextScale(scale: number): void {
  root.style.setProperty('--text-scale', String(Math.min(2, Math.max(0.85, Number.isFinite(scale) ? scale : 1))));
}
/** The dark setting of the device or the width has changed */
export function watchLook(changed: () => void): () => void {
  day.addEventListener('change', changed);
  wide.addEventListener('change', changed);
  return () => { day.removeEventListener('change', changed); wide.removeEventListener('change', changed); };
}
/** The answer box on Now that was tapped, and how far down its page was scrolled then */
let tapped: { page: Element; box: Element; top: number } | null = null;
/** Scrolls so far that the keyboard doesn't cover the answer box on Now, and no further */
function showBox(): void {
  const box = tapped?.box ?? document.querySelector('.scroll .box');
  const page = tapped?.page ?? box?.closest('.scroll');
  if (box === null || page === null || page === undefined) return;
  const from = tapped?.top ?? page.scrollTop;
  const seen = page.getBoundingClientRect();
  const { top, bottom } = box.getBoundingClientRect();
  const moved = page.scrollTop - from;
  const to = from + Math.max(0, Math.min(bottom + moved - seen.bottom, top + moved - seen.top));
  // Without this, each answer to a scroll would be a scroll again
  if (Math.abs(page.scrollTop - to) >= 1) page.scrollTop = to;
}
/** The web view brings a field that was tapped to the middle of the page by itself, and question and box would jump. So the page goes back, until a finger moves it */
function keepStill(): () => void {
  const begin = (event: FocusEvent): void => {
    const box = event.target instanceof Element ? event.target.closest('.scroll .box') : null;
    const page = box?.closest('.scroll') ?? null;
    tapped = box === null || page === null || wide.matches ? null : { page, box, top: page.scrollTop };
  };
  const end = (): void => { tapped = null; };
  const scrolled = (): void => { if (tapped !== null) showBox(); };
  addEventListener('focusin', begin);
  addEventListener('focusout', end);
  addEventListener('touchmove', end, { passive: true });
  addEventListener('wheel', end, { passive: true });
  addEventListener('scroll', scrolled, true);
  return () => {
    removeEventListener('focusin', begin);
    removeEventListener('focusout', end);
    removeEventListener('touchmove', end);
    removeEventListener('wheel', end);
    removeEventListener('scroll', scrolled, true);
  };
}
/** On a phone the bar goes away while typing */
export function typing(on: boolean): void {
  if (on && !wide.matches) root.dataset['typing'] = '';
  else delete root.dataset['typing'];
  if (on) showBox();
}
/** Since web view 139 the keyboard covers the page, before that the page may shrink. This handles both */
export function watchKeyboard(): () => void {
  const view = window.visualViewport;
  if (view === null) return () => undefined;
  let full = innerHeight;
  const rest = keepStill();
  const measure = (): void => {
    if (view.scale > 1.01) return; // zoomed in on the laptop
    const inField = document.activeElement?.matches('textarea, input:not([type=radio])') === true;
    if (!inField) full = innerHeight; // also after turning the phone
    const covered = Math.max(0, Math.round(innerHeight - view.height - view.offsetTop));
    root.style.setProperty('--keyboard', String(covered) + 'px');
    typing(inField && (covered > 120 || full - innerHeight > 120));
  };
  const soon = (): void => { setTimeout(measure, 50); };
  view.addEventListener('resize', measure);
  addEventListener('resize', measure);
  addEventListener('focusin', measure);
  addEventListener('focusout', soon);
  return () => {
    rest();
    view.removeEventListener('resize', measure);
    removeEventListener('resize', measure);
    removeEventListener('focusin', measure);
    removeEventListener('focusout', soon);
  };
}

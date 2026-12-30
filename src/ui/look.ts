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
/** On a phone the bar goes away while typing, and in the theme with a card the card stands on the keyboard */
export function typing(on: boolean): void {
  if (on && !wide.matches) root.dataset['typing'] = '';
  else delete root.dataset['typing'];
  if (on) document.querySelector('.scroll .card')?.scrollIntoView({ block: 'end' });
}
/** Since web view 139 the keyboard covers the page, before that the page may shrink. This handles both */
export function watchKeyboard(): () => void {
  const view = window.visualViewport;
  if (view === null) return () => undefined;
  let full = innerHeight;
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
    view.removeEventListener('resize', measure);
    removeEventListener('resize', measure);
    removeEventListener('focusin', measure);
    removeEventListener('focusout', soon);
  };
}

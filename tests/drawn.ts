// Draws a page as HTML without a browser and says what is wrong with it. Part of the plan: never change this file.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { get } from '../states/index.ts';
import type { Look, View } from '../src/ui/blocks.ts';
import { Screen } from '../src/ui/screen.tsx';

export const looks: Look[] = [{ theme: 'charcoal', light: 'night', wide: false }, { theme: 'rosewood', light: 'day', wide: false }, { theme: 'rosewood', light: 'night', wide: true }, { theme: 'gold', light: 'day', wide: true }];
export const sample = (id: string, look: Look): View => { const { kb: _kb, ...one } = get(id, look); return { ...one, id, key: id }; };
export const draw = (view: View, look: Look): string => renderToStaticMarkup(createElement(Screen, { view, look, act: () => undefined }));
const count = (html: string, what: RegExp): number => (html.match(what) ?? []).length;
/** What must hold on every screen, whatever it shows */
export function wrong(view: View, look: Look): string[] {
  const html = draw(view, look);
  const [app = '', over = ''] = html.split('<div class="veil"');
  const bar = view.is === 'now' || (view.is === 'page' && view.tab !== undefined) || look.wide;
  return [
    ...(html.startsWith('<div class="app"') && app.includes('<a class="skip" href="#page">') ? [] : ['the frame is missing']),
    ...(count(app, /<main class="page( short)?" id="page" tabindex="-1">/g) === 1 ? [] : ['not one main']),
    ...(count(app, /<h1/g) === (view.over === undefined ? 1 : count(app, /<h1/g)) && count(app, /<h1/g) <= 1 ? [] : ['not one h1']),
    ...(count(app, /<nav class="tabs"/g) === (bar ? 1 : 0) ? [] : ['the bar']), ...(bar && count(app, /aria-current="page"/g) !== 1 ? ['not one page is the current one'] : []),
    ...(look.wide === (app.indexOf('<nav') >= 0 && app.indexOf('<nav') < app.indexOf('<main')) || !bar ? [] : ['the bar stands on the wrong side']),
    ...(count(app, /data-ui="main"/g) <= 1 && count(over, /data-ui="main"/g) <= 1 ? [] : ['two main buttons']),
    ...((over !== '') === (view.over !== undefined) && app.includes(' inert=""') === (view.over !== undefined) ? [] : ['the sheet']),
    ...(count(app, /<div class="toast"/g) === (view.toast === undefined ? 0 : 1) ? [] : ['the message']),
    ...(count(app, /data-ui="answer"/g) <= 1 ? [] : ['two answer boxes']), ...(count(app, /<form/g) === 0 ? [] : ['a form']),
  ];
}

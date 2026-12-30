// Writes src/ui/generated.ts from copy/strings.json, copy/plan.json (the few texts that the design doesn't have), tokens/icons.json and tokens/themes.json.
//   node tools/ui/texts.mjs            writes it
//   node tools/ui/texts.mjs --check    says whether it is up to date
import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
const flat = (node, path = '') => Object.entries(node).flatMap(([key, value]) => (typeof value === 'string' ? [[path + key, value]] : flat(value, path + key + '.')));
const quote = (text) => "'" + text.replaceAll('\\', '\\\\').replaceAll("'", "\\'").replaceAll('\n', '\\n') + "'";

const texts = [...flat(read('copy/strings.json')), ...flat(read('copy/plan.json'))].filter(([id]) => !id.startsWith('android.'));
if (new Set(texts.map(([id]) => id)).size !== texts.length) throw new Error('A text stands there twice');
const icons = Object.entries(read('tokens/icons.json')).filter(([, value]) => Array.isArray(value) || typeof value === 'string');
const themes = Object.entries(read('tokens/themes.json').themes);
if (texts.length < 400 || icons.length < 12 || themes.length !== 3) throw new Error('A source file is not what it should be: ' + [texts.length, icons.length, themes.length].join(' '));
const lines = [
  '// Written by tools/ui/texts.mjs from copy/strings.json, copy/plan.json, tokens/icons.json and tokens/themes.json. Never change it by hand.',
  'export const TEXTS = {',
  ...texts.map(([id, text]) => `  ${quote(id)}: ${quote(text)},`),
  '} as const;',
  '/** Paths on a field of 24 by 24. A path that begins with ! is filled, all others are lines */',
  'export const ICONS = {',
  ...icons.map(([name, paths]) => `  ${/^\w+$/.test(name) ? name : quote(name)}: [${[paths].flat().map(quote).join(', ')}],`),
  '} as const;',
  'export const THEMES = {',
  ...themes.map(([id, theme]) => `  ${id}: { name: ${quote(theme.name)}, about: ${quote(theme.about)}, layout: ${quote(theme.layout)}, rule: ${String(theme.shape.rule)} },`),
  '} as const;',
  '',
].join('\n');
if (process.argv.includes('--check')) {
  const now = readFileSync('src/ui/generated.ts', 'utf8');
  if (now !== lines) { console.error('src/ui/generated.ts is out of date. Run: node tools/ui/texts.mjs'); process.exit(1); }
  console.log('src/ui/generated.ts: ok, ' + String(texts.length) + ' texts');
} else {
  writeFileSync('src/ui/generated.ts', lines);
  console.log('src/ui/generated.ts written, ' + String(texts.length) + ' texts');
}

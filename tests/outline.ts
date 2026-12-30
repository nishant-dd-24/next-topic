// Writes a page as plain lines, so that two pages can be compared line by line and read by eye. Part of the plan: never change this file.
// Nothing is left out: every field of the page stands there. Of a text over 400 characters only the beginning and the length. "->" is what a tap does. Grey buttons say off.
import type { View } from '../src/ui/blocks.ts';

const short = (text: string): string => (text.length <= 400 ? text : text.slice(0, 40) + '... ' + String(text.length) + ' characters');
const quote = (value: unknown): string => (typeof value === 'string' ? '"' + short(value).replaceAll('\n', '\\n') + '"' : String(value));
/** What a tap does, on one line: open lesson topic="a.one" how="lesson" */
function tap(go: Record<string, unknown>): string {
  const { do: what, ...rest } = go;
  const said = Object.entries(rest).map(([name, value]) => name + '=' + (typeof value === 'object' && value !== null ? '(' + Object.entries(value).map(([key, one]) => key + '=' + quote(one)).join(' ') + ')' : quote(value)));
  return [String(what), ...said].join(' ');
}
const plain = (value: unknown): boolean => typeof value !== 'object' || value === null;
function lines(node: unknown, depth: number, name: string): string[] {
  const pad = '  '.repeat(depth);
  const label = name === '' ? '' : name + ': ';
  if (plain(node)) return [pad + label + quote(node)];
  if (Array.isArray(node)) {
    if (node.length === 0) return [pad + label + 'nothing'];
    if (node.every(plain)) return [pad + label + node.map(quote).join(' | ')];
    if (node.every((one) => Array.isArray(one) && one.every(plain))) return [...(name === '' ? [] : [pad + name + ':']), ...node.map((one) => pad + '  ' + (one as unknown[]).map(quote).join(' = '))];
    return [...(name === '' ? [] : [pad + name + ':']), ...node.flatMap((one) => lines(one, depth + (name === '' ? 0 : 1), ''))];
  }
  const { is, go, ...rest } = node as Record<string, unknown>;
  const words = Object.entries(rest).filter(([, value]) => plain(value)).map(([key, value]) => key + '=' + quote(value));
  const first = [...(is === undefined ? [] : [quote(is).slice(1, -1)]), ...words, ...(go === undefined ? [] : ['-> ' + tap(go as Record<string, unknown>)])].join(' ');
  const inside = Object.entries(rest).filter(([, value]) => !plain(value)).flatMap(([key, value]) => (typeof value === 'object' && value !== null && 'do' in value ? [pad + '  ' + key + ': -> ' + tap(value as Record<string, unknown>)] : lines(value, depth + 1, key)));
  return [pad + label + first, ...inside];
}
export const outline = (view: View): string => lines(view, 0, '').join('\n') + '\n';

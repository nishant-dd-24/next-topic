import { TEXTS } from './generated.ts';

export type TextId = keyof typeof TEXTS;
/** The names in braces of a text: "Due since {day}" gives day */
type Holes<S> = S extends `${string}{${infer Name}}${infer Rest}` ? Name | Holes<Rest> : never;
type Fill<K extends TextId> = [Holes<(typeof TEXTS)[K]>] extends [never] ? [] : [Record<Holes<(typeof TEXTS)[K]>, string | number>];

/** The text with this identifier. A wrong identifier or a missing value is an error of the type check, not of the running app */
export function t<K extends TextId>(id: K, ...fill: Fill<K>): string {
  const values: Readonly<Record<string, string | number>> = fill[0] ?? {};
  return TEXTS[id].replace(/\{(\w+)\}/g, (hole, name: string) => String(values[name] ?? hole));
}

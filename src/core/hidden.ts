import { words } from './text.ts';

const SUFFIXES = ['', 's', 'es', 'ed', 'd', 'ing', 'ly'] as const;
const DOUBLED_ENDINGS = 'bdglmnprt';

function singularStems(stem: string): string[] {
  if (stem.endsWith('ss') || stem.length <= 3) {
    return [stem];
  }
  if (
    stem.endsWith('sses') ||
    stem.endsWith('xes') ||
    stem.endsWith('zes') ||
    stem.endsWith('ches') ||
    stem.endsWith('shes')
  ) {
    return [stem.slice(0, -1), stem.slice(0, -2)];
  }
  if (stem.endsWith('s')) {
    return [stem.slice(0, -1)];
  }
  return [stem];
}

function buildForms(stems: readonly string[]): { forms: Set<string>; maxLen: number } {
  const forms = new Set<string>();
  let maxStemLen = 0;
  for (const stem of stems) {
    if (stem.length > maxStemLen) maxStemLen = stem.length;
    for (const suffix of SUFFIXES) {
      forms.add(stem + suffix);
    }
    if (stem.endsWith('e')) {
      forms.add(stem.slice(0, -1) + 'ing');
    }
    const last = stem[stem.length - 1];
    if (last !== undefined && DOUBLED_ENDINGS.includes(last)) {
      forms.add(stem + last + 'ed');
      forms.add(stem + last + 'ing');
    }
  }
  return { forms, maxLen: maxStemLen + 4 };
}

function standsIn(wordList: readonly string[], forms: ReadonlySet<string>, maxLen: number): boolean {
  for (let i = 0; i < wordList.length; i++) {
    let joined = '';
    for (let j = i; j < wordList.length; j++) {
      const w = wordList[j];
      if (w === undefined) break;
      joined += w;
      if (joined.length > maxLen) break;
      if (forms.has(joined)) return true;
    }
  }
  return false;
}

/** The first entry of hide that stands in reply and that the person hasn't used, or null. */
export function findHidden(reply: string, hide: readonly string[], saidByThem: readonly string[]): string | null {
  const replyWords = words(reply);
  const saidWords = saidByThem.map((text) => words(text));
  for (const entry of hide) {
    const joined = words(entry).join('');
    if (joined.length === 0) continue;
    const stems = singularStems(joined);
    const { forms, maxLen } = buildForms(stems);
    if (!standsIn(replyWords, forms, maxLen)) continue;
    if (saidWords.some((sw) => standsIn(sw, forms, maxLen))) continue;
    return entry;
  }
  return null;
}

import { undoneCodes } from './list.ts';
import type { Code, Entry } from './types.ts';

/** The servers of services.txt. They have their own keys and their own rules, so nobody adds them a second time */
export const BUILT_IN_HOSTS: ReadonlySet<string> = new Set([
  'api.github.com',
  'openrouter.ai',
  'generativelanguage.googleapis.com',
  'api.meta.ai',
]);
const MAX_ADDRESS = 300;

/** A service that the person added: anything that speaks like OpenAI */
export interface OwnService {
  /** The code of the change that added it. It is the name that models call it by, and never one of services.txt: those have letters that no code has */
  code: Code;
  title: string;
  /** Exactly as the key is bound to it. null: a wish of an older version, or nothing that could be called */
  address: `https://${string}` | null;
}
/** Why an address can't be used */
export type BadAddress = 'not https' | 'with more' | 'built in';

/** The one way to write an address, or why it isn't one. Nothing else is ever called, shown or bound to a key. */
export function readAddress(raw: string): { address: `https://${string}` } | { bad: BadAddress } {
  const text = raw.trim();
  if (!/^https:\/\/[^/\\]/i.test(text) || /[\s\\]/.test(text) || !URL.canParse(text)) return { bad: 'not https' };
  const url = new URL(text);
  if (url.protocol !== 'https:' || url.hostname === '') return { bad: 'not https' };
  // An empty user name, query or fragment leaves no trace in the URL, but its sign stands in the text
  if (url.username !== '' || url.password !== '' || /[?#@]/.test(text)) return { bad: 'with more' };
  if (BUILT_IN_HOSTS.has(url.hostname.replace(/\.$/, ''))) return { bad: 'built in' };
  const path = url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '').replace(/\/+$/, '');
  const address = `https://${url.host}${path}` as const;
  return address.length > MAX_ADDRESS ? { bad: 'not https' } : { address };
}

/** The services that were added and not taken back, oldest first. The same address counts once, as it was added last. */
export function ownServices(entries: readonly Entry[]): OwnService[] {
  const undone = undoneCodes(entries);
  const found = entries.flatMap(({ file }) =>
    file.kind === 'change' && file.do === 'service' && !undone.has(file.code) ? [file] : [],
  );
  found.sort((a, b) => (a.at === b.at ? (a.code < b.code ? -1 : 1) : Date.parse(a.at) - Date.parse(b.at)));
  const list = found.map(({ code, title, address }): OwnService => {
    const read = readAddress(address);
    // What lies in a file has to be written the one way already, or the key would be bound to other words than are called
    return { code, title, address: 'address' in read && read.address === address ? read.address : null };
  });
  return list.filter((one, i) => one.address === null || !list.slice(i + 1).some((later) => later.address === one.address));
}

/** Addresses that were taken back and aren't called any more: a key for one of them has no use */
export function goneAddresses(entries: readonly Entry[]): `https://${string}`[] {
  const now = new Set(ownServices(entries).map((one) => one.address));
  const undone = undoneCodes(entries);
  const gone = entries.flatMap(({ file }) => {
    if (file.kind !== 'change' || file.do !== 'service' || !undone.has(file.code)) return [];
    const read = readAddress(file.address);
    return 'address' in read && !now.has(read.address) ? [read.address] : [];
  });
  return [...new Set(gone)];
}

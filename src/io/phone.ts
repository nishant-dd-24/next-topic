// Everything the page asks of Android, and what the laptop does instead. Part of the plan: never change this file.
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { AppError } from '../core/errors.ts';
import type { ErrorCode } from '../core/errors.ts';

export type BuiltInKey = 'github' | 'openrouter' | 'google' | 'meta';
/** The key of an added service lies under the exact address it was entered for, so no other address can ever get it */
export type KeyName = BuiltInKey | `https://${string}`;
export type KeyState = { state: 'none' } | { state: 'ok'; value: string } | { state: 'unreadable' };
export type Launch =
  | { kind: 'none' | 'carry-on' | 'ask' }
  | { kind: 'share'; text: string; title: string; cut: boolean };

/** The Java class PhonePlugin. Names and shapes must stay the same on both sides. */
interface PhonePlugin {
  keyPut: (o: { name: KeyName; value: string }) => Promise<void>;
  keyGet: (o: { name: KeyName }) => Promise<KeyState>;
  keyRemove: (o: { name: KeyName }) => Promise<void>;
  unsentPut: (o: { name: string; text: string }) => Promise<void>;
  unsentGet: (o: { name: string }) => Promise<{ text: string }>;
  unsentRemove: (o: { name: string }) => Promise<void>;
  unsentNames: () => Promise<{ names: string[] }>;
  takeLaunch: () => Promise<Launch>;
  clipboardRead: () => Promise<{ text: string; cut: boolean }>;
  clipboardWrite: (o: { text: string }) => Promise<void>;
  clipboardClear: () => Promise<void>;
  speak: (o: { text: string }) => Promise<void>;
  stopSpeaking: () => Promise<void>;
  secureScreen: (o: { on: boolean }) => Promise<void>;
  /** Theme and light for the opening screen, the ground behind the page and the signs in the bars */
  setLook: (o: { theme: string; light: string }) => Promise<void>;
  /** Keeps the screen on, or lets it go dark again */
  keepAwake: (o: { on: boolean }) => Promise<void>;
  /** fontScale: Android's text size, 1 is normal */
  info: () => Promise<{ webView: string; freeBytes: number; fontScale: number }>;
  addListener: (event: 'launch' | 'speechEnd', listener: () => void) => Promise<PluginListenerHandle>;
}
/** What the rest of the app may use. null on the laptop. */
export type Phone = PhonePlugin;
const CODES: Record<string, ErrorCode> = {
  PHONE_KEY_WRITE: 'KEY_WRITE',
  PHONE_FILE_WRITE: 'SECOND_COPY',
  PHONE_FILE_READ: 'SECOND_COPY',
  PHONE_NO_VOICE: 'PHONE_NO_VOICE',
};
export function phoneError(error: unknown): AppError {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  return new AppError(CODES[code] ?? 'PHONE_CALL', code);
}
export function devicePhone(): Phone | null {
  return Capacitor.isNativePlatform() ? registerPlugin<PhonePlugin>('Phone') : null;
}

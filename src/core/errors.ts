// Every way something can go wrong, with the text the person reads. Part of the plan: never change this file.
// Rule: code throws AppError with one of these codes. Nothing else is thrown on purpose, and nothing is swallowed.

export const ERRORS = {
  STORE_FULL: "This answer isn't saved. The storage is full.",
  STORE_BROKEN: "This answer isn't saved. The storage didn't confirm it.",
  STORE_BLOCKED: 'Next Topic is open in another window. Close it there, or tap Use here.',
  SECOND_COPY: "This answer isn't saved. The phone couldn't write its second copy.",
  FILE_BROKEN: "This file can't be read.",
  FILE_NEWER: 'This file comes from a newer version of the app. Update this device to see it.',
  FILE_FUTURE: 'This file is dated in the future. It counts from that day on.',
  FILE_FOREIGN: "This file doesn't belong here.",
  KEYS_UNREADABLE: 'Android can no longer open your keys. Enter your keys again. Your lessons are safe.',
  KEY_WRITE: "The key couldn't be saved.",
  TOKEN_KIND: 'This is the wrong kind of token. Make a fine-grained one for one repository. It starts with github_pat_.',
  TOKEN_REFUSED: 'GitHub refused the token.',
  TOKEN_READ_ONLY: 'This token may read but not write. It needs the permission Contents, read and write.',
  REPO_WRONG: "This repository isn't set up for Next Topic.",
  OFFLINE: 'No signal. It is sent later.',
  GITHUB_BUSY: 'GitHub asks to wait a while. It is sent later.',
  GITHUB_DOWN: "GitHub doesn't answer. It is sent later.",
  GITHUB_ODD: 'GitHub answered in a way this version does not know. Nothing was changed.',
  SYNC_RACE: 'The other device was faster five times. It is sent at the next opening.',
  SYNC_LOST_FILES: 'Stopped: the new state would have lost files. Nothing was changed.',
  AI_KEY: 'Key refused',
  AI_CREDIT: "Your credit or the key's limit is used up",
  AI_REFUSED: "This model isn't allowed to answer that",
  AI_BUSY: 'Too many requests for a moment',
  AI_DAY_USED: 'The free replies for today are used up',
  AI_NO_MODEL: 'No longer offered',
  AI_LEVEL: "This thinking level isn't offered",
  AI_DOWN: "The service doesn't answer",
  AI_TIMEOUT: 'No reply after 90 seconds',
  AI_CUT_OFF: 'The reply was cut off',
  AI_EMPTY: 'The reply was empty',
  AI_ADDRESS: "This address isn't one of the app's or yours",
  AI_BLOCKED: 'The service refuses calls from an app',
  AI_FIELD: "The service didn't accept a field of the request",
  AI_CHARGED: 'Marked free, but it charged',
  LIMIT_REACHED: "This month's limit is used",
  NO_MODEL_LEFT: 'No tutor can answer right now',
  ANSWER_LONG: 'An answer can have up to 2,000 characters.',
  NOTES_NONE: 'No notes found in this text.',
  DRAFT_BAD: 'The draft was thrown away because it broke a rule.',
  LOOK_BAD: 'The second look came back without all its lines.',
  PHONE_NO_VOICE: 'There is no English voice on this phone.',
  PHONE_CALL: "The phone part of the app didn't answer.",
  BUG: 'Something in the app went wrong. Nothing you wrote is lost.',
} as const;

export type ErrorCode = keyof typeof ERRORS;

export class AppError extends Error {
  readonly code: ErrorCode;
  /** For Settings and the tests. Never holds a key, an answer, a question or the raw text of a service. */
  readonly detail: string;

  constructor(code: ErrorCode, detail = '') {
    super(code);
    this.name = 'AppError';
    this.code = code;
    this.detail = detail;
  }
}

/** Use in every catch that doesn't handle one special code itself. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError('BUG', error instanceof Error ? error.name : typeof error);
}

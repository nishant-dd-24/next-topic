import type { ErrorCode } from '../core/errors.ts';
import type { TextId } from './t.ts';
import { t } from './t.ts';

const TABLE: Partial<Record<ErrorCode, TextId>> = {
  STORE_FULL: 'error.E-SAVE', STORE_BROKEN: 'error.E-SAVE', SECOND_COPY: 'error.E-SAVE',
  AI_CUT_OFF: 'error.E-REPLY-CUT', AI_EMPTY: 'error.E-REPLY-CUT', AI_TIMEOUT: 'error.E-REPLY-LATE',
  AI_KEY: 'error.E-KEY', AI_CREDIT: 'error.E-CREDIT', AI_REFUSED: 'error.E-CONTENT', AI_BUSY: 'error.E-BUSY', AI_DAY_USED: 'error.E-BUSY', AI_NO_MODEL: 'error.E-GONE', AI_DOWN: 'error.E-DOWN', AI_BLOCKED: 'error.E-DOWN', AI_FIELD: 'error.E-CONTENT',
  TOKEN_REFUSED: 'connect.refused', TOKEN_READ_ONLY: 'connect.refused', TOKEN_KIND: 'connect.wrongKind', REPO_WRONG: 'connect.refused',
  KEYS_UNREADABLE: 'notice.keys', OFFLINE: 'notice.offline', FILE_BROKEN: 'error.E-FILE', FILE_FOREIGN: 'error.E-FILE', FILE_NEWER: 'error.E-NEWER', NOTES_NONE: 'chat.none', STORE_BLOCKED: 'connect.hereWhy', PHONE_NO_VOICE: 'more.noVoice',
};
/** The sentence for an error. A code without a sentence of its own shows the code */
export function errorText(code: ErrorCode): string {
  const id = TABLE[code];
  return id === undefined ? t('error.E-UNKNOWN', { code }) : t(id as 'error.E-SAVE');
}

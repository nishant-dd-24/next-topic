export const MAX_ANSWER = 2000;
/** What is read of a paste or a share: some weeks of notes */
export const MAX_PASTE = 100_000;
/** What a file holds of one block of notes */
export const MAX_BLOCK = 20_000;

/** Makes text from outside harmless and even. Every text from a model, a file, the clipboard or a share goes through it. */
export function cleanText(raw: string): string {
  throw new Error('STEP 05: write this' + raw);
}
/** One token for every three bytes, rounded up. */
export function countTokens(text: string): number {
  throw new Error('STEP 05: write this' + text);
}
export function firstSentence(text: string): string {
  throw new Error('STEP 05: write this' + text);
}
/** Takes the last sentence off a text, if it is a question. question: null when the text doesn't end with a question mark. */
export function splitQuestion(text: string): { before: string; question: string | null } {
  throw new Error('STEP 05: write this' + text);
}
/** The first words that a reply quotes in double quotation marks and that stand in the answer, as the answer writes them. Or null. */
export function quotedFrom(reply: string, answer: string): string | null {
  throw new Error('STEP 05: write this' + reply + answer);
}
/** Same words, whatever the capitals, signs and spaces. */
export function sameText(a: string, b: string): boolean {
  throw new Error('STEP 05: write this' + a + b);
}

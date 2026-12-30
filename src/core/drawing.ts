export interface Drawing {
  boxes: string[];
  /** Index of the box it starts at, index of the box it points to */
  arrows: [from: number, to: number][];
}
/** "parent -> page; child -> page". Anything that isn't exactly this form gives null, never an error. */
export function readDrawing(line: string): Drawing | null {
  throw new Error('STEP 08: write this' + line);
}

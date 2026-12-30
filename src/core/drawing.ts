export interface Drawing {
  boxes: string[];
  /** Index of the box it starts at, index of the box it points to */
  arrows: [from: number, to: number][];
}

const MAX_BOXES = 6;
const MAX_NAME_LENGTH = 20;

function validBoxName(name: string): boolean {
  return name.length >= 1 && name.length <= MAX_NAME_LENGTH && !/[<>&]/.test(name);
}

/** "parent -> page; child -> page". Anything that isn't exactly this form gives null, never an error. */
export function readDrawing(line: string): Drawing | null {
  const pieces = line
    .split(';')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  if (pieces.length === 0) return null;

  const boxes: string[] = [];
  const indexByName = new Map<string, number>();
  const arrows: [from: number, to: number][] = [];
  const seenArrows = new Set<string>();

  for (const piece of pieces) {
    const parts = piece.split(/->|→/);
    if (parts.length !== 2) return null;
    const fromName = (parts[0] ?? '').trim();
    const toName = (parts[1] ?? '').trim();
    if (!validBoxName(fromName) || !validBoxName(toName)) return null;
    if (fromName === toName) return null;

    let fromIdx = indexByName.get(fromName);
    if (fromIdx === undefined) {
      if (boxes.length >= MAX_BOXES) return null;
      fromIdx = boxes.length;
      boxes.push(fromName);
      indexByName.set(fromName, fromIdx);
    }

    let toIdx = indexByName.get(toName);
    if (toIdx === undefined) {
      if (boxes.length >= MAX_BOXES) return null;
      toIdx = boxes.length;
      boxes.push(toName);
      indexByName.set(toName, toIdx);
    }

    const key = `${String(fromIdx)}:${String(toIdx)}`;
    if (seenArrows.has(key)) return null;
    seenArrows.add(key);
    arrows.push([fromIdx, toIdx]);
  }

  return { boxes, arrows };
}

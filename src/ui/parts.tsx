import type { ReactNode } from 'react';
import type { Act, Action, Block, Box, Button, Foot, GroupRow, IconName, Look, Marks, Notice, Said, Sheet, Toast, Top, Turn } from './blocks.ts';

export interface Can { act: (what: Act) => void }
type Do = Can['act'];
export function Icon({ name, small = false }: { name: IconName; small?: boolean }): ReactNode {
  throw new Error('STEP 33: write this' + String([name, small].length));
}
export function Parts({ marks }: { marks: Marks }): ReactNode {
  throw new Error('STEP 33: write this' + String([marks].length));
}
export function Btn({ of, act }: { of: Button; act: Do }): ReactNode {
  throw new Error('STEP 33: write this' + String([of, act].length));
}
export function ActLink({ of, act }: { of: Action; act: Do }): ReactNode {
  throw new Error('STEP 33: write this' + String([of, act].length));
}
export function Round({ name, label, onClick }: { name: IconName; label: string; onClick: () => void }): ReactNode {
  throw new Error('STEP 33: write this' + String([name, label, onClick].length));
}
export function Header({ top, act }: { top: Top; act: Do }): ReactNode {
  throw new Error('STEP 33: write this' + String([top, act].length));
}
export function Row({ row, act }: { row: GroupRow; act: Do }): ReactNode {
  throw new Error('STEP 33: write this' + String([row, act].length));
}
export function Drawing({ pairs }: { pairs: [string, string][] }): ReactNode {
  throw new Error('STEP 33: write this' + String([pairs].length));
}
export function Past({ turns, act, push = false }: { turns: (Turn | Said)[]; act: Do; push?: boolean }): ReactNode {
  throw new Error('STEP 33: write this' + String([turns, act, push].length));
}
export function Ask({ q, next = false, kind, code }: { q: string; next?: boolean; kind?: string | undefined; code?: string | undefined }): ReactNode {
  throw new Error('STEP 33: write this' + String([q, next, kind, code].length));
}
export function AnswerBox({ of, free, act, focus = false }: { of: Box; free: boolean; act: Do; focus?: boolean }): ReactNode {
  throw new Error('STEP 33: write this' + String([of, free, act, focus].length));
}
export function Choices({ kids, act }: { kids: (Button | Action)[]; act: Do }): ReactNode {
  throw new Error('STEP 33: write this' + String([kids, act].length));
}
/** What stands at the bottom, without the room around it */
export function Low({ foot, free, act, focus = false }: { foot: Exclude<Foot, { is: 'find' }>; free: boolean; act: Do; focus?: boolean }): ReactNode {
  throw new Error('STEP 33: write this' + String([foot, free, act, focus].length));
}
export function Find({ foot, act, children }: { foot: Extract<Foot, { is: 'find' }>; act: Do; children?: ReactNode }): ReactNode {
  throw new Error('STEP 33: write this' + String([foot, act, children].length));
}
export function Note({ of, act }: { of: Notice; act: Do }): ReactNode {
  throw new Error('STEP 33: write this' + String([of, act].length));
}
export function Message({ of, act }: { of: Toast; act: Do }): ReactNode {
  throw new Error('STEP 33: write this' + String([of, act].length));
}
export function Section({ text }: { text: string }): ReactNode {
  throw new Error('STEP 33: write this' + String([text].length));
}
export function Blocks({ kids, act, look }: { kids: Block[]; act: Do; look: Look }): ReactNode {
  throw new Error('STEP 33: write this' + String([kids, act, look].length));
}
export function OneBlock({ of, act, look }: { of: Block; act: Do; look: Look }): ReactNode {
  throw new Error('STEP 33: write this' + String([of, act, look].length));
}
/** Takes the focus, keeps it, and gives it back */
export function SheetView({ of, act, look }: { of: Sheet; act: Do; look: Look }): ReactNode {
  throw new Error('STEP 33: write this' + String([of, act, look].length));
}

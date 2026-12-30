import type { ReactNode } from 'react';
import type { Act, Look, View } from './blocks.ts';

type Do = (what: Act) => void;
interface Shown<V> { view: V; look: Look; act: Do }
export function Screen({ view, look, act }: Shown<View>): ReactNode {
  throw new Error('STEP 34: write this' + String([view, look, act].length));
}

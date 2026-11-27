// Isolate render mode: draw one declared layer alone, so a check can tell whether THAT layer moves.
//
// A render whose input props carry `isolate: "<layer id>"` hides every element except the layer declared
// with `motion={{id, role, reason}}` under that id, and freezes everything that moves without a reason:
// line boil, blink, idle bob and breathing, the arm wiggle of the wave and up poses, the Heart beat,
// LiveMascot's hair sway and eye drift, parallax, Float, and the cameras of src/draw/motion.tsx (the scene
// drift of Video.tsx freezes on the same flag). Other loops drawn inside props still count. Normal renders never set the prop: nothing changes.
import React from 'react';
import {getInputProps} from 'remotion';

/** Who a moving layer is for the audience. Text, shadows and cameras are never principal motion. */
export type MotionRole = 'actor' | 'prop' | 'information';
/** The declaration that earns a layer principal-motion credit. `id` is unique in the video. */
export type MotionDecl = {id: string; role: MotionRole; reason: string};

const readIsolate = (): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    const p = getInputProps() as {isolate?: unknown};
    return typeof p?.isolate === 'string' && p.isolate ? p.isolate : null;
  } catch {
    return null;
  }
};

/** The isolated layer id of this render, or null for a normal render. */
export const ISOLATE_ID: string | null = readIsolate();
/** True in an isolate render: idle loops, boil and cameras freeze. */
export const ISOLATING = ISOLATE_ID !== null;

/** In an isolate render, idle loops read frame 0; otherwise the frame itself. */
export const idleFrame = (f: number): number => (ISOLATING ? 0 : f);

const ATTR = 'data-inkframe-iso';
/** The style that hides everything outside the isolated layer (rendered once by Video.tsx). */
export const IsolateStyle: React.FC = () =>
  ISOLATING ? (
    <style>{`* { visibility: hidden !important; } [${ATTR}], [${ATTR}] * { visibility: visible !important; } html, body { background: transparent !important; }`}</style>
  ) : null;

/**
 * A layer that declares its motion: `<Act motion={{id: 'ball', role: 'prop', reason: 'it falls on the word drop'}}>`.
 * Only declared layers earn principal-motion credit (tools/motion/principal.py). In a normal render it
 * draws its children unchanged; in an isolate render of its id it is the only thing visible.
 */
export const Act: React.FC<{motion?: MotionDecl; children: React.ReactNode}> = ({motion, children}) => {
  if (!ISOLATING || !motion || motion.id !== ISOLATE_ID) return <>{children}</>;
  return (
    <g {...{[ATTR]: '1'}}>
      <IsolateStyle />
      {children}
    </g>
  );
};

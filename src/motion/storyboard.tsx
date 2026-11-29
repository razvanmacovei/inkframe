// StoryboardCam: a shot that films itself (a scene with `drift: false`) applies its beat's storyboard
// camera and shot size with the engine's own mapping (src/storyboard.ts storyboardMoves, docs/storyboard.md).
//
//   const Shot: Sh = () => (
//     <StoryboardCam subject={[1200, 300, 1600, 760]} subjects={{clock: [1300, 380, 1500, 600]}}>...</StoryboardCam>
//   );
//
// The rule against double camera moves: in a scene that drifts, the composition films the storyboard
// camera at the scene camera (every layer: background, stage and shots), and StoryboardCam draws its
// children unmoved. In a scene with `drift: false` the composition leaves the camera to the shots, and
// StoryboardCam films it. A shot that runs its own ShotCam or Camera does not use StoryboardCam and its
// beat plans no storyboard camera (or plans `static`).
import React, {useContext} from 'react';
import {useCurrentFrame, useVideoConfig} from 'remotion';
import {BeatCtx, StoryboardCtx} from '../draw/stage';
import {frameOn, shotCam, type Box, type CamPose} from './shot';
import {ISOLATING} from './isolate';
import {storyboardMoves} from '../storyboard';

export const StoryboardCam: React.FC<{
  /** The world box of the beat's subject: with a storyboard `shot` size, the start framing is frameOn(subject, size). */
  subject?: Box;
  /** Named world boxes a `zoom-detail` can land on (camera.on); layout zone names always work. */
  subjects?: Record<string, Box>;
  /** The world the camera may show (default: the frame). */
  bounds?: Box;
  children: React.ReactNode;
}> = ({subject, subjects, bounds, children}) => {
  const f = useCurrentFrame();
  const {width, height, fps} = useVideoConfig();
  const {board, short, filmed} = useContext(StoryboardCtx);
  const {d} = useContext(BeatCtx);
  const sized = !!(subject && board?.shot);
  if (!board || filmed || (!board.camera && !sized)) return <>{children}</>;
  const view: [number, number] = [width, height];
  const world: Box = bounds ?? [0, 0, width, height];
  const start: CamPose = sized ? frameOn(subject!, board.shot!, {view}) : {x: width / 2, y: height / 2, z: 1};
  // an isolate render freezes cameras at their start framing
  const moves = ISOLATING ? [] : storyboardMoves([{board, at: 0, len: Number.isFinite(d) ? d : 90}], {view, start, bounds: world, subjects, short, fps}) ?? [];
  const p = shotCam(f, start, moves, view, world);
  return <g transform={`translate(${width / 2},${height / 2}) scale(${p.z}) translate(${-p.x},${-p.y})`}>{children}</g>;
};

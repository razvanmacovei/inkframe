import React from 'react';
import {Composition, Still} from 'remotion';
// Shorts have no shots/thumbnails.tsx: the bundler and typecheck then resolve this import to src/noThumbnails.tsx.
import {Thumb1, Thumb2, Thumb3} from '@video/shots/thumbnails';
import script from '@video/script.json';
import {FPS, H, MainVideo, TL, W} from './Video';
import {withMascotStyle} from './mascot';
import {loadFonts} from './theme';

loadFonts();

// the thumbnails draw the video's mascot too: its script.json "mascot" props reach them
const MASCOT = (script as {mascot?: unknown}).mascot;
const T1 = withMascotStyle(Thumb1, MASCOT);
const T2 = withMascotStyle(Thumb2, MASCOT);
const T3 = withMascotStyle(Thumb3, MASCOT);

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Main" component={MainVideo} durationInFrames={Math.ceil(TL.total * FPS)} fps={FPS} width={W} height={H} />
    <Still id="Thumb1" component={T1} width={1280} height={720} />
    <Still id="Thumb2" component={T2} width={1280} height={720} />
    <Still id="Thumb3" component={T3} width={1280} height={720} />
  </>
);

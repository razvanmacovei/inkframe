import React from 'react';
import {Composition, Still} from 'remotion';
// Shorts have no shots/thumbnails.tsx: the bundler and typecheck then resolve this import to src/noThumbnails.tsx.
import {Thumb1, Thumb2, Thumb3} from '@video/shots/thumbnails';
import {FPS, H, MainVideo, TL, W} from './Video';
import {loadFonts} from './theme';

loadFonts();

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Main" component={MainVideo} durationInFrames={Math.ceil(TL.total * FPS)} fps={FPS} width={W} height={H} />
    <Still id="Thumb1" component={Thumb1} width={1280} height={720} />
    <Still id="Thumb2" component={Thumb2} width={1280} height={720} />
    <Still id="Thumb3" component={Thumb3} width={1280} height={720} />
  </>
);

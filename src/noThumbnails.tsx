// Stand-in for @video/shots/thumbnails when a video folder has none (vertical Shorts).
// src/webpack-aliases.mjs and the video typecheck resolve the import here in that case.
import React from 'react';

const None: React.FC = () => null;
export const Thumb1 = None;
export const Thumb2 = None;
export const Thumb3 = None;

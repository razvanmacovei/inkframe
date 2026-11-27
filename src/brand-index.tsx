// Entry point of `inkframe brand` (cli/brand.ts): the channel identity drawn by the theme, no video
// needed. Each still is the first theme layer's export (project, base theme, default; src/slots.tsx):
//   Avatar     800x800, shown round down to 24 px
//   Banner     2560x1440, only the centered 1546x423 safe area shows on every device
//   Watermark  150x150 on a transparent background
// The bundle gets the project theme and the base theme (--theme, or the project's default profile)
// through the usual aliases (src/webpack-aliases.mjs).
import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {Mascot, themeExport, themeProps, Wordmark} from './slots';
import {loadFonts} from './theme';
import type {BrandParts, BrandProps} from './types';

loadFonts();

export const BRAND_STILLS = {
  Avatar: {width: 800, height: 800, safe: [0, 0, 800, 800]},
  Banner: {width: 2560, height: 1440, safe: [507, 508, 1546, 423]},
  Watermark: {width: 150, height: 150, safe: [0, 0, 150, 150]},
} as const;

const parts = (): BrandParts => ({Mascot, Wordmark, Backdrop: themeProps().Backdrop as BrandParts['Backdrop']});

const still = (name: keyof typeof BRAND_STILLS): React.FC => {
  const S = BRAND_STILLS[name];
  const C: React.FC = () => {
    const Draw = themeExport<React.FC<BrandProps>>(name);
    return Draw ? <Draw w={S.width} h={S.height} safe={[...S.safe] as BrandProps['safe']} parts={parts()} /> : null;
  };
  C.displayName = `Brand${name}`;
  return C;
};

const NAMES = Object.keys(BRAND_STILLS) as (keyof typeof BRAND_STILLS)[];
const COMPONENTS = Object.fromEntries(NAMES.map((n) => [n, still(n)])) as Record<keyof typeof BRAND_STILLS, React.FC>;

const BrandRoot: React.FC = () => (
  <>
    {NAMES.map((name) => (
      <Composition key={name} id={name} component={COMPONENTS[name]} durationInFrames={1} fps={30} width={BRAND_STILLS[name].width} height={BRAND_STILLS[name].height} />
    ))}
  </>
);

registerRoot(BrandRoot);

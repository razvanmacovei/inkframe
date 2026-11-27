// The neutral default theme. A project copies this file to <project>/theme/index.tsx and changes the
// look: its own mascot on the engine's character rig, and, if it wants, its own chapter card, end
// card and wordmark. Only `Mascot` is required; everything a project theme leaves out falls back to
// what is exported here. The words come from tokens.json ("brand").
//
// Import the engine through "inkframe/..." and keep to its drawing modules (draw/*, cards, theme,
// tokens, types): the engine's Video.tsx imports the theme, not the other way round.
import React from 'react';
import {Character, type HairFC} from 'inkframe/draw/Character';
import {RPoly} from 'inkframe/draw/rough';
import {Label, Word} from 'inkframe/draw/anim';
import {ChapterPanel, EndScene} from 'inkframe/cards';
import {C, FONT_HAND, FONT_MARKER} from 'inkframe/theme';
import {T} from 'inkframe/tokens';
import type {ChapterCardProps, EndCardProps, MascotProps, WordmarkProps} from 'inkframe/types';

/** A three-point tuft on the crown. It sways around its root with the body's follow-through. */
const Tuft: HairFC = ({color, seed, sway}) => (
  <g transform={sway ? `rotate(${sway},0,-88)` : undefined}>
    <RPoly pts={[[-40, -84], [-26, -128], [-8, -100], [4, -142], [18, -102], [34, -126], [42, -82]]} fill={color} seed={seed + 'tuft'} sw={6} amp={1.5} />
  </g>
);

/** The default mascot: teal hoodie, grey legs, a tuft of hair. */
export const Mascot: React.FC<MascotProps> = (p) => (
  <Character hair={Tuft} hairColor={C.woodDark} shirt={C.teal} pants={C.greyDark} seed="mascot" {...p} />
);

/** The project name (tokens brand.name) in marker lettering, centered on (0, 0). */
export const Wordmark: React.FC<WordmarkProps> = ({size = 54}) => (
  <text x={0} y={0} textAnchor="middle" fontFamily={FONT_MARKER} fontSize={size} fill={C.yellow} stroke={C.ink} strokeWidth={size / 6} paintOrder="stroke">
    {T.brand.name}
  </text>
);

/** The chapter card: the engine's panel with the mascot's head; the first card also carries the wordmark. */
export const ChapterCard: React.FC<ChapterCardProps> = ({first, ...p}) => (
  <ChapterPanel {...p}>
    {({textOp}) => (
      <>
        <Mascot x={960} y={310} s={1.35} headOnly bob={false} expr="happy" />
        {first && (
          <g opacity={textOp}>
            <g transform="translate(960,96) rotate(-2)">
              <Wordmark size={54} />
            </g>
            {T.brand.tagline && (
              <text x={960} y={140} textAnchor="middle" fontFamily={FONT_HAND} fontSize={34} fill={C.ink}>
                {T.brand.tagline}
              </text>
            )}
          </g>
        )}
      </>
    )}
  </ChapterPanel>
);

/** The end card: the mascot waves under the project name and a closing line. */
export const EndCard: React.FC<EndCardProps> = ({line}) => (
  <EndScene>
    <Mascot x={300} y={940} s={1} expr="happy" arms="wave" />
    <Word text={T.brand.name} x={960} y={150} size={100} color={C.yellow} d={4} rot={-2} />
    <Label text={line ?? T.brand.endLine} x={960} y={260} size={56} color={C.paper} d={10} />
  </EndScene>
);

// The brand stills of `inkframe brand` (avatar, banner, watermark): simple defaults from the tokens.
export {Avatar, Banner, Watermark} from './brand';

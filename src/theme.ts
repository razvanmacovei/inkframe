import {continueRender, delayRender} from 'remotion';
import patrickHand from '@theme/fonts/hand.ttf';
import permanentMarker from '@theme/fonts/marker.ttf';
import {T} from './tokens';

// The palette, line weight and font names come from the theme tokens (src/tokens.ts): one copy.
export const C = T.palette;

export const STROKE = T.line.outline; // default outline width for characters/props

export const FONT_HAND = T.type.hand;
export const FONT_MARKER = T.type.marker;

let loaded = false;
export const loadFonts = () => {
  if (loaded || typeof document === 'undefined') return;
  loaded = true;
  const h = delayRender('Loading fonts');
  const faces = [
    new FontFace(FONT_HAND, `url(${patrickHand})`),
    new FontFace(FONT_MARKER, `url(${permanentMarker})`),
  ];
  Promise.all(faces.map((f) => f.load()))
    .then((fs) => {
      fs.forEach((f) => document.fonts.add(f));
      continueRender(h);
    })
    .catch((e) => {
      console.error(e);
      continueRender(h);
    });
};

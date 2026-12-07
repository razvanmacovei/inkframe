// The opt-in themes of v2.2, adapted from explainer-video (github.com/kaomei/explainer-video, MIT
// License, Copyright (c) 2026 Crazy Mei; see NOTICE.md): each id and the title of the upstream style it re-draws.
// Shared by the fast render test (tests/themes/theme-render.test.tsx) and the golden stills of these
// themes (tests/render/themes-golden.slow.ts).
export const NEW_THEMES: Record<string, string> = {
  'bento-keynote': 'Keynote Bento Grid',
  'flat-cosmos': 'Flat-Vector Cosmos',
  declassified: 'Declassified UV Dossier',
  'neon-timeline': 'Rain and Spotlight Chronicle',
  'liquid-glass': 'Liquid Glass Manifesto',
  zine: 'Halftone Zine and Cutout Collage',
  microfiche: 'Press Archive and Loupe',
  isometric: 'Miniature Logistics City',
  terminal: 'Frosted CLI Walkthrough',
  'exploded-view': 'Silicon Teardown',
  'fluid-field': 'Iridescent Wavefield',
  'quant-terminal': 'Institutional Quant Desk',
};

export const NEW_THEME_IDS = Object.keys(NEW_THEMES);

/** The first line every file of an adapted theme starts with. */
export const ADAPTED_HEADER =
  '// Adapted from explainer-video (github.com/kaomei/explainer-video), MIT License, Copyright (c) 2026 Crazy Mei. See NOTICE.md.';

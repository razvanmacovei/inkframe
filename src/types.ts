import type React from 'react';
import type {CharProps} from './draw/Character';

/** One shot = one narration beat = one new visual. `d` is its length in frames. */
export type Sh = React.FC<{d: number}>;
/** A shot, optionally with its own background (a name from src/draw/backgrounds.tsx). */
export type ShotDef = Sh | {bg: string; C: Sh};
/**
 * Props of the optional scene layer: `b(i, off)` is the frame of beat i plus `off`, counted
 * from the scene start; `starts` are the beat start frames; `d` is the scene length in frames.
 */
export type StageLayerProps = {b: (i: number, off?: number) => number; starts: number[]; d: number};
/**
 * One scene = one chapter. `shots[i]` is drawn during beat `i` of the scene in script.json.
 * `stage` (optional) is drawn over the background and under the shots for the whole scene,
 * so what lives there (the mascot, a persistent diagram) is never cut between beats.
 */
export type SceneDef = {
  bg?: string; shots: ShotDef[]; stage?: React.FC<StageLayerProps>;
  /** Extra props for the theme's Overlay at a frame of the scene (an exterior shot can turn off a theme's indoor practicals). */
  overlay?: (f: number) => Record<string, unknown>;
  /** false: no camera drift in this scene, the picture holds still between the shots' own moves (default true).
   *  It also leaves the storyboard camera to the shots (StoryboardCam): only a drifting scene films it itself. */
  drift?: boolean;
  /** Named world boxes [x0, y0, x1, y1] a storyboard `zoom-detail` camera can land on (`camera.on`). */
  subjects?: Record<string, [number, number, number, number]>;
};

export type Word = {w: string; s: number; e: number};
export type Beat = {text: string; start: number; dur: number; words: Word[]};
export type Scene = {id: string; chapter: string; start: number; end: number; beats: Beat[]};
/** A placed sound effect (listed in timeline.json; the mix itself is audio/sfx.wav). */
export type SfxCue = {kind: string; t: number; db: number};
export type ChapterCard = {sceneId: string; title: string; index: number; start: number; duration: number};
export type Timeline = {fps: number; total: number; audioDur: number; leadIn?: number; scenes: Scene[]; sfx?: SfxCue[]; chapterCards?: ChapterCard[]; mix?: boolean};

/** The script.json fields the composition reads. Fields it does not know are ignored. */
export type ScriptMeta = {
  title: string;
  /**
   * "long" (default): 1920x1080, chapter cards between scenes and an end card.
   * "short": 1080x1920 vertical Short: captions in the Shorts safe area, no chapter cards, no end card,
   * and the last frame loops into the first (the camera drift is periodic over the whole Short).
   */
  format?: 'long' | 'short';
  /** Set to false to render without the music bed (then audio/music.wav is not needed). */
  music?: boolean;
  /** Small line under the wordmark on the end card (default: the theme's brand.endLine token). */
  endCardLine?: string;
  /** The base theme (an engine theme id under themes/), under the project theme. Read by the bundler. */
  theme?: string;
  /** Mascot props of this video (opaque, for the theme's Mascot): default props of every Mascot drawn. */
  mascot?: Record<string, unknown>;
  /** The scenes: the composition reads each beat's `storyboard` (src/storyboard.ts, docs/storyboard.md). */
  scenes?: {id: string; beats?: unknown[]}[];
};

// ------------------------------------------------------------------ theme API (themes/default, <project>/theme)
/**
 * Props of the theme's `Mascot`: the character rig's props without the look the theme fixes.
 * A mascot is `<Character hair=... shirt=... seed=... {...props} />`, so every pose, expression,
 * contact point and secondary motion of the rig works on it.
 */
export type MascotProps = Omit<CharProps, 'hair' | 'shirt'>;
/**
 * Props of the theme's `ChapterCard`, drawn full frame (1920x1080) over the scene change.
 * `index` is the 1-based number of the chapter, `duration` the card's length in frames (its own
 * useCurrentFrame() runs 0..duration), `first` is true on the first card of the video (the one that
 * carries the wordmark).
 */
export type ChapterCardProps = {title: string; index: number; duration: number; first: boolean};
/** Props of the theme's `EndCard` (long videos only): `line` is script.json "endCardLine", if any. */
export type EndCardProps = {line?: string};
/** Props of the theme's `Wordmark`: the project name drawn around (0, 0), `size` px tall letters. */
export type WordmarkProps = {size?: number};
/** Props of the theme's `Overlay`: the frame size and the format. */
export type OverlayProps = {w: number; h: number; short: boolean; [extra: string]: unknown};
/** The pieces a brand still may draw with, resolved like every slot (project, base theme, default). */
export type BrandParts = {
  Mascot: React.FC<MascotProps>;
  Wordmark: React.FC<WordmarkProps>;
  /** The base or project theme's set (`props.Backdrop`, drawn in a 1920x1080 viewBox), if it has one. */
  Backdrop?: React.FC<{w: number; h: number; short?: boolean}>;
};
/**
 * Props of the brand stills (`inkframe brand`): the still's size in pixels, the box a platform always
 * shows ([x, y, w, h]: the banner's 1546x423 centered safe area; the whole still for the others), and
 * the drawing parts.
 */
export type BrandProps = {w: number; h: number; safe: [number, number, number, number]; parts: BrandParts};
/** What a theme's index.tsx may export. Everything but `Mascot` falls back to the default theme. */
export type Theme = {
  Mascot: React.FC<MascotProps>;
  ChapterCard?: React.FC<ChapterCardProps>;
  EndCard?: React.FC<EndCardProps>;
  Wordmark?: React.FC<WordmarkProps>;
  /** Drawn over every scene (scanlines, grain, vignette, a bezel): outside the camera drift, above the shots, below the captions. */
  Overlay?: React.FC<OverlayProps>;
  /** Extra drawn objects of the project, by name. */
  props?: Record<string, React.FC<any>>;
  /** Brand stills (`inkframe brand`): the channel picture, 800x800 (shown round, down to 24 px). */
  Avatar?: React.FC<BrandProps>;
  /** The channel banner, 2560x1440; only the centered 1546x423 safe area shows on every device. */
  Banner?: React.FC<BrandProps>;
  /** The video watermark, 150x150 on a transparent background. */
  Watermark?: React.FC<BrandProps>;
};

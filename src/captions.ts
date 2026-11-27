// Caption chunks: which words are on screen together, and when. Pure functions, no imports that
// need the bundler (no remotion, no @theme, no @video), so the same code runs in the composition,
// in vitest and in plain Node (src/captions-cli.ts, used by tools/captioncheck.py and the .srt).
//
// Two groupings, chosen by the theme token captions.grouping:
//   "length"    the original behavior, bit-exact: break at a maximum of characters and words, or at a
//               pause, never leaving one word behind at the end of a beat.
//   "semantic"  break at real pauses and clause boundaries, never strand a function word, keep a number
//               with its unit, a verb with its particle or short object, a name together; no one-word
//               chunk unless it is an emphasis; respect the caption band width (an earlier break, never
//               a smaller type size). Solved per beat as a least-cost search over every break position.
//
// Every chunk is shown from its first spoken word until the next chunk starts or its last word
// ends plus a short tail (showWindow). Every word is kept, in order. Beats are hard breaks.
import DEFAULT_WORDS from './captions-words.json';

export type Word = {w: string; s: number; e: number};
export type Chunk = {words: Word[]; start: number; end: number};
export type BeatWords = {words: Word[]; text?: string};
export type SceneWords = {beats: BeatWords[]};
export type Grouping = 'semantic' | 'length';

export type WordLists = {
  articles: string[]; prepositions: string[]; conjunctions: string[]; auxiliaries: string[];
  possessives: string[]; modifiers: string[]; subjects: string[]; clauseStarts: string[]; particles: string[];
  objects: string[]; units: string[]; numbers: string[];
};

/** Width of a word as laid out by the caption renderer (advance, letter spacing and margins), in px. */
export type WordWidth = (word: string) => number;

export type CaptionConfig = {
  grouping: Grouping;
  /** gap between two words that counts as a pause, seconds */
  pauseS: number;
  /** a chunk appears this long before its first word */
  lead: number;
  /** and stays this long after its last word, unless the next chunk comes first */
  tail: number;
  /** "length" grouping */
  maxChars: number;
  maxWords: number;
  /** "semantic" grouping */
  semantic: {
    maxWords: number; targetWords: number; maxLines: number;
    /** a single word framed by pauses this long on both sides may stand alone */
    emphasisPauseS: number;
    /** a chunk shown for less than this costs extra (and the check warns) */
    minReadS: number;
  };
  /** caption band width in px (one line) */
  bandWidth: number;
  wordWidth: WordWidth;
  words: WordLists;
};

// ------------------------------------------------------------ config from tokens
type FontMetrics = {upm: number; chars: Record<string, number[]>; kern?: Record<string, number>};

/**
 * The advance width of a word in the caption style: each word is an inline-block with a margin of
 * `margin` px on each side, `letterSpacing` px after every character, measured from the theme's
 * fonts/metrics.json (the unkerned and kerned advance, whichever is wider).
 */
export const advanceWidth = (metrics: Record<string, unknown>, font: string, size: number, letterSpacing: number, margin: number): WordWidth => {
  const f = metrics[font] as FontMetrics | undefined;
  if (!f) return (w) => Array.from(w).length * size * 0.5 + Array.from(w).length * letterSpacing + 2 * margin;
  const k = size / f.upm;
  return (w) => {
    const chars = Array.from(w);
    let plain = 0;
    let kerned = 0;
    chars.forEach((ch, i) => {
      const adv = (f.chars[ch] ?? f.chars.M)[0];
      plain += adv;
      kerned += adv + (i + 1 < chars.length ? (f.kern?.[ch + chars[i + 1]] ?? 0) : 0);
    });
    return Math.max(plain, kerned) * k + chars.length * letterSpacing + 2 * margin;
  };
};

type Pair = {long: number; short: number};
const pick = (v: unknown, short: boolean, def: number): number => {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object') {
    const p = v as Partial<Pair>;
    const x = short ? p.short : p.long;
    if (typeof x === 'number') return x;
  }
  return def;
};

/** The word lists: the engine's English lists, with any list given in tokens captions.words replacing it. */
export const wordLists = (over?: Partial<WordLists> | null): WordLists => {
  const base = DEFAULT_WORDS as unknown as WordLists;
  const out = {...base} as WordLists;
  for (const k of Object.keys(over ?? {}) as (keyof WordLists)[]) {
    if (Array.isArray(over![k])) out[k] = over![k]!.map((w) => w.toLowerCase());
  }
  return out;
};

/** Caption layout numbers the renderer uses (also read here, so measuring matches drawing). */
export const CAPTION_STYLE = {letterSpacing: 1, margin: 10, longMaxWidth: 1600};

/** Where a Short's captions go and how large: {left, top, right, bottom} insets of the frame and the font size. */
export type ShortCaptionBand = {left: number; top: number; right: number; bottom: number; size: number};

/**
 * The caption band of a Short. A native Short (tokens short.backgrounds is not "cover") uses
 * short.zones.captions at short.captionSize; the compat layout keeps space.shortBand at type.captionShort.
 */
export const shortCaptionBand = (tokens: Record<string, any>): ShortCaptionBand => {
  const frameW = tokens.space?.short?.[0] ?? 1080;
  const sh = tokens.short ?? {};
  const z = sh.zones?.captions as number[] | undefined;
  if (sh.backgrounds !== 'cover' && Array.isArray(z) && z.length === 4) {
    return {left: z[0], top: z[1], right: frameW - z[2], bottom: z[3], size: sh.captionSize ?? tokens.type?.captionShort ?? 74};
  }
  const b = tokens.space?.shortBand ?? {top: 1280, bottom: 1480, left: 140, right: 140};
  return {left: b.left, top: b.top, right: b.right, bottom: b.bottom, size: tokens.type?.captionShort ?? 74};
};

/** A box drawn behind the caption line (tokens captions.style.box). */
export type CaptionBox = {fill: string; opacity: number; radius: number; padX: number; padY: number; border?: string; borderWidth?: number};
/** The look of the burned-in captions, resolved from tokens captions.style over the defaults. */
export type CaptionLook = {
  font: 'hand' | 'marker';
  /** the font family name (tokens type.hand or type.marker) */
  family: string;
  fill: string;
  active: string;
  stroke: string;
  strokeWidth: number;
  uppercase: boolean;
  /** px the spoken word rises */
  activeLift: number;
  /** A cue for the spoken word that is not only its hue (tokens captions.activeCue): "underline" draws a
   *  bar under it, so the highlight survives color blindness (WCAG 1.4.1); "none" is the hue alone. */
  activeCue: 'underline' | 'none';
  box: CaptionBox | null;
  /** a CSS text-shadow, or none */
  shadow?: string;
};

/**
 * The caption look: tokens captions.style (font "hand" or "marker", fill, active, stroke,
 * strokeWidth, uppercase, activeLift, box, shadow) over the defaults, which are the original look:
 * hand font, palette white with an ink stroke of line.captionStroke, the spoken word in palette
 * yellow lifted 4 px, no box, no shadow.
 */
export const captionLook = (tokens: Record<string, any>): CaptionLook => {
  const s = (tokens.captions?.style ?? {}) as Partial<CaptionLook> & Record<string, unknown>;
  const p = (tokens.palette ?? {}) as Record<string, string>;
  const font = s.font === 'marker' ? 'marker' : 'hand';
  const family = (font === 'marker' ? tokens.type?.marker : tokens.type?.hand) ?? (font === 'marker' ? 'PermanentMarker' : 'PatrickHand');
  return {
    font,
    family,
    fill: s.fill ?? p.white ?? '#ffffff',
    active: s.active ?? p.yellow ?? '#ffd23f',
    stroke: s.stroke ?? p.ink ?? '#1d1b22',
    strokeWidth: typeof s.strokeWidth === 'number' ? s.strokeWidth : (tokens.line?.captionStroke ?? 14),
    uppercase: s.uppercase === true,
    activeLift: typeof s.activeLift === 'number' ? s.activeLift : 4,
    activeCue: tokens.captions?.activeCue === 'underline' ? 'underline' : 'none',
    box: s.box && typeof s.box === 'object' ? (s.box as CaptionBox) : null,
    ...(typeof s.shadow === 'string' ? {shadow: s.shadow} : {}),
  };
};

/**
 * Build the caption config from the merged theme tokens (T, or ctx().tokens()) and the font metrics.
 * Missing keys fall back to the original numbers, so a theme without a captions block keeps the
 * "length" behavior's constants.
 */
export const captionConfig = (tokens: Record<string, any>, short: boolean, metrics: Record<string, unknown> = {}): CaptionConfig => {
  const c = (tokens.captions ?? {}) as Record<string, any>;
  const sem = (c.semantic ?? {}) as Record<string, unknown>;
  const len = (c.length ?? {}) as Record<string, unknown>;
  const band = shortCaptionBand(tokens);
  const frameW = (short ? tokens.space?.short?.[0] : tokens.space?.frame?.[0]) ?? (short ? 1080 : 1920);
  const bandWidth = short ? frameW - band.left - band.right : Math.min(CAPTION_STYLE.longMaxWidth, frameW);
  const size = short ? band.size : (tokens.type?.caption ?? 76);
  const grouping: Grouping = c.grouping === 'semantic' ? 'semantic' : 'length';
  const look = captionLook(tokens);
  const width = advanceWidth(metrics, look.family, size, CAPTION_STYLE.letterSpacing, CAPTION_STYLE.margin);
  return {
    grouping,
    pauseS: typeof c.pauseS === 'number' ? c.pauseS : 0.18,
    lead: typeof c.lead === 'number' ? c.lead : 0.05,
    tail: typeof c.tail === 'number' ? c.tail : 0.45,
    maxChars: pick(len.maxChars, short, short ? 20 : 30),
    maxWords: pick(len.maxWords, short, short ? 4 : 6),
    semantic: {
      maxWords: pick(sem.maxWords, short, short ? 6 : 8),
      targetWords: pick(sem.targetWords, short, short ? 3 : 5),
      maxLines: pick(sem.maxLines, short, short ? 2 : 1),
      emphasisPauseS: pick(sem.emphasisPauseS, short, 0.35),
      minReadS: pick(sem.minReadS, short, 0.5),
    },
    bandWidth,
    // the width as drawn: the caption font, in capitals when the look says so
    wordWidth: look.uppercase ? (w) => width(w.toUpperCase()) : width,
    words: wordLists(c.words),
  };
};

// ------------------------------------------------------------ "length" grouping (the original)
/** The original chunking, unchanged: a maximum of characters and words, or a pause. */
export const lengthChunks = (scenes: SceneWords[], cfg: Pick<CaptionConfig, 'maxChars' | 'maxWords' | 'pauseS'>): Chunk[] => {
  const out: Chunk[] = [];
  const MAX_CHARS = cfg.maxChars;
  const MAX_WORDS = cfg.maxWords;
  for (const sc of scenes) {
    for (const b of sc.beats) {
      let cur: Word[] = [];
      let chars = 0;
      const flush = () => {
        if (cur.length) out.push({words: cur, start: cur[0].s, end: cur[cur.length - 1].e});
        cur = [];
        chars = 0;
      };
      const before = out.length;
      b.words.forEach((w, i) => {
        // break at natural pauses (gap between words) or length, never leaving
        // a single word behind at the end of a beat
        const prev = b.words[i - 1];
        const remaining = b.words.length - i;
        const pause = prev && w.s - prev.e > cfg.pauseS;
        if (cur.length && remaining > 1 && (chars + w.w.length > MAX_CHARS || cur.length >= MAX_WORDS || (pause && cur.length >= 2))) flush();
        cur.push(w);
        chars += w.w.length + 1;
      });
      flush();
      // merge a 1-word first chunk forward
      if (out.length - before >= 2 && out[before].words.length === 1) {
        const [a, b2] = [out[before], out[before + 1]];
        out.splice(before, 2, {words: [...a.words, ...b2.words], start: a.start, end: b2.end});
      }
    }
  }
  return out;
};

// ------------------------------------------------------------ word classes
/** A word lower case, without the punctuation around it ("Hello," -> "hello", "it's" stays). */
export const bare = (w: string): string => w.toLowerCase().replace(/^[^\p{L}\p{N}$%]+|[^\p{L}\p{N}%]+$/gu, '').replace(/\u2019/g, "'");
const endsSentence = (w: string) => /[.!?]["')\]]*$/.test(w);
const endsClause = (w: string) => /[,;:]["')\]]*$|[.!?]["')\]]*$|[\u2013\u2014-]$/.test(w);

export type Classes = ReturnType<typeof classes>;
export const classes = (L: WordLists) => {
  const set = (a: string[]) => new Set(a.map((x) => x.toLowerCase()));
  const fn = set([...L.articles, ...L.prepositions, ...L.conjunctions, ...L.auxiliaries, ...L.possessives, ...L.modifiers, ...(L.subjects ?? [])]);
  const particles = set(L.particles);
  const objects = set(L.objects);
  const units = set(L.units);
  const numbers = set(L.numbers);
  const clauseStarts = set(L.clauseStarts);
  const prepositions = set(L.prepositions);
  const articles = set(L.articles);
  const possessives = set(L.possessives);
  const isNumber = (w: string) => /^[$\u20ac\u00a3]?\d[\d,.]*(%|x|k|m)?$/i.test(bare(w)) || numbers.has(bare(w));
  return {
    /** a word that cannot end a chunk while the phrase goes on */
    isFunction: (w: string) => fn.has(bare(w)) || /'s$/.test(bare(w)) || /n't$/.test(bare(w)),
    isParticle: (w: string) => particles.has(bare(w)),
    isObject: (w: string) => objects.has(bare(w)),
    isUnit: (w: string) => units.has(bare(w)) || /^%/.test(bare(w)),
    isNumber,
    isClauseStart: (w: string) => clauseStarts.has(bare(w)),
    isPreposition: (w: string) => prepositions.has(bare(w)),
    isArticle: (w: string) => articles.has(bare(w)) || possessives.has(bare(w)),
    isName: (w: string) => /^\p{Lu}/u.test(w.replace(/^[^\p{L}]+/u, '')) && bare(w) !== 'i',
  };
};

/**
 * The words of a beat with the punctuation and case of the written text (timeline words may come
 * without it). Used to find sentence and clause ends; the captions still show the timeline words.
 * Token by token when the counts agree, else each word takes the next written token of the same
 * bare form within a few tokens.
 */
export const punctuate = (beat: BeatWords): Word[] => {
  const toks = (beat.text ?? '').split(/\s+/).filter(Boolean);
  if (toks.length === beat.words.length) return beat.words.map((w, i) => ({...w, w: toks[i]}));
  let j = 0;
  return beat.words.map((w) => {
    for (let k = j; k < Math.min(toks.length, j + 4); k++) {
      if (bare(toks[k]) === bare(w.w)) {
        j = k + 1;
        return {...w, w: toks[k]};
      }
    }
    return w;
  });
};

// ------------------------------------------------------------ "semantic" grouping
const HARD = 1000;
const STRONG = 100;

/** Whether words[i] works as a verb particle ("drops in", "wake up"), not as a preposition. */
const particleAt = (words: Word[], i: number, K: Classes): boolean => {
  const w = words[i];
  if (!w || !K.isParticle(w.w) || i === 0) return false;
  const prev = words[i - 1].w;
  if (K.isFunction(prev) || endsClause(prev)) return false;
  const next = words[i + 1];
  // at the end of the phrase, or followed by something a preposition would not take directly
  // at the end of the phrase, before another preposition or a new clause, or before one last word
  // ("wake up early.", "builds up fast."); before a determiner or a noun phrase it is a preposition
  return !next || endsClause(w.w) || K.isPreposition(next.w) || K.isClauseStart(next.w) || (endsClause(next.w) && !K.isArticle(next.w) && !K.isNumber(next.w));
};

/** Cost of breaking between words[i] and words[i+1]. Negative is a good break. */
export const breakCost = (words: Word[], i: number, K: Classes, cfg: CaptionConfig): number => {
  const a = words[i];
  const b = words[i + 1];
  const gap = b.s - a.e;
  let c = 0;
  if (endsSentence(a.w)) c -= 60;
  else if (endsClause(a.w)) c -= 35;
  if (gap > cfg.pauseS) c -= 25 + 25 * Math.min(1, (gap - cfg.pauseS) / 0.3);
  if (K.isClauseStart(b.w)) c -= 10;
  // the start of a phrase ("keeps time | for every word")
  else if (K.isPreposition(b.w) || K.isArticle(b.w)) c -= 6;
  // a stub before a comma: the break would leave one or two words to finish the clause ("hold | your breath,")
  for (let k = i + 1; k <= Math.min(words.length - 2, i + 2); k++) {
    if (endsClause(words[k].w)) {
      c += 25;
      break;
    }
  }
  const punct = endsClause(a.w);
  if (!punct) {
    // a function word ends the chunk while its phrase goes on, unless it is a particle ("swings in | under it")
    if (K.isFunction(a.w) && !particleAt(words, i, K)) c += HARD;
    // a number split from its unit
    if (K.isNumber(a.w) && K.isUnit(b.w)) c += HARD;
    // a number split from the word it counts ("one | doubling") or from a range ("two | to six")
    const c3 = words[i + 2];
    if (K.isNumber(a.w) && !K.isUnit(b.w) && !K.isFunction(b.w)) c += STRONG;
    if (K.isNumber(a.w) && c3 && (K.isNumber(c3.w) || bare(c3.w) === 'a') && /^(to|or|and|-)$/.test(bare(b.w))) c += HARD;
    // a pronoun ending a chunk while the sentence goes on ("as long as it | takes")
    if (K.isObject(a.w) && !K.isArticle(a.w)) c += STRONG / 2;
    // the middle of a phrase: the next chunk would start on a content word
    if (!K.isFunction(b.w) && !K.isClauseStart(b.w) && gap <= cfg.pauseS) c += K.isFunction(a.w) ? 12 : 30;
    // inside a noun phrase: a determiner or a number one or two words back, and two content words
    // across the break ("one sugary | week", "a tiny | town")
    if (!K.isFunction(a.w) && !K.isFunction(b.w)) {
      for (let p = i - 1; p >= Math.max(0, i - 2); p--) {
        if (endsClause(words[p].w)) break;
        if (K.isArticle(words[p].w) || K.isNumber(words[p].w)) {
          c += p === i - 1 ? 40 : 15;
          break;
        }
        if (K.isFunction(words[p].w)) break;
      }
    }
    // a counted unit split from its number ("day | seven", "minute | one")
    if (K.isUnit(a.w) && K.isNumber(b.w)) c += STRONG;
    // a verb split from its particle
    if (particleAt(words, i + 1, K)) c += STRONG;
    // a verb split from a short object that ends the clause ("fix | it.")
    const c2 = words[i + 2];
    if (K.isObject(b.w) && !K.isFunction(a.w) && (!c2 || endsClause(b.w))) c += STRONG;
    // a name split ("New | York"): two capitalized words, the first not starting the beat
    if (i > 0 && K.isName(a.w) && K.isName(b.w) && !endsSentence(words[i - 1].w)) c += STRONG;
  }
  return c;
};

/** Lines a chunk takes when wrapped greedily at the band width (inline-block words). */
export const linesOf = (words: string[], width: WordWidth, band: number): {lines: number; widest: number} => {
  let lines = 1;
  let cur = 0;
  let widest = 0;
  for (const w of words) {
    const x = width(w);
    if (cur > 0 && cur + x > band) {
      lines++;
      widest = Math.max(widest, cur);
      cur = 0;
    }
    cur += x;
  }
  return {lines, widest: Math.max(widest, cur)};
};

/** A one-word chunk that is a deliberate emphasis: "No!", "NEVER", or framed by long pauses. */
export const isEmphasis = (words: Word[], i: number, K: Classes, cfg: CaptionConfig): boolean => {
  const w = words[i];
  if (K.isFunction(w.w)) return false;
  const core = w.w.replace(/[^\p{L}\p{N}!]/gu, '');
  if (/!$/.test(core) || (core.length > 1 && core === core.toUpperCase() && /\p{L}/u.test(core))) return true;
  const before = i === 0 ? Infinity : w.s - words[i - 1].e;
  const after = i + 1 >= words.length ? Infinity : words[i + 1].s - w.e;
  return before >= cfg.semantic.emphasisPauseS && after >= cfg.semantic.emphasisPauseS;
};

/** Cost of the chunk words[i..j] (inclusive) of one beat. */
const chunkCost = (words: Word[], i: number, j: number, K: Classes, cfg: CaptionConfig): number => {
  const n = j - i + 1;
  const S = cfg.semantic;
  let c = 0;
  if (n > S.maxWords) c += HARD * (n - S.maxWords);
  const fit = linesOf(words.slice(i, j + 1).map((w) => w.w), cfg.wordWidth, cfg.bandWidth);
  if (n > 1 && fit.lines > S.maxLines) c += HARD * (fit.lines - S.maxLines);
  if (n === 1 && words.length > 1 && !isEmphasis(words, i, K, cfg)) c += 2 * STRONG;
  c += 3 * (n - S.targetWords) ** 2;
  // a chunk on screen too briefly to read (its next word inside the beat, or its own tail)
  const shown = (j + 1 < words.length ? words[j + 1].s : words[j].e + cfg.tail) - words[i].s;
  // under minReadS is unreadable: as strong as a stranded word, so the chunk merges whenever it can
  if (shown < S.minReadS) c += STRONG + (80 * (S.minReadS - shown)) / S.minReadS;
  return c + 8; // a small cost per chunk, so a break needs a reason
};

/** The best grouping of one beat's words: indices where each chunk starts. */
export const semanticBreaks = (words: Word[], cfg: CaptionConfig, K: Classes = classes(cfg.words)): number[] => {
  const n = words.length;
  if (n === 0) return [];
  const best = new Array<number>(n + 1).fill(Infinity);
  const from = new Array<number>(n + 1).fill(0);
  best[0] = 0;
  for (let j = 1; j <= n; j++) {
    for (let i = Math.max(0, j - Math.max(cfg.semantic.maxWords + 2, 1)); i < j; i++) {
      if (!Number.isFinite(best[i])) continue;
      const cost = best[i] + chunkCost(words, i, j - 1, K, cfg) + (j < n ? breakCost(words, j - 1, K, cfg) : 0);
      if (cost < best[j]) {
        best[j] = cost;
        from[j] = i;
      }
    }
    // a very long run with no allowed break: fall back to every split (each one word) being possible
    if (!Number.isFinite(best[j])) {
      best[j] = best[j - 1] + chunkCost(words, j - 1, j - 1, K, cfg);
      from[j] = j - 1;
    }
  }
  const starts: number[] = [];
  for (let j = n; j > 0; j = from[j]) starts.unshift(from[j]);
  return starts;
};

export const semanticChunks = (scenes: SceneWords[], cfg: CaptionConfig): Chunk[] => {
  const K = classes(cfg.words);
  const out: Chunk[] = [];
  for (const sc of scenes) {
    for (const b of sc.beats) {
      const starts = semanticBreaks(punctuate(b), cfg, K);
      starts.forEach((s, k) => {
        const e = k + 1 < starts.length ? starts[k + 1] : b.words.length;
        const words = b.words.slice(s, e);
        out.push({words, start: words[0].s, end: words[words.length - 1].e});
      });
    }
  }
  return out;
};

/** The chunks of a whole timeline, in the grouping the config names. */
export const buildChunks = (scenes: SceneWords[], cfg: CaptionConfig): Chunk[] =>
  cfg.grouping === 'semantic' ? semanticChunks(scenes, cfg) : lengthChunks(scenes, cfg);

// ------------------------------------------------------------ timing
/** When chunk i is on screen, in seconds: [from, to). */
export const showWindow = (chunks: Chunk[], i: number, cfg: Pick<CaptionConfig, 'lead' | 'tail'>): [number, number] => {
  const nextStart = i + 1 < chunks.length ? chunks[i + 1].start : Infinity;
  return [chunks[i].start - cfg.lead, Math.min(nextStart - cfg.lead, chunks[i].end + cfg.tail)];
};

/** The chunk on screen at time t, or -1. */
export const chunkAt = (chunks: Chunk[], t: number, cfg: Pick<CaptionConfig, 'lead' | 'tail'>): number => {
  for (let i = 0; i < chunks.length; i++) {
    const [a, b] = showWindow(chunks, i, cfg);
    if (t >= a && t < b) return i;
  }
  return -1;
};

export const chunkText = (c: Chunk): string => c.words.map((w) => w.w).join(' ');

// ------------------------------------------------------------ the check
export type CaptionIssue = {kind: 'orphan' | 'stranded' | 'number-unit' | 'brief' | 'wide'; chunk: number; text: string; detail: string};

/**
 * Problems of a chunking (the same rules the semantic grouping follows), for tools/captioncheck.py.
 * `scenes` gives the written text of each beat (punctuation) and which chunks belong to one beat.
 */
export const checkChunks = (chunks: Chunk[], cfg: CaptionConfig, scenes: SceneWords[] = []): CaptionIssue[] => {
  const K = classes(cfg.words);
  const cue = new Map<Word, string>();
  const beatOf = new Map<Word, number>();
  let nb = 0;
  for (const sc of scenes) for (const b of sc.beats) {
    const p = punctuate(b);
    b.words.forEach((w, i) => {
      cue.set(w, p[i].w);
      beatOf.set(w, nb);
    });
    nb++;
  }
  const asCue = (w: Word): Word => ({...w, w: cue.get(w) ?? w.w});
  const out: CaptionIssue[] = [];
  chunks.forEach((c, i) => {
    const text = chunkText(c);
    const next = chunks[i + 1];
    const prev = chunks[i - 1];
    const last = asCue(c.words[c.words.length - 1]);
    const sameBeat = (a?: Chunk, b?: Chunk) => !!a && !!b && beatOf.has(a.words[0]) ? beatOf.get(a.words[a.words.length - 1]) === beatOf.get(b.words[0]) : !!a && !!b && b.start - a.end < 0.6;
    const continues = sameBeat(c, next) && !endsClause(last.w);
    if (c.words.length === 1 && chunks.length > 1) {
      const ctx = [...(sameBeat(prev, c) ? prev!.words.slice(-1) : []), c.words[0], ...(sameBeat(c, next) ? next!.words.slice(0, 1) : [])].map(asCue);
      if (!isEmphasis(ctx, sameBeat(prev, c) ? 1 : 0, K, cfg)) out.push({kind: 'orphan', chunk: i, text, detail: 'one-word chunk'});
    }
    if (continues && K.isFunction(last.w) && !particleAt([...c.words.map(asCue), asCue(next!.words[0])], c.words.length - 1, K)) {
      out.push({kind: 'stranded', chunk: i, text, detail: `ends on "${c.words[c.words.length - 1].w}"`});
    }
    if (continues && K.isNumber(last.w) && K.isUnit(next!.words[0].w)) {
      out.push({kind: 'number-unit', chunk: i, text, detail: `"${last.w}" | "${next!.words[0].w}"`});
    }
    const [a, b] = showWindow(chunks, i, cfg);
    if (b - a < cfg.semantic.minReadS) out.push({kind: 'brief', chunk: i, text, detail: `shown ${(b - a).toFixed(2)} s, under ${cfg.semantic.minReadS} s`});
    const fit = linesOf(c.words.map((w) => w.w), cfg.wordWidth, cfg.bandWidth);
    if (fit.lines > cfg.semantic.maxLines) out.push({kind: 'wide', chunk: i, text, detail: `${fit.lines} lines in a ${cfg.bandWidth} px band (max ${cfg.semantic.maxLines})`});
  });
  return out;
};

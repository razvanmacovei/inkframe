// Spring settings from the theme tokens (`motion.spring`), pure: no Remotion, no theme import, so the CLI
// can validate a theme with it (cli/config.ts) and the drawing code can resolve a preset (src/draw/anim.tsx,
// src/draw/stage.tsx). The numbers are Remotion spring() config values.
//
//   "motion": {"spring": {"damping": 11, "stiffness": 170, "mass": 0.7,
//                         "presets": {"slide": {"damping": 14}, "enterPop": {"damping": 12, "stiffness": 120}, ...}}}
//
// A preset is laid over the base values (a preset that sets only damping keeps the base stiffness and
// mass). Higher damping or mass, or lower stiffness: calmer motion. Lower damping, higher stiffness:
// snappier motion with more overshoot.

export type SpringConfig = {damping: number; stiffness: number; mass: number};
export type SpringGroup = Partial<SpringConfig> & {presets?: Record<string, Partial<SpringConfig>>};

/** The keys of a spring config, with their sane ranges (inclusive upper bound). */
export const SPRING_RANGES: Record<keyof SpringConfig, [number, number]> = {
  damping: [0, 200],
  stiffness: [0, 2000],
  mass: [0, 50],
};
const KEYS = Object.keys(SPRING_RANGES) as (keyof SpringConfig)[];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The problems of one spring config (base or preset) at `where`; [] when it is fine. */
const configErrors = (o: Record<string, unknown>, where: string, keys: string[]): string[] => {
  const out: string[] = [];
  for (const [k, v] of Object.entries(o)) {
    if (k.startsWith('_') || !keys.includes(k)) continue;
    const [, hi] = SPRING_RANGES[k as keyof SpringConfig];
    if (typeof v !== 'number' || !Number.isFinite(v)) out.push(`${where}.${k} must be a number (got ${JSON.stringify(v)})`);
    else if (v <= 0) out.push(`${where}.${k} must be greater than 0 (got ${v})`);
    else if (v > hi) out.push(`${where}.${k} is ${v}, over the sane maximum ${hi}`);
  }
  return out;
};

/**
 * The problems of a `motion.spring` token group; [] when it is valid or absent. Every value is a positive
 * finite number under its sane maximum (SPRING_RANGES); `presets` is an object of partial configs; an
 * unknown key is an error, so a typo never silently falls back to the default.
 */
export const springErrors = (group: unknown, where = 'motion.spring'): string[] => {
  if (group === undefined) return [];
  if (!isObj(group)) return [`${where} must be an object like {"damping": 11, "stiffness": 170, "mass": 0.7}`];
  const out = configErrors(group, where, KEYS);
  for (const k of Object.keys(group)) {
    if (!k.startsWith('_') && k !== 'presets' && !(KEYS as string[]).includes(k)) out.push(`${where}.${k} is not a spring key (use ${KEYS.join(', ')} or presets)`);
  }
  const presets = group.presets;
  if (presets === undefined) return out;
  if (!isObj(presets)) return [...out, `${where}.presets must be an object of named springs`];
  for (const [name, p] of Object.entries(presets)) {
    if (name.startsWith('_')) continue;
    const at = `${where}.presets.${name}`;
    if (!isObj(p)) {
      out.push(`${at} must be an object like {"damping": 14}`);
      continue;
    }
    out.push(...configErrors(p, at, KEYS));
    for (const k of Object.keys(p)) if (!k.startsWith('_') && !(KEYS as string[]).includes(k)) out.push(`${at}.${k} is not a spring key (use ${KEYS.join(', ')})`);
  }
  return out;
};

/** Remotion's own spring defaults: what a group without numbers falls back to. */
const REMOTION_DEFAULT: SpringConfig = {damping: 10, stiffness: 100, mass: 1};

/**
 * The spring config of `preset` in `group`: Remotion's defaults, the group's base values, the preset's,
 * then `over` (a call site's explicit numbers), later wins. An unknown preset is the base.
 */
export const resolveSpring = (group: SpringGroup | undefined, preset?: string, over?: Partial<SpringConfig>): SpringConfig => {
  const g = group ?? {};
  const pick = (o: Partial<SpringConfig> | undefined): Partial<SpringConfig> =>
    Object.fromEntries(KEYS.filter((k) => typeof o?.[k] === 'number').map((k) => [k, o![k]]));
  return {...REMOTION_DEFAULT, ...pick(g), ...pick(preset ? g.presets?.[preset] : undefined), ...pick(over)};
};

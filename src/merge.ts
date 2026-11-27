// Deep merge for theme tokens: a project theme's tokens.json is laid over the default one.
// Objects merge key by key; arrays and scalars are replaced as a whole (a theme that sets
// "popStagger": [4, 8] gets exactly that, not a longer list).
// After the layers merge, layout.long is inset by framing.letterbox so safe/title zones sit
// in the picture, not under the bars a letterboxed theme draws (survival-diorama is 92 px).

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const deepMerge = <B extends Record<string, unknown>>(base: B, over: Record<string, unknown> | undefined | null): B => {
  if (!over || (over as unknown) === base) return base;
  const out: Record<string, unknown> = {...base};
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined) continue;
    const b = out[k];
    out[k] = isObject(b) && isObject(v) ? deepMerge(b, v) : v;
  }
  return out as B;
};

/**
 * The tokens of a video, later wins: the default theme's, the base theme's, the project theme's, then the
 * project's per-base section `bases.<baseId>`. `bases` itself never reaches the result. With no base
 * (baseId null) this is the project tokens over the defaults, as always. A layer may be the same object
 * as the one below it (no project theme): merging it again changes nothing.
 */
/** Long-video canvas height, in pixels. The letterbox bars eat this from the top and the bottom. */
export const LONG_HEIGHT = 1080;

type LayoutMap = Record<string, unknown>;

/**
 * Move every box of a long-video layout grid so it sits in the picture (the frame minus the
 * letterbox bars the theme draws). Boxes already inside the picture are left alone. `letterbox`
 * 0 or absent is a no-op, so the default theme (no bars) is unchanged.
 */
export const applyLetterboxToLayout = (layout: LayoutMap, letterbox: number, height = LONG_HEIGHT): LayoutMap => {
  if (!letterbox) return layout;
  const yMin = letterbox;
  const yMax = height - letterbox;
  const out: LayoutMap = {};
  for (const [k, v] of Object.entries(layout)) {
    if (!Array.isArray(v) || v.length !== 4 || v.some((n) => typeof n !== 'number')) {
      out[k] = v;
      continue;
    }
    const [x0, y0, x1, y1] = v as number[];
    out[k] = [x0, Math.max(y0, yMin), x1, Math.min(y1, yMax)];
  }
  return out;
};

/** If the merged tokens draw letterbox bars, inset `layout.long` so safe/title/etc. start below them. */
export const fitLayoutToLetterbox = <B extends Record<string, unknown>>(tokens: B): B => {
  const letterbox = Number((tokens.framing as {letterbox?: number} | undefined)?.letterbox ?? 0);
  const layout = tokens.layout as LayoutMap | undefined;
  const long = layout?.long as LayoutMap | undefined;
  if (!letterbox || !isObject(layout) || !isObject(long)) return tokens;
  return {...tokens, layout: {...layout, long: applyLetterboxToLayout(long, letterbox)}};
};

export const layerTokens = <B extends Record<string, unknown>>(
  defaults: B,
  base: Record<string, unknown> | null | undefined,
  project: Record<string, unknown> | null | undefined,
  baseId: string | null | undefined,
): B => {
  const section = baseId && isObject(project?.bases) ? (project!.bases as Record<string, unknown>)[baseId] : undefined;
  let out = deepMerge(defaults, baseId ? base : null);
  out = deepMerge(out, project);
  out = deepMerge(out, isObject(section) ? section : null);
  if ('bases' in out) {
    const {bases: _drop, ...rest} = out as Record<string, unknown>;
    out = rest as B;
  }
  return fitLayoutToLetterbox(out);
};

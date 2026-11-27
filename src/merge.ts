// Deep merge for theme tokens: a project theme's tokens.json is laid over the default one.
// Objects merge key by key; arrays and scalars are replaced as a whole (a theme that sets
// "popStagger": [4, 8] gets exactly that, not a longer list).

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
  if (!('bases' in out)) return out;
  const {bases: _drop, ...rest} = out as Record<string, unknown>;
  return rest as B;
};

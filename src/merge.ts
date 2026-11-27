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

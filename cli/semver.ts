// A small semver range check for the "engine" key of inkframe.config.json.
// Supports ^ and ~ ranges, comparators (>= > < <= =), partial and x versions (0.1, 0.1.x, *),
// several comparators separated by spaces (all must hold) and alternatives separated by "||".

type Part = number | null;
type Partial3 = [Part, Part, Part];
export type Version = [number, number, number];

export function parseVersion(v: string): Version {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v.trim());
  if (!m) throw new Error(`"${v}" is not a version (want major.minor.patch)`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

const cmp = (a: Version, b: Version): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

function parsePartial(s: string): Partial3 | null {
  const m = /^v?(\d+|x|X|\*)(?:\.(\d+|x|X|\*))?(?:\.(\d+|x|X|\*))?(?:-[\w.-]+)?$/.exec(s);
  if (!m) return null;
  const part = (t: string | undefined): Part => (t === undefined || /^[xX*]$/.test(t) ? null : Number(t));
  const out: Partial3 = [part(m[1]), part(m[2]), part(m[3])];
  if (out[0] === null) return [null, null, null];
  if (out[1] === null) out[2] = null;
  return out;
}

const floor = (p: Partial3): Version => [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0];

/** The [low, high) interval of one comparator, or null when it is not valid. `high` null = no upper bound. */
function interval(token: string): {low: Version; lowOpen: boolean; high: Version | null; highClosed: boolean} | null {
  const m = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/.exec(token);
  if (!m) return null;
  const op = m[1] ?? '';
  const p = parsePartial(m[2]);
  if (!p) return null;
  const lo = floor(p);
  const any = {low: [0, 0, 0] as Version, lowOpen: false, high: null, highClosed: false};
  if (p[0] === null) return op === '' || op === '^' || op === '~' || op === '>=' || op === '=' ? any : null;
  const nextMinor: Version = [lo[0], lo[1] + 1, 0];
  const nextMajor: Version = [lo[0] + 1, 0, 0];
  switch (op) {
    case '^': {
      let high: Version;
      if (lo[0] > 0 || p[1] === null) high = nextMajor;
      else if (lo[1] > 0 || p[2] === null) high = nextMinor;
      else high = [0, 0, lo[2] + 1];
      return {low: lo, lowOpen: false, high, highClosed: false};
    }
    case '~':
      return {low: lo, lowOpen: false, high: p[1] === null ? nextMajor : nextMinor, highClosed: false};
    case '>=':
      return {low: lo, lowOpen: false, high: null, highClosed: false};
    case '>':
      return {low: lo, lowOpen: true, high: null, highClosed: false};
    case '<':
      return {low: [0, 0, 0], lowOpen: false, high: lo, highClosed: false};
    case '<=':
      return {low: [0, 0, 0], lowOpen: false, high: lo, highClosed: true};
    default: {
      if (p[1] === null) return {low: lo, lowOpen: false, high: nextMajor, highClosed: false};
      if (p[2] === null) return {low: lo, lowOpen: false, high: nextMinor, highClosed: false};
      return {low: lo, lowOpen: false, high: lo, highClosed: true};
    }
  }
}

export function validRange(range: string): boolean {
  const alts = range.split('||').map((s) => s.trim());
  return alts.every((alt) => alt.length > 0 && alt.split(/\s+/).every((t) => interval(t) !== null));
}

export function satisfies(version: string, range: string): boolean {
  const v = parseVersion(version);
  return range.split('||').some((alt) => {
    const tokens = alt.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) return false;
    return tokens.every((t) => {
      const iv = interval(t);
      if (!iv) return false;
      const lo = cmp(v, iv.low);
      if (lo < 0 || (iv.lowOpen && lo === 0)) return false;
      if (iv.high === null) return true;
      const hi = cmp(v, iv.high);
      return iv.highClosed ? hi <= 0 : hi < 0;
    });
  });
}

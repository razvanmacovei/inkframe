// Parity compare: two directories of PNG stills written by capture.mjs.
//   node tests/parity/compare.mjs <dirA> <dirB> [--tolerance 8] [--max-diff 0.001]
// A pixel differs when any channel differs by more than --tolerance (0..255). A still fails when
// more than --max-diff of its pixels differ. Exit 1 when any still fails or is missing.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {PNG} from 'pngjs';

const [a, b] = process.argv.slice(2, 4);
const opt = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  return i > -1 ? parseFloat(process.argv[i + 1]) : def;
};
const tolerance = opt('tolerance', 8);
const maxDiff = opt('max-diff', 0.001);

export const diffFraction = (pa, pb, tol) => {
  if (pa.width !== pb.width || pa.height !== pb.height) return 1;
  let bad = 0;
  for (let i = 0; i < pa.data.length; i += 4) {
    if (Math.abs(pa.data[i] - pb.data[i]) > tol || Math.abs(pa.data[i + 1] - pb.data[i + 1]) > tol || Math.abs(pa.data[i + 2] - pb.data[i + 2]) > tol) bad++;
  }
  return bad / (pa.width * pa.height);
};

// run as a script only (the golden render test imports diffFraction from this file)
if (a && b && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const names = fs.readdirSync(a).filter((f) => f.endsWith('.png')).sort();
  let failed = 0;
  let worst = ['', 0];
  for (const n of names) {
    const fb = path.join(b, n);
    if (!fs.existsSync(fb)) {
      console.log(`MISSING ${n}`);
      failed++;
      continue;
    }
    const d = diffFraction(PNG.sync.read(fs.readFileSync(path.join(a, n))), PNG.sync.read(fs.readFileSync(fb)), tolerance);
    if (d > worst[1]) worst = [n, d];
    if (d > maxDiff) {
      console.log(`FAIL ${n} ${(d * 100).toFixed(3)}% of pixels differ`);
      failed++;
    }
  }
  console.log(`${names.length - failed}/${names.length} stills match (worst: ${worst[0]} ${(worst[1] * 100).toFixed(4)}%)`);
  process.exit(failed ? 1 : 0);
}

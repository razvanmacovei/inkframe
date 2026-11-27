// Contact check: characters must physically touch the props they use. Runs the same geometry the
// render uses (src/draw/contact.ts) through a full crank revolution and fails if any hand or foot
// cannot reach its contact point.
//
// Usage: inkframe contact        (also run by inkframe qa; run with tsx, it imports a TypeScript file)
// Exit code 1 on a contact failure. Rigged props checked: the exercise bike.
// Props without a rig are checked by eye on the contact sheets.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const home = process.env.INKFRAME_HOME ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = path.join(home, 'src', 'draw', 'contact.ts');
if (!fs.existsSync(file)) {
  console.error(`contact: ${file} is missing (the rig geometry)`);
  process.exit(2);
}
const {checkBike, BIKE, RIG} = await import(pathToFileURL(file).href);
const issues = checkBike(72);
console.log(`contact: exercise bike, 72 crank angles, legs ${RIG.thigh}+${RIG.shin}, arms ${RIG.upperArm}+${RIG.forearm}, crank r ${BIKE.crankR}`);
for (const i of issues) console.log(`FAIL: ${i.what} at crank ${Math.round((i.angle * 180) / Math.PI)} deg (gap ${i.gap.toFixed(1)})`);
console.log('contact:', issues.length ? 'FAIL' : 'PASS');
process.exit(issues.length ? 1 : 0);

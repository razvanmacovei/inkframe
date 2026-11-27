import {beforeEach, describe, expect, it} from 'vitest';
import {
  P, RigIssue, ARM_BONES, ikArm, trackRig, assertBones, assertHeadTurn, assertJointSpeed, assertNoFlip, assertReach, clampHeadTurn, elbowSide, onRigIssue, solvePath, stableSide, twoBone,
} from '../../src/motion/ik';
import {armPose} from '../../src/draw/Character';

const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
let issues: RigIssue[] = [];
beforeEach(() => {
  issues = [];
  onRigIssue((i) => issues.push(i));
});

describe('two-bone IK', () => {
  it('keeps both bone lengths and reaches the target', () => {
    const s: P = [0, 0];
    for (const t of [[100, 30], [-40, 120], [10, -90], [0.5, 60]] as P[]) {
      for (const side of [1, -1] as const) {
        const r = twoBone(s, t, 70, 70, side);
        expect(dist(s, r.elbow)).toBeCloseTo(70, 6);
        expect(dist(r.elbow, r.hand)).toBeCloseTo(70, 6);
        expect(dist(r.hand, t)).toBeCloseTo(0, 6);
        expect(r.reached).toBe(true);
      }
    }
  });
  it('matches the closed form q, h', () => {
    const r = twoBone([0, 0], [100, 0], 80, 60, 1);
    const q = (80 * 80 - 60 * 60 + 100 * 100) / 200;
    const h = Math.sqrt(80 * 80 - q * q);
    expect(r.elbow[0]).toBeCloseTo(q, 9);
    expect(r.elbow[1]).toBeCloseTo(h, 9);
    expect(twoBone([0, 0], [100, 0], 80, 60, -1).elbow[1]).toBeCloseTo(-h, 9);
  });
  it('clamps out of reach instead of stretching, and reports it', () => {
    const far = twoBone([0, 0], [300, 0], 70, 70, 1);
    expect(far.clamped).toBe(true);
    expect(dist([0, 0], far.hand)).toBeCloseTo(140, 6);
    expect(dist(far.elbow, far.hand)).toBeCloseTo(70, 6);
    const near = twoBone([0, 0], [5, 0], 80, 40, 1);
    expect(near.clamped).toBe(true);
    expect(dist([0, 0], near.hand)).toBeCloseTo(40, 6);
    assertReach(far, 70, 70, 3);
    expect(issues.map((i) => i.kind)).toEqual(['reach']);
    expect(assertBones([0, 0], far.elbow, far.hand, 70, 70)).toBe(true);
  });
  it('keeps the elbow on one side along a path', () => {
    const targets: P[] = Array.from({length: 40}, (_, i) => [100 * Math.cos(i / 6), 100 * Math.sin(i / 6)]);
    const path = solvePath([[0, 0]], targets, 70, 70, 1);
    const sides = path.map((r, i) => elbowSide([0, 0], r.elbow, targets[i]));
    expect(new Set(sides.filter(Boolean)).size).toBe(1);
    expect(assertNoFlip(sides)).toBe(true);
    expect(assertNoFlip([1, 1, -1])).toBe(false);
  });
  it('picks the side nearest the previous elbow', () => {
    const up = twoBone([0, 0], [100, 0], 70, 70, 1).elbow;
    expect(stableSide([0, 0], [100, 5], 70, 70, up)).toBe(1);
    const down = twoBone([0, 0], [100, 0], 70, 70, -1).elbow;
    expect(stableSide([0, 0], [100, 5], 70, 70, down)).toBe(-1);
  });
  it('bounds joint speed and head turn', () => {
    expect(assertJointSpeed([[0, 0], [30, 0], [60, 0]], 70)).toBe(true);
    expect(assertJointSpeed([[0, 0], [36, 0]], 70)).toBe(false);
    expect(assertHeadTurn([0, 7, 14, 20])).toBe(true);
    expect(assertHeadTurn([0, 8])).toBe(false);
    expect(assertHeadTurn([0, 7, 14, 21])).toBe(false);
    expect(clampHeadTurn([0, 30, 30, -30])).toEqual([0, 7, 14, 7]);
  });
});

describe('the existing rig', () => {
  it('still draws its poses from the table (the assertions only report)', () => {
    // armPose is the source of the drawn arms: exporting it must not change it
    expect(armPose('down', 1, 0)).toEqual([[14, 60], [20, 120]]);
    expect(armPose('point', 1, 0)).toEqual([[60, 0], [130, -16]]);
  });
});

describe('the rig arms with ik on', () => {
  const shoulder: P = [50, -170];
  it('keep fixed bones and the pose elbow side for every pose of the table', () => {
    for (const pose of ['down', 'wave', 'point', 'up', 'shrug', 'hips', 'think', 'reach', 'hold'] as const) {
      for (const side of [-1, 1] as const) {
        const [e, h] = armPose(pose, side, 0);
        const wantE: P = [shoulder[0] + e[0], shoulder[1] + e[1] * 0.5 + 10];
        const wantH: P = [shoulder[0] + h[0], shoulder[1] + h[1]];
        const r = ikArm(shoulder, wantE, wantH);
        expect(dist(shoulder, r.elbow)).toBeCloseTo(ARM_BONES[0], 6);
        expect(dist(r.elbow, r.hand)).toBeCloseTo(ARM_BONES[1], 6);
        const other = twoBone(shoulder, wantH, 70, 70, (-stableSide(shoulder, wantH, 70, 70, wantE)) as 1 | -1).elbow;
        expect(dist(r.elbow, wantE)).toBeLessThanOrEqual(dist(other, wantE) + 1e-9);
      }
    }
  });
  it('report the poses the bones cannot reach', () => {
    const [, h] = armPose('up', 1, 0);
    ikArm(shoulder, shoulder, [shoulder[0] + h[0], shoulder[1] + h[1]]);
    expect(issues.some((i) => i.kind === 'reach')).toBe(true);
  });
  it('track speed, flips and head turn between consecutive frames', () => {
    const a = twoBone(shoulder, [100, -100], 70, 70, 1);
    const b = twoBone(shoulder, [150, -140], 70, 70, -1);
    trackRig('t:1', 10, shoulder, a, 0);
    trackRig('t:1', 11, shoulder, b, 12);
    const kinds = issues.map((i) => i.kind);
    expect(kinds).toContain('speed');
    expect(kinds).toContain('flip');
    expect(kinds).toContain('head');
    issues = [];
    trackRig('t:2', 10, shoulder, a, 0);
    trackRig('t:2', 12, shoulder, b, 12); // not consecutive: not compared
    expect(issues).toEqual([]);
  });
});

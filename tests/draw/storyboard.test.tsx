// The storyboard of a beat (src/storyboard.ts): normalizing, the camera mapping, positions, the context
// and hook (src/draw/stage.tsx), LiveMascot's fallback to the planned character (explicit props win, no
// storyboard = the previous defaults) and StoryboardCam (src/motion/storyboard.tsx).
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe, expect, it, vi} from 'vitest';

let frame = 50;
vi.mock('remotion', async (orig) => ({
  ...(await orig<typeof import('remotion')>()),
  useCurrentFrame: () => frame,
  useVideoConfig: () => ({fps: 30, width: 1920, height: 1080, durationInFrames: 900, id: 'test'}),
}));

const sbm = await import('../../src/storyboard');
const {BeatCtx, LiveMascot, StoryboardCtx, Z, storyboardKeys, useSceneStoryboards, useStoryboard} = await import('../../src/draw/stage');
const {StoryboardCam} = await import('../../src/motion/storyboard');
const {shotCam} = await import('../../src/motion/shot');
const {DIRECTING} = await import('../../src/motion/defaults');
type Storyboard = import('../../src/storyboard').Storyboard;
type State = import('../../src/draw/stage').StoryboardState;

const board = (raw: unknown, shot?: unknown) => sbm.normalizeStoryboard(raw, shot)!;
const html = (el: React.ReactElement, value?: Partial<State>, f = 50) => {
  frame = f;
  const v: State = {board: null, scene: [], short: false, filmed: false, ...value};
  return renderToStaticMarkup(<StoryboardCtx.Provider value={v}><svg>{el}</svg></StoryboardCtx.Provider>);
};
const bare = (el: React.ReactElement, f = 50) => {
  frame = f;
  return renderToStaticMarkup(<svg>{el}</svg>);
};

describe('normalizeStoryboard', () => {
  it('is null without an object, resolves the alias and falls back to shot.size', () => {
    expect(sbm.normalizeStoryboard(undefined)).toBeNull();
    expect(sbm.normalizeStoryboard('wide')).toBeNull();
    expect(board({shot: 'close-up'}).shot).toBe('closeup');
    expect(board({}, {size: 'insert', move: 'push'}).shot).toBe('insert');
    expect(board({shot: 'wide'}, {size: 'insert'}).shot).toBe('wide');
    expect(board({}).transition).toBe('cut');
  });
  it('reads the camera as a string or an object and drops what it does not know', () => {
    expect(board({camera: 'push-in'}).camera).toEqual({move: 'push-in'});
    expect(board({camera: {move: 'zoom-detail', on: 'diagram', purpose: 'p'}}).camera).toEqual({move: 'zoom-detail', on: 'diagram', purpose: 'p'});
    const b = board({camera: 'dolly', shot: 'huge', emotion: 'angry', transition: 'wipe', props: ['Clock', 3, ''], characters: ['x', {expression: 'nope'}]});
    expect(b.camera).toBeUndefined();
    expect(b.shot).toBeUndefined();
    expect(b.emotion).toBeUndefined();
    expect(b.transition).toBe('cut');
    expect(b.props).toEqual(['Clock']);
    expect(b.characters).toEqual([{id: 'mascot'}]);
  });
  it('splits a pose into arms and legs', () => {
    expect(board({characters: [{pose: 'think'}]}).characters[0]).toEqual({id: 'mascot', arms: 'think'});
    expect(board({characters: [{id: 'dog', pose: ['sit', 'wave'], position: 'right'}]}).characters[0]).toEqual({id: 'dog', legs: 'sit', arms: 'wave', position: 'right'});
  });
  it('finds a beat by scene id and index; a string beat or a beat without one has none', () => {
    const script = {scenes: [{id: 'a', beats: ['plain', {text: 'x'}, {text: 'y', storyboard: {shot: 'wide'}}]}]};
    expect(sbm.storyboardAt(script, 'a', 0)).toBeNull();
    expect(sbm.storyboardAt(script, 'a', 1)).toBeNull();
    expect(sbm.storyboardAt(script, 'a', 2)?.shot).toBe('wide');
    expect(sbm.storyboardAt(script, 'zz', 2)).toBeNull();
    expect(sbm.sceneStoryboards(script, 'a').map((b) => b?.shot ?? null)).toEqual([null, null, 'wide']);
  });
  it('reads an fx point only with both coordinates', () => {
    expect(board({fx: {effect: 'poof', x: 1100, y: 740}}).fx).toEqual([{effect: 'poof', at: 0, x: 1100, y: 740}]);
    expect(board({fx: {effect: 'poof', x: 1100}}).fx).toEqual([{effect: 'poof', at: 0}]);
  });

  it('reads fx as a name, an object or a list and drops what it does not know', () => {
    expect(board({}).fx).toEqual([]);
    expect(board({fx: 'rain'}).fx).toEqual([{effect: 'rain', at: 0}]);
    expect(board({fx: ['rain', {effect: 'poof', at: 'end', place: 'floor', scale: 3}, {effect: 'hit-spark', at: 1.5}]}).fx).toEqual([
      {effect: 'rain', at: 0},
      {effect: 'poof', at: 'end', place: 'floor', scale: 3},
      {effect: 'hit-spark', at: 1.5},
    ]);
    const b = board({fx: ['nope', 3, {at: 1}, {effect: 'iris', at: 'soon', place: 'moon', scale: -2}, {effect: 'snow', at: -1}]});
    expect(b.fx).toEqual([{effect: 'iris', at: 0}, {effect: 'snow', at: 0}]);
  });
  it('FX_EFFECTS is every vendored PixelFX effect', async () => {
    const {PIXELFX_NAMES} = await import('../../src/motion/pixelfx');
    expect([...sbm.FX_EFFECTS].sort()).toEqual([...PIXELFX_NAMES].sort());
  });
  it('places an effect in the frame; a screen effect ignores the place', () => {
    const v: [number, number] = [1920, 1080];
    expect(sbm.fxPlacement('left', 'campfire', v)).toEqual({x: 480, y: 1080 * 0.78});
    expect(sbm.fxPlacement('center', 'poof', v)).toEqual({x: 960, y: 1080 * 0.78});
    expect(sbm.fxPlacement(undefined, 'poof', v)).toEqual({x: 960, y: 1080 * 0.78});
    expect(sbm.fxPlacement('right', 'confetti', v)).toEqual({x: 1440, y: 1080 * 0.78});
    expect(sbm.fxPlacement('floor', 'hit-spark', v)).toEqual({x: 960, y: 1080 * 0.88});
    expect(sbm.fxPlacement('sky', 'cartoon-pow', v)).toEqual({x: 960, y: 1080 * 0.22});
    expect(sbm.fxPlacement('left', 'rain', v)).toEqual({x: 960, y: 540});
    expect(sbm.fxPlacement('sky', 'iris', [1080, 1920])).toEqual({x: 540, y: 960});
  });
  it('summarizes in a few words', () => {
    expect(sbm.storyboardSummary(board({shot: 'medium', camera: {move: 'zoom-detail', on: 'clock'}, characters: [{expression: 'curious'}], transition: 'dissolve'}))).toBe('medium, zoom-detail on clock, curious, dissolve');
    expect(sbm.storyboardSummary(null)).toBe('');
  });
});

describe('positions', () => {
  it('long: left is where LiveMascot stands by default, right the mirrored zone; offscreen has no x', () => {
    expect(sbm.positionX('left')).toBe(Z.mascot.cx);
    expect(sbm.positionX('right')).toBe(Z.mascotR.cx);
    expect(sbm.positionX('center')).toBe(Z.center.cx);
    expect(sbm.positionX('offscreen')).toBeNull();
  });
  it('a Short: quarter lines and the middle of the portrait mascot zone', () => {
    const [l, c, r] = (['left', 'center', 'right'] as const).map((p) => sbm.positionX(p, true)!);
    expect(l).toBeLessThan(c);
    expect(c).toBeLessThan(r);
    expect(l).toBeGreaterThan(0);
    expect(r).toBeLessThan(1080);
  });
});

describe('storyboardMoves (the camera mapping)', () => {
  const beats = (...cams: unknown[]) => cams.map((c, i) => ({board: c === null ? null : board(c === undefined ? {} : {camera: c}), at: i * 100, len: 100}));
  const at = (moves: ReturnType<typeof sbm.storyboardMoves>, f: number) => shotCam(f, {x: 960, y: 540, z: 1}, moves!, [1920, 1080], [0, 0, 1920, 1080]);
  it('is null when no beat plans a camera', () => {
    expect(sbm.storyboardMoves(beats(null, undefined))).toBeNull();
  });
  it('static holds; push-in pushes by pushMax over the beat, then later beats hold it', () => {
    const m = sbm.storyboardMoves(beats('static', 'push-in', null));
    expect(at(m, 50).z).toBeCloseTo(1);
    expect(at(m, 100).z).toBeCloseTo(1);
    expect(at(m, 200).z).toBeCloseTo(1 + DIRECTING.pushMax);
    expect(at(m, 290).z).toBeCloseTo(1 + DIRECTING.pushMax);
  });
  it('push-in never passes 1 + pushRareMax', () => {
    const m = sbm.storyboardMoves(beats('push-in', 'push-in', 'push-in'));
    expect(at(m, 300).z).toBeCloseTo(1 + DIRECTING.pushRareMax);
  });
  it('pull-out from the start framing cuts in, then pulls back home', () => {
    const m = sbm.storyboardMoves(beats('pull-out'))!;
    expect(m.map((x) => x.kind)).toEqual(['cut', 'pull']);
    expect(at(m, 0).z).toBeCloseTo(1 + DIRECTING.pushMax);
    expect(at(m, 100).z).toBeCloseTo(1);
  });
  it('pans travel sideways at a zoom that shows no edge', () => {
    for (const [move, sign] of [['pan-left', -1], ['pan-right', 1]] as const) {
      const p = at(sbm.storyboardMoves(beats(move)), 100);
      expect(Math.sign(p.x - 960)).toBe(sign);
      const half = 960 / p.z;
      expect(p.x - half).toBeGreaterThanOrEqual(-1e-6);
      expect(p.x + half).toBeLessThanOrEqual(1920 + 1e-6);
    }
  });
  it('zoom-detail lands on its subject within cameraLandS, inside the frame', () => {
    const m = sbm.storyboardMoves(beats({move: 'zoom-detail', on: 'title'}))!;
    const land = Math.round(DIRECTING.cameraLandS * 30);
    const p = at(m, land);
    expect(p.z).toBeCloseTo(1 + DIRECTING.pushRareMax);
    expect(p.y).toBeLessThan(540); // toward the title zone at the top
    expect(at(m, land + 40)).toEqual(p);
    const sub = sbm.storyboardMoves(beats({move: 'zoom-detail', on: 'gear'}), {subjects: {gear: [1500, 500, 1700, 700]}})!;
    expect(at(sub, land).x).toBeGreaterThan(960);
  });
});

describe('the context and the hook', () => {
  const Probe: React.FC = () => {
    const sb = useStoryboard();
    const all = useSceneStoryboards();
    return <text>{sb ? sbm.storyboardSummary(sb) : 'none'}|{all.length}</text>;
  };
  it('outside a video there is no storyboard', () => {
    expect(bare(<Probe />)).toContain('none|0');
  });
  it('a beat gets its storyboard and the scene list', () => {
    const b = board({shot: 'wide', camera: 'static'});
    expect(html(<Probe />, {board: b, scene: [null, b]})).toContain('wide, static|2');
  });
});

describe('LiveMascot and the planned character', () => {
  const plan = (c: Record<string, unknown>, extra: Record<string, unknown> = {}): Storyboard => board({characters: [c], ...extra});
  it('with no storyboard it draws exactly as before (the context default, a null board)', () => {
    const before = bare(<LiveMascot keys={[[10, {expr: 'happy'}]]} />);
    expect(html(<LiveMascot keys={[[10, {expr: 'happy'}]]} />)).toBe(before);
    expect(html(<LiveMascot keys={[]} />, {board: board({shot: 'wide'})})).toBe(bare(<LiveMascot keys={[]} />));
  });
  it('takes the planned expression and pose as its starting state', () => {
    const planned = html(<LiveMascot keys={[]} />, {board: plan({expression: 'curious', pose: ['point', 'sit']})});
    expect(planned).not.toBe(bare(<LiveMascot keys={[]} />));
    expect(planned).toBe(bare(<LiveMascot keys={[[-100, {expr: 'curious', arms: 'point', legs: 'sit'}]]} />));
  });
  it('a key of the shot wins over the plan', () => {
    const keys: [number, {expr: 'grin'; arms: 'wave'}][] = [[0, {expr: 'grin', arms: 'wave'}]];
    expect(html(<LiveMascot keys={keys} />, {board: plan({expression: 'worried', pose: 'wave'})})).toBe(bare(<LiveMascot keys={keys} />));
  });
  it('takes the planned position unless the shot gives x', () => {
    expect(html(<LiveMascot keys={[]} />, {board: plan({position: 'right'})})).toBe(bare(<LiveMascot keys={[]} x={Z.mascotR.cx} />));
    expect(html(<LiveMascot keys={[]} x={600} />, {board: plan({position: 'right'})})).toBe(bare(<LiveMascot keys={[]} x={600} />));
    expect(html(<LiveMascot keys={[]} />, {board: plan({position: 'right'}), short: true})).toBe(bare(<LiveMascot keys={[]} x={sbm.positionX('right', true)!} />));
  });
  it('offscreen: not drawn, unless the shot places it', () => {
    expect(html(<LiveMascot keys={[]} />, {board: plan({position: 'offscreen'})})).toBe('<svg></svg>');
    expect(html(<LiveMascot keys={[]} x={700} />, {board: plan({position: 'offscreen'})})).toBe(bare(<LiveMascot keys={[]} x={700} />));
  });
  it('plays only its own character: a plain Character needs a cast', () => {
    const dog = board({characters: [{id: 'dog', expression: 'surprised'}]});
    expect(html(<LiveMascot keys={[]} />, {board: dog})).toBe(bare(<LiveMascot keys={[]} />));
    expect(html(<LiveMascot keys={[]} mascot={false} />, {board: plan({expression: 'surprised'})})).toBe(bare(<LiveMascot keys={[]} mascot={false} />));
    expect(html(<LiveMascot keys={[]} mascot={false} cast="dog" />, {board: dog})).toBe(bare(<LiveMascot keys={[[-100, {expr: 'surprised'}]]} mascot={false} />));
  });
  it('storyboardKeys turns a scene plan into stage keys', () => {
    const b = (i: number, off = 0) => i * 100 + off;
    const keys = storyboardKeys(b, [plan({expression: 'happy', position: 'center'}), null, plan({pose: 'wave', position: 'offscreen'}), board({shot: 'wide'})]);
    expect(keys).toEqual([[0, {expr: 'happy', x: Z.center.cx}], [200, {arms: 'wave'}]]);
  });
});

describe('StoryboardCam', () => {
  const kid = <circle r={5} />;
  const cam = (value: Partial<State>, props: Record<string, unknown> = {}, f = 50) =>
    html(<BeatCtx.Provider value={{d: 100, tail: 0}}><StoryboardCam {...props}>{kid}</StoryboardCam></BeatCtx.Provider>, value, f);
  it('draws its children unmoved without a storyboard camera, and when the scene films it', () => {
    const plain = bare(kid);
    expect(cam({})).toBe(plain);
    expect(cam({board: board({shot: 'wide'})})).toBe(plain);
    expect(cam({board: board({camera: 'push-in'}), filmed: true})).toBe(plain);
  });
  it('films the storyboard move over the beat', () => {
    const out = cam({board: board({camera: 'push-in'})}, {}, 100);
    expect(out).toContain(`scale(${1 + DIRECTING.pushMax})`);
  });
  it('a shot size frames the subject (frameOn) as the start', () => {
    const out = cam({board: board({shot: 'closeup'})}, {subject: [800, 300, 1100, 700], bounds: [-1000, -1000, 3000, 3000]}, 0);
    expect(out).toMatch(/scale\(2\.2/);
  });
});

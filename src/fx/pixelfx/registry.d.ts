// Types for registry.js (the vendored PixelFX code is plain JavaScript).
export type FxMeta = {
  name: string;
  desc?: string;
  tags?: string[];
  size: [number, number];
  origin: [number, number];
  duration: number;
  loop?: boolean;
  fps?: number;
  options?: Record<string, unknown>;
};
export type FxModule = {meta: FxMeta; draw?: (...a: unknown[]) => void; create?: (o: Record<string, unknown>) => unknown};
export type FxFrame = {w: number; h: number; ox: number; oy: number; color: Uint32Array; light: Uint32Array};
export type FxInstance = {
  meta: FxMeta;
  options: Record<string, unknown>;
  readonly t: number;
  update(dt: number): void;
  draw(frame: FxFrame, layer?: 'back' | 'front'): void;
  stop(): void;
  done(): boolean;
};
export type FxId = 'campfire' | 'fireflies' | 'rain' | 'snow' | 'cartoon-pow' | 'hit-spark' | 'poof' | 'confetti' | 'diamond-wipe' | 'iris';
export const PIXELFX: Record<FxId, FxModule>;
export function createFx(mod: FxModule, o?: Record<string, unknown>): FxInstance;
export function createFrame(w: number, h: number, ox?: number, oy?: number): FxFrame;
export function clearFrame(f: FxFrame): FxFrame;
export function composite(f: FxFrame, out: Uint8ClampedArray, bg?: number | Uint32Array | null, lightK?: number): Uint8ClampedArray;

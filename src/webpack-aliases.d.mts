export type AliasOptions = {
  /** The engine root (default: engineHome()). */
  home?: string;
  /** The video folder ("@video"). */
  videoDir?: string | null;
  /** The project theme folder ("@theme"); files it lacks fall back to themes/default. */
  themeDir?: string | null;
  /** Extra aliases, listed before the standard ones. */
  extra?: Record<string, string>;
};
export declare const engineHome: () => string;
export declare const hasThumbnails: (videoDir: string) => boolean;
export declare const aliases: (opts?: AliasOptions) => Record<string, string | string[]>;
/** A webpack override: the same config with the aliases and the engine's node_modules added to `resolve`. */
export declare const webpackOverride: (opts?: AliasOptions) => <C>(config: C) => C;

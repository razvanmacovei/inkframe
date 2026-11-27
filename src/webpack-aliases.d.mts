export type AliasOptions = {
  /** The engine root (default: engineHome()). */
  home?: string;
  /** The video folder ("@video"). */
  videoDir?: string | null;
  /** The project theme folder ("@theme"); files it lacks fall back to the base theme, then themes/default. */
  themeDir?: string | null;
  /** The base theme id (themes/<id>). Omitted: read from the video (baseThemeId). null: no base theme. */
  baseTheme?: string | null;
  /** Extra aliases, listed before the standard ones. */
  extra?: Record<string, string>;
};
export declare const engineHome: () => string;
export declare const hasThumbnails: (videoDir: string) => boolean;
/** Every folder of themes/ with an index.tsx or a tokens.json. */
export declare const engineThemeIds: (home?: string) => string[];
/** script.json "theme", else the "theme" of the video's profile in the config (default: INKFRAME_CONFIG), else null. */
export declare const baseThemeId: (o?: {videoDir?: string | null; script?: Record<string, unknown> | null; config?: Record<string, any> | null}) => string | null;
/** themes/<id>; throws naming the valid ids when it is not an engine theme. */
export declare const baseThemeDir: (id: string, home?: string) => string;
/** The theme folders, first match wins: project, base, default (deduplicated). */
export declare const themeLayers: (o?: {home?: string; themeDir?: string | null; baseDir?: string | null}) => string[];
export declare const aliases: (opts?: AliasOptions) => Record<string, string | string[]>;
/** A webpack override: the same config with the aliases and the engine's node_modules added to `resolve`. */
export declare const webpackOverride: (opts?: AliasOptions) => <C>(config: C) => C;

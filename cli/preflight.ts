// Checks a command makes before any work starts. The Python twin is tools/preflight.py.
import {spawnSync} from 'node:child_process';

export const FFMPEG_HINT = 'brew install ffmpeg (macOS; on Linux the ffmpeg package of the distribution)';

/** The tools of `tools` that do not run (`<tool> -version` fails or is not on PATH). */
export function missingTools(tools: string[] = ['ffmpeg', 'ffprobe'], run = (t: string) => spawnSync(t, ['-version'], {stdio: 'ignore'}).status === 0): string[] {
  return tools.filter((t) => !run(t));
}

/** The message when ffmpeg or ffprobe is missing, or null when both run. */
export function ffmpegProblem(what: string, missing = missingTools()): string | null {
  return missing.length ? `${what}: ${missing.join(' and ')} not found on PATH, nothing was done. Install it: ${FFMPEG_HINT}` : null;
}

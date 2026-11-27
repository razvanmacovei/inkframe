// What `import ... from '@theme'` gives shots in a bundle: every export of the project theme (the first
// layer with an index: project, base, default), with the theme slots on top, so a shot's <Mascot> gets
// the video's mascot props and falls back layer by layer like the engine's own (src/slots.tsx).
// The typecheck keeps the project index's own types for '@theme'.
export * from '@project-theme';
export {ChapterCard, EndCard, Mascot, Overlay, Wordmark} from './slots';

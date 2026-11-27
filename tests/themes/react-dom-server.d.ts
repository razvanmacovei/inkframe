// The one function of react-dom/server the theme tests use (the engine installs no @types/react-dom).
declare module 'react-dom/server' {
  import type {ReactElement} from 'react';
  export function renderToStaticMarkup(element: ReactElement): string;
}

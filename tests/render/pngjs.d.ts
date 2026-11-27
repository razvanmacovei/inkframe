// pngjs ships no types; this is the part the golden render test uses.
declare module 'pngjs' {
  export class PNG {
    width: number;
    height: number;
    data: Buffer;
    static sync: {read(buffer: Buffer): PNG; write(png: PNG): Buffer};
  }
}

type Image = {width: number; height: number; data: Uint8Array | Buffer};
/** The share (0..1) of pixels where any of R, G, B differs by more than `tol` levels; 1 when the sizes differ. */
export declare const diffFraction: (a: Image, b: Image, tol: number) => number;

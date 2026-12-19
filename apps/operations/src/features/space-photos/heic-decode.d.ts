declare module 'heic-decode' {
  type Image = {width: number; height: number; data: Uint8ClampedArray<ArrayBuffer>};
  type Frame = Pick<Image, 'width' | 'height'> & {decode(): Promise<Image>};
  export function all(input: {buffer: Uint8Array}): Promise<Frame[] & {dispose(): void}>;
}

/**
 * A canvas stand-in for the Node checks. Its 2D context accepts every call and property and
 * rasterises nothing; methods that return values return harmless ones. Entries receive it through
 * `ctx.createCanvas`, typed as an `HTMLCanvasElement`.
 */

function makeGradient() {
  return { addColorStop() {} };
}

function makeContext2D(canvas: StubCanvas): CanvasRenderingContext2D {
  const state: Record<string | symbol, unknown> = {
    canvas,
    fillStyle: "#000000",
    strokeStyle: "#000000",
    globalAlpha: 1,
    lineWidth: 1,
    font: "10px sans-serif",
  };
  const special: Record<string, (...args: unknown[]) => unknown> = {
    measureText: (text: unknown) => {
      const width = String(text).length * 6;
      return {
        width,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        actualBoundingBoxAscent: 8,
        actualBoundingBoxDescent: 2,
        fontBoundingBoxAscent: 8,
        fontBoundingBoxDescent: 2,
      };
    },
    createLinearGradient: makeGradient,
    createRadialGradient: makeGradient,
    createConicGradient: makeGradient,
    createPattern: () => ({ setTransform() {} }),
    getImageData: (_x: unknown, _y: unknown, w: unknown, h: unknown) => {
      const width = Math.max(1, Number(w) | 0);
      const height = Math.max(1, Number(h) | 0);
      return { width, height, data: new Uint8ClampedArray(width * height * 4), colorSpace: "srgb" };
    },
    createImageData: (w: unknown, h: unknown) => {
      const width = typeof w === "object" && w ? Number((w as { width: number }).width) : Number(w);
      const height = typeof w === "object" && w ? Number((w as { height: number }).height) : Number(h);
      return { width, height, data: new Uint8ClampedArray(Math.max(1, width * height * 4)), colorSpace: "srgb" };
    },
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, is2D: true, isIdentity: true }),
    getLineDash: () => [],
    isPointInPath: () => false,
    isPointInStroke: () => false,
    getContextAttributes: () => ({ alpha: true, desynchronized: false, colorSpace: "srgb", willReadFrequently: false }),
  };
  const noop = () => undefined;
  const proxy = new Proxy(state, {
    get(target, key) {
      if (typeof key === "string" && key in special) return special[key];
      if (key in target) return target[key];
      if (typeof key === "symbol") return undefined;
      return noop;
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
  return proxy as unknown as CanvasRenderingContext2D;
}

export class StubCanvas {
  width: number;
  height: number;
  readonly isStubCanvas = true;
  private context: CanvasRenderingContext2D | null = null;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  getContext(type: string): CanvasRenderingContext2D | null {
    if (type !== "2d") return null;
    if (!this.context) this.context = makeContext2D(this);
    return this.context;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

export function createStubCanvas(width: number, height: number): HTMLCanvasElement {
  return new StubCanvas(width, height) as unknown as HTMLCanvasElement;
}

/** Audio helpers for the WebCodecs path: channel downmix + streaming linear resampler. */

/** Downmix N planar channels to mono or stereo. */
export function downmix(planes: Float32Array[], outChannels: number): Float32Array[] {
  const n = planes[0].length;
  if (planes.length === outChannels) return planes;
  if (outChannels === 1) {
    const mono = new Float32Array(n);
    const g = 1 / planes.length;
    for (const p of planes) for (let i = 0; i < n; i++) mono[i] += p[i] * g;
    return [mono];
  }
  // outChannels === 2
  if (planes.length === 1) return [planes[0], planes[0].slice()];
  if (planes.length >= 6) {
    // ITU-R BS.775 style downmix, order: FL FR FC LFE SL SR
    const [fl, fr, fc, , sl, sr] = planes;
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    const k = 0.7071;
    const norm = 1 / (1 + k + k);
    for (let i = 0; i < n; i++) {
      L[i] = (fl[i] + k * fc[i] + k * sl[i]) * norm;
      R[i] = (fr[i] + k * fc[i] + k * sr[i]) * norm;
    }
    return [L, R];
  }
  return [planes[0], planes[1]];
}

/** Stateful linear resampler that works across chunk boundaries. */
export class LinearResampler {
  private readonly ratio: number;
  private pos = 0;
  private prev: number[];

  constructor(srcRate: number, dstRate: number, channels: number) {
    this.ratio = srcRate / dstRate;
    this.prev = new Array(channels).fill(0);
  }

  process(planes: Float32Array[]): Float32Array[] {
    const n = planes[0].length;
    if (n === 0) return planes.map(() => new Float32Array(0));
    const outLen = Math.max(0, Math.floor((n - 1 - this.pos) / this.ratio) + 1);
    const out = planes.map(() => new Float32Array(outLen));
    for (let c = 0; c < planes.length; c++) {
      const src = planes[c];
      const dst = out[c];
      const prev = this.prev[c];
      let p = this.pos;
      for (let j = 0; j < outLen; j++) {
        const i0 = Math.floor(p);
        const f = p - i0;
        const a = i0 < 0 ? prev : src[i0];
        const b = i0 + 1 < n ? src[i0 + 1] : a;
        dst[j] = a + (b - a) * f;
        p += this.ratio;
      }
      this.prev[c] = src[n - 1];
    }
    this.pos = this.pos + outLen * this.ratio - n;
    return out;
  }
}

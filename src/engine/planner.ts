import type { EngineKind, VideoMeta } from './types';

/**
 * Size-targeting planner.
 *
 * Guarantees (as far as a bitrate-driven encoder allows) that the output stays
 * under the requested size:
 *   effectiveBytes = targetMB * 1,000,000 * 0.95       (10 MB -> 9,500,000 bytes)
 *   totalBitrate   = effectiveBytes * 8 * 0.94 / durationSec   (container overhead)
 *   videoBitrate   = totalBitrate - audioBitrate
 * After encoding, the controller re-checks the real size and re-encodes with a
 * lower bitrate if it still overshoots (see compressor.ts).
 */

export const SAFETY_MARGIN = 0.95;
export const CONTAINER_OVERHEAD = 0.94;
/** Below this the result is unwatchable; we refuse and ask the user to trim. */
export const MIN_VIDEO_BITRATE = 60_000;

export type ResolutionChoice = 'auto' | 'original' | 1080 | 720 | 480 | 360;
export type FpsChoice = 'auto' | 'original' | 60 | 30;

export interface PlanInput {
  meta: VideoMeta;
  targetMB: number;
  durationSec: number;
  muteAudio: boolean;
  resolution: ResolutionChoice;
  fps: FpsChoice;
  engine: EngineKind;
}

export interface Plan {
  targetMB: number;
  /** Hard limit we verify against after encoding. */
  limitBytes: number;
  totalBitrate: number;
  videoBitrate: number;
  audioBitrate: number;
  width: number;
  height: number;
  /** Short side of the output, e.g. 720. */
  shortSide: number;
  fps: number;
  limitFps: boolean;
  downscaled: boolean;
  fpsReduced: boolean;
  /** Bitrate is so low that quality will be poor. */
  lowQuality: boolean;
  /** Target is unreachable for this duration. */
  impossible: boolean;
}

export function limitBytesFor(targetMB: number): number {
  return Math.floor(targetMB * 1_000_000 * SAFETY_MARGIN);
}

export function pickAudioBitrate(durationSec: number, totalBitrate: number): number {
  let tier: number;
  if (durationSec <= 60) tier = 128_000;
  else if (durationSec <= 180) tier = 96_000;
  else tier = 64_000;
  // Never let audio eat more than ~20% of a tiny budget.
  const cap = Math.max(32_000, Math.floor(totalBitrate * 0.2));
  return Math.min(tier, cap);
}

export const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Scale (w,h) so that the short side equals `shortSide` (never upscales). */
export function scaleToShortSide(w: number, h: number, shortSide: number): { width: number; height: number } {
  const srcShort = Math.min(w, h);
  const scale = Math.min(1, shortSide / srcShort);
  return { width: even(w * scale), height: even(h * scale) };
}

interface Rung {
  short: number;
  fps: number;
  minBitrate: number;
}

/**
 * Quality ladder for H.264. A rung is chosen when the video bitrate is at
 * least `minBitrate`; otherwise we step down (1080p -> 720p -> 480p -> 360p,
 * 60fps -> 30fps) to avoid blocky artifacts.
 */
const LADDER: Rung[] = [
  { short: 1080, fps: 60, minBitrate: 6_000_000 },
  { short: 1080, fps: 30, minBitrate: 3_800_000 },
  { short: 720, fps: 60, minBitrate: 3_000_000 },
  { short: 720, fps: 30, minBitrate: 1_800_000 },
  { short: 480, fps: 30, minBitrate: 800_000 },
  { short: 360, fps: 30, minBitrate: 0 },
];

/** The WASM engine is single-threaded and slow, so cap it lower for speed. */
const WASM_MAX_SHORT = 720;

export function makePlan(input: PlanInput): Plan {
  const { meta, targetMB, muteAudio, engine } = input;
  const durationSec = Math.max(0.1, input.durationSec);
  const limitBytes = limitBytesFor(targetMB);
  const totalBitrate = Math.floor((limitBytes * 8 * CONTAINER_OVERHEAD) / durationSec);

  const audioWanted = !muteAudio && meta.hasAudio !== false;
  const audioBitrate = audioWanted ? pickAudioBitrate(durationSec, totalBitrate) : 0;
  const videoBitrate = Math.max(0, totalBitrate - audioBitrate);

  const srcW = meta.width;
  const srcH = meta.height;
  const srcShort = Math.min(srcW, srcH);
  const srcFps = meta.fps ?? 30;
  const maxShort = engine === 'wasm' ? Math.min(srcShort, WASM_MAX_SHORT) : srcShort;

  let shortSide: number;
  let fps: number;

  if (input.resolution === 'auto' || input.fps === 'auto') {
    // Find the best rung that fits within source limits and the bitrate.
    const candidates = LADDER.filter((r) => r.fps <= Math.max(30, Math.round(srcFps)));
    let chosen: Rung = candidates[candidates.length - 1];
    for (const r of candidates) {
      const effShort = Math.min(r.short, maxShort);
      // Scale the requirement by the actual pixel count when the source is smaller.
      const pixelRatio = (effShort * effShort) / (r.short * r.short);
      if (videoBitrate >= r.minBitrate * pixelRatio) {
        chosen = r;
        break;
      }
    }
    shortSide = Math.min(chosen.short, maxShort);
    fps = chosen.fps;
  } else {
    shortSide = maxShort;
    fps = srcFps;
  }

  // Manual overrides.
  if (input.resolution === 'original') shortSide = srcShort;
  else if (typeof input.resolution === 'number') shortSide = Math.min(input.resolution, srcShort);

  if (input.fps === 'original') fps = srcFps;
  else if (typeof input.fps === 'number') fps = Math.min(input.fps, srcFps);

  fps = Math.max(1, Math.round(Math.min(fps, srcFps)));
  const { width, height } = scaleToShortSide(srcW, srcH, shortSide);
  const outShort = Math.min(width, height);

  const pixelsPerSec = width * height * fps;
  const bitsPerPixel = videoBitrate / Math.max(1, pixelsPerSec);

  return {
    targetMB,
    limitBytes,
    totalBitrate,
    videoBitrate,
    audioBitrate,
    width,
    height,
    shortSide: outShort,
    fps,
    limitFps: meta.fps === null ? fps < 60 : fps < Math.round(srcFps),
    downscaled: outShort < srcShort,
    fpsReduced: meta.fps !== null && fps < Math.round(srcFps),
    lowQuality: bitsPerPixel < 0.03 || videoBitrate < 250_000,
    impossible: videoBitrate < MIN_VIDEO_BITRATE,
  };
}

/** Pick an AVC codec string with a level that fits the resolution & fps. */
export function avcLevelHex(width: number, height: number, fps: number): string {
  const mbs = Math.ceil(width / 16) * Math.ceil(height / 16);
  const mbps = mbs * fps;
  const levels: Array<[string, number, number]> = [
    ['1e', 1620, 40500], // 3.0
    ['1f', 3600, 108000], // 3.1
    ['20', 5120, 216000], // 3.2
    ['28', 8192, 245760], // 4.0
    ['2a', 8704, 522240], // 4.2
    ['32', 22080, 589824], // 5.0
    ['33', 36864, 983040], // 5.1
    ['34', 36864, 2073600], // 5.2
  ];
  for (const [hex, maxFs, maxMbps] of levels) {
    if (mbs <= maxFs && mbps <= maxMbps) return hex;
  }
  return '34';
}

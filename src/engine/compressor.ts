import { makePlan, MIN_VIDEO_BITRATE, scaleToShortSide, type Plan, type PlanInput } from './planner';
import { runFfmpeg } from './wasm/ffmpegEngine';
import {
  CancelledError,
  type EncodeSettings,
  type EngineKind,
  type EngineProgress,
  type VideoMeta,
} from './types';
import type { WorkerRequest, WorkerResponse } from './webcodecs/worker';

export function createEngineWorker(): Worker {
  return new Worker(new URL('./webcodecs/worker.ts', import.meta.url), { type: 'module' });
}

export function webCodecsAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    'VideoEncoder' in window &&
    'VideoDecoder' in window &&
    'VideoFrame' in window &&
    'OffscreenCanvas' in window
  );
}

/** Choose the engine we expect to use for this file (UI badge). */
export function preferredEngine(meta: VideoMeta | null): EngineKind {
  return webCodecsAvailable() && meta?.mp4Parsable ? 'webcodecs' : 'wasm';
}

/** Probe an MP4/MOV in a worker. Rejects for non-MP4 containers. */
export function probeMp4(file: File): Promise<VideoMeta> {
  return new Promise((resolve, reject) => {
    const w = createEngineWorker();
    const timer = setTimeout(() => {
      w.terminate();
      reject(new Error('Probe timeout'));
    }, 30_000);
    w.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      if (m.type === 'probe-result') resolve(m.meta);
      else if (m.type === 'error') reject(new Error(m.message));
      else return;
      clearTimeout(timer);
      w.terminate();
    };
    w.onerror = (e) => {
      clearTimeout(timer);
      w.terminate();
      reject(new Error(e.message || 'Worker error'));
    };
    w.postMessage({ type: 'probe', file } satisfies WorkerRequest);
  });
}

interface WebCodecsHandle {
  promise: Promise<Blob>;
  cancel: () => void;
}

function runWebCodecs(file: File, settings: EncodeSettings, onProgress: (p: EngineProgress) => void): WebCodecsHandle {
  const w = createEngineWorker();
  let rejectFn: (e: Error) => void = () => {};
  const promise = new Promise<Blob>((resolve, reject) => {
    rejectFn = reject;
    w.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      if (m.type === 'progress') onProgress(m);
      else if (m.type === 'done') {
        w.terminate();
        resolve(new Blob([m.buffer], { type: 'video/mp4' }));
      } else if (m.type === 'error') {
        w.terminate();
        reject(new Error(m.message));
      }
    };
    w.onerror = (e) => {
      w.terminate();
      reject(new Error(e.message || 'Worker crashed'));
    };
    w.postMessage({ type: 'encode', file, settings } satisfies WorkerRequest);
  });
  return {
    promise,
    cancel: () => {
      w.terminate();
      rejectFn(new CancelledError());
    },
  };
}

export interface JobProgress extends EngineProgress {
  pass: number;
  engine: EngineKind;
  /** Non-null while the WASM core is downloading (0..1). */
  loadingEngine: number | null;
}

export interface JobResult {
  blob: Blob;
  engine: EngineKind;
  plan: Plan;
  passes: number;
  overTarget: boolean;
  fellBack: boolean;
  fallbackReason?: string;
}

export interface CompressionJob {
  promise: Promise<JobResult>;
  cancel: () => void;
}

const MAX_PASSES = 5;
/** Short-side rungs used when the encoder cannot reach the bitrate. */
const STEP_DOWN = [1080, 720, 540, 480, 360, 270, 240, 180, 144];

/**
 * Orchestrates: engine choice -> encode -> verify size -> re-encode smaller if
 * needed. Falls back from WebCodecs to ffmpeg.wasm on any engine error.
 */
export function startCompression(
  file: File,
  planInput: Omit<PlanInput, 'engine'>,
  trim: { startSec: number; endSec: number },
  onProgress: (p: JobProgress) => void,
): CompressionJob {
  let cancelled = false;
  let cancelCurrent: (() => void) | null = null;

  const promise = (async (): Promise<JobResult> => {
    let engine = preferredEngine(planInput.meta);
    let plan = makePlan({ ...planInput, engine });
    let fellBack = false;
    let fallbackReason: string | undefined;
    let videoBitrate = plan.videoBitrate;
    const duration = Math.max(0.1, trim.endSec - trim.startSec);
    let pass = 1;
    let last: Blob | null = null;
    let lastPlan: Plan | null = null;

    while (pass <= MAX_PASSES) {
      if (cancelled) throw new CancelledError();
      const settings: EncodeSettings = {
        startSec: trim.startSec,
        endSec: trim.endSec,
        width: plan.width,
        height: plan.height,
        fps: plan.fps,
        videoBitrate,
        audioBitrate: plan.audioBitrate,
        limitFps: plan.limitFps,
      };
      const currentPass = pass;
      const report = (p: EngineProgress, loadingEngine: number | null = null) =>
        onProgress({ ...p, pass: currentPass, engine, loadingEngine });
      report({ ratio: 0, processedSec: 0, frames: 0 });

      let blob: Blob;
      if (engine === 'webcodecs') {
        const h = runWebCodecs(file, settings, (p) => report(p));
        cancelCurrent = h.cancel;
        try {
          blob = await h.promise;
        } catch (e) {
          if (cancelled || e instanceof CancelledError) throw new CancelledError();
          // Any WebCodecs failure -> automatic fallback, never stop with an error.
          console.warn('[ClipFit] WebCodecs failed, falling back to WASM:', e);
          fellBack = true;
          fallbackReason = (e as Error).message;
          engine = 'wasm';
          plan = makePlan({ ...planInput, engine });
          videoBitrate = plan.videoBitrate;
          continue; // same pass number, new engine
        }
      } else {
        const h = runFfmpeg(
          file,
          settings,
          planInput.meta.fps !== null,
          (p) => report(p),
          (r) => report({ ratio: 0, processedSec: 0, frames: 0 }, r),
        );
        cancelCurrent = h.cancel;
        try {
          blob = await h.promise;
        } catch (e) {
          if (cancelled) throw new CancelledError();
          throw e;
        }
      }
      cancelCurrent = null;
      last = blob;

      const used = { ...plan, videoBitrate };
      if (blob.size <= plan.limitBytes) {
        return { blob, engine, plan: used, passes: pass, overTarget: false, fellBack, fallbackReason };
      }
      lastPlan = used;
      if (pass >= MAX_PASSES) break;

      // Overshoot. Compare with what we asked for: a large overshoot means the
      // encoder hit its quality floor (high-entropy content such as grain or
      // confetti), so lowering the bitrate alone won't help -> also step down
      // resolution / fps. Otherwise just shave the excess bits off.
      const expectedBytes = ((videoBitrate + plan.audioBitrate) * duration) / 8;
      const overshoot = blob.size / Math.max(1, expectedBytes);
      const excessBits = ((blob.size - plan.limitBytes * 0.96) * 8) / duration;
      videoBitrate = Math.max(MIN_VIDEO_BITRATE, Math.floor(Math.min(videoBitrate * 0.85, videoBitrate - excessBits)));
      if (overshoot > 1.2 || videoBitrate === MIN_VIDEO_BITRATE) {
        const shortSide = Math.min(plan.width, plan.height);
        const nextShort = STEP_DOWN.find((s) => s < shortSide) ?? Math.max(96, Math.floor(shortSide * 0.7));
        const scaled = scaleToShortSide(plan.width, plan.height, nextShort);
        const fps = Math.min(plan.fps, 30);
        plan = {
          ...plan,
          ...scaled,
          shortSide: Math.min(scaled.width, scaled.height),
          fps,
          limitFps: plan.limitFps || fps < plan.fps,
          downscaled: true,
          fpsReduced: plan.fpsReduced || fps < plan.fps,
        };
      }
      pass++;
    }

    if (!last || !lastPlan) throw new Error('Compression failed');
    return {
      blob: last,
      engine,
      plan: lastPlan,
      passes: Math.min(pass, MAX_PASSES),
      overTarget: last.size > plan.limitBytes,
      fellBack,
      fallbackReason,
    };
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      cancelCurrent?.();
    },
  };
}

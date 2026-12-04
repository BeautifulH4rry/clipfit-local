import { FFmpeg, FFFSType } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import type { EncodeSettings, EngineProgress } from '../types';

/**
 * Fallback engine: single-thread ffmpeg.wasm (no SharedArrayBuffer, so no
 * COOP/COEP headers needed). ffmpeg itself runs inside the worker that
 * @ffmpeg/ffmpeg spawns, so the UI never blocks.
 *
 * The core (~31 MB wasm, GPL-2.0-or-later because it bundles x264) is NOT
 * bundled with the app: it is fetched from a CDN only when this fallback
 * actually runs. This also keeps every deployed file under Cloudflare Pages'
 * 25 MiB per-file limit.
 */
const CORE_VERSION = '0.12.10';
const CORE_BASE = `https://cdn.jsdelivr.net/npm/@ffmpeg/core@${CORE_VERSION}/dist/esm`;

let coreUrls: Promise<{ coreURL: string; wasmURL: string }> | null = null;

/** Approximate size of ffmpeg-core.wasm, used when the CDN sends no usable Content-Length. */
const WASM_SIZE_HINT = 32_100_000;
let progressListener: ((ratio: number) => void) | undefined;

/**
 * Streaming download with progress. (@ffmpeg/util's built-in progress download
 * breaks on compressed CDN responses, so we do it ourselves.)
 */
async function blobUrlWithProgress(url: string, mime: string, onProgress?: (r: number) => void): Promise<string> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Failed to download ${url} (${res.status})`);
  const len = Number(res.headers.get('content-length')) || 0;
  const total = len > WASM_SIZE_HINT / 2 ? len : WASM_SIZE_HINT;
  const reader = res.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value as Uint8Array<ArrayBuffer>);
    received += value.length;
    onProgress?.(Math.min(0.99, received / total));
  }
  onProgress?.(1);
  return URL.createObjectURL(new Blob(chunks, { type: mime }));
}

function loadCoreUrls(onLoadProgress?: (ratio: number) => void) {
  progressListener = onLoadProgress;
  if (!coreUrls) {
    coreUrls = (async () => {
      const coreURL = await toBlobURL(`${CORE_BASE}/ffmpeg-core.js`, 'text/javascript');
      const wasmURL = await blobUrlWithProgress(`${CORE_BASE}/ffmpeg-core.wasm`, 'application/wasm', (r) =>
        progressListener?.(r),
      );
      return { coreURL, wasmURL };
    })();
    coreUrls.catch(() => {
      coreUrls = null; // allow retry after a network failure
    });
  }
  return coreUrls;
}

export interface WasmRunHandle {
  promise: Promise<Blob>;
  cancel: () => void;
}

const parseTime = (h: string, m: string, s: string) => Number(h) * 3600 + Number(m) * 60 + Number(s);

export function runFfmpeg(
  file: File,
  s: EncodeSettings,
  sourceFpsKnown: boolean,
  onProgress: (p: EngineProgress) => void,
  onLoading: (ratio: number | null) => void,
): WasmRunHandle {
  const ffmpeg = new FFmpeg();
  let cancelled = false;
  const duration = Math.max(0.1, s.endSec - s.startSec);

  const promise = (async () => {
    onLoading(0);
    const urls = await loadCoreUrls((r) => onLoading(r));
    if (cancelled) throw new Error('Cancelled');
    await ffmpeg.load(urls);
    onLoading(null);

    let frames = 0;
    ffmpeg.on('log', ({ message }) => {
      const fm = /frame=\s*(\d+)/.exec(message);
      if (fm) frames = Number(fm[1]);
      const tm = /time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message);
      if (tm) {
        const t = parseTime(tm[1], tm[2], tm[3]);
        onProgress({ ratio: Math.min(1, t / duration), processedSec: Math.min(t, duration), frames });
      }
    });

    // Prefer WORKERFS (no copy of the whole file into wasm memory).
    const ext = (file.name.split('.').pop() || 'mp4').toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp4';
    let inputPath: string;
    try {
      await ffmpeg.createDir('/input');
      await ffmpeg.mount(FFFSType.WORKERFS, { blobs: [{ name: `source.${ext}`, data: file }] }, '/input');
      inputPath = `/input/source.${ext}`;
    } catch {
      inputPath = `source.${ext}`;
      await ffmpeg.writeFile(inputPath, await fetchFile(file));
    }

    const filters = [`scale=${s.width}:${s.height}:flags=bicubic`];
    const fpsArgs: string[] = [];
    if (s.limitFps) {
      if (sourceFpsKnown) filters.push(`fps=${s.fps}`);
      else fpsArgs.push('-fpsmax', String(s.fps));
    }
    const vb = Math.max(50_000, Math.floor(s.videoBitrate));
    const args = [
      '-hide_banner',
      '-ss', s.startSec.toFixed(3),
      '-i', inputPath,
      '-t', duration.toFixed(3),
      '-map', '0:v:0',
      ...(s.audioBitrate > 0 ? ['-map', '0:a:0?'] : []),
      '-vf', filters.join(','),
      ...fpsArgs,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-profile:v', 'high',
      '-pix_fmt', 'yuv420p',
      '-b:v', String(vb),
      '-maxrate', String(Math.floor(vb * 1.3)),
      '-bufsize', String(Math.floor(vb * 2)),
      ...(s.audioBitrate > 0
        ? ['-c:a', 'aac', '-b:a', String(s.audioBitrate), '-ac', '2', '-ar', '48000']
        : ['-an']),
      '-movflags', '+faststart',
      '-y', 'output.mp4',
    ];

    const code = await ffmpeg.exec(args);
    if (cancelled) throw new Error('Cancelled');
    if (code !== 0) throw new Error(`ffmpeg exited with code ${code}`);
    const data = await ffmpeg.readFile('output.mp4');
    if (typeof data === 'string') throw new Error('Unexpected ffmpeg output');
    onProgress({ ratio: 1, processedSec: duration, frames });
    const blob = new Blob([data as Uint8Array<ArrayBuffer>], { type: 'video/mp4' });
    ffmpeg.terminate();
    return blob;
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      try {
        ffmpeg.terminate();
      } catch {
        /* ignore */
      }
    },
  };
}

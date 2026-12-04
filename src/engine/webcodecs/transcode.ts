import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import type { Sample } from 'mp4box';
import { avcLevelHex } from '../planner';
import { UnsupportedByWebCodecsError, type EncodeSettings, type EngineProgress } from '../types';
import { ByteReader, demux, sampleTimeUs, type DemuxedAudio, type DemuxedVideo } from './demux';
import { downmix, LinearResampler } from './audio';

/**
 * WebCodecs transcoder: mp4box (demux) -> VideoDecoder/AudioDecoder ->
 * (resize / fps limit / downmix / resample) -> VideoEncoder(H.264)/AudioEncoder(AAC)
 * -> mp4-muxer (fastStart: 'in-memory').
 *
 * Rules that prevent the classic crashes:
 *  - output width/height are always even
 *  - every VideoFrame / AudioData is closed right after use
 *  - output is H.264 + AAC (mp4a.40.2) in MP4
 */

const MAX_VIDEO_QUEUE = 8;
const MAX_AUDIO_QUEUE = 24;

const evenDown = (n: number) => Math.max(2, Math.floor(n / 2) * 2);

async function pickVideoEncoderConfig(width: number, height: number, fps: number, bitrate: number): Promise<VideoEncoderConfig> {
  const level = avcLevelHex(width, height, fps);
  const profiles = ['6400', '4d00', '4200']; // High, Main, Baseline
  const accel: HardwareAcceleration[] = ['prefer-hardware', 'no-preference'];
  const modes: Array<VideoEncoderBitrateMode | undefined> = ['constant', 'variable', undefined];
  for (const hw of accel) {
    for (const mode of modes) {
      for (const p of profiles) {
        const cfg: VideoEncoderConfig = {
          codec: `avc1.${p}${level}`,
          width,
          height,
          bitrate,
          framerate: fps,
          latencyMode: 'quality',
          avc: { format: 'avc' },
          hardwareAcceleration: hw,
        };
        if (mode) cfg.bitrateMode = mode;
        try {
          const res = await VideoEncoder.isConfigSupported(cfg);
          if (res.supported) return cfg;
        } catch {
          /* try next */
        }
      }
    }
  }
  throw new UnsupportedByWebCodecsError(`H.264 encoding ${width}x${height}@${fps} is not supported`);
}

async function pickAudioEncoderConfig(sampleRate: number, channels: number, bitrate: number): Promise<AudioEncoderConfig> {
  if (typeof AudioEncoder === 'undefined') throw new UnsupportedByWebCodecsError('AudioEncoder unavailable');
  // Some platform AAC encoders (e.g. Media Foundation) only accept fixed bitrates.
  const candidates = Array.from(new Set([bitrate, 96_000, 128_000, 64_000, 160_000]));
  for (const b of candidates) {
    const cfg: AudioEncoderConfig = { codec: 'mp4a.40.2', sampleRate, numberOfChannels: channels, bitrate: b };
    try {
      const res = await AudioEncoder.isConfigSupported(cfg);
      if (res.supported) return cfg;
    } catch {
      /* try next */
    }
  }
  throw new UnsupportedByWebCodecsError('AAC encoding is not supported in this browser');
}

interface Job {
  kind: 'v' | 'a';
  sample: Sample;
  timeUs: number;
}

export async function transcodeWebCodecs(
  file: File,
  s: EncodeSettings,
  onProgress: (p: EngineProgress) => void,
): Promise<ArrayBuffer> {
  if (typeof VideoDecoder === 'undefined' || typeof VideoEncoder === 'undefined' || typeof OffscreenCanvas === 'undefined') {
    throw new UnsupportedByWebCodecsError('WebCodecs unavailable');
  }

  let dm;
  try {
    dm = await demux(file);
  } catch (e) {
    throw new UnsupportedByWebCodecsError(`Demux failed: ${(e as Error).message}`);
  }
  const v: DemuxedVideo | undefined = dm.video;
  if (!v || v.samples.length === 0) throw new UnsupportedByWebCodecsError('No video track');

  const a: DemuxedAudio | undefined = s.audioBitrate > 0 && dm.audio && dm.audio.samples.length ? dm.audio : undefined;

  const startUs = s.startSec * 1e6;
  const endUs = s.endSec * 1e6;
  const durationUs = Math.max(1, endUs - startUs);

  /* ---------------- Video decoder ---------------- */
  const decCfg: VideoDecoderConfig = {
    codec: v.codec,
    codedWidth: v.codedWidth,
    codedHeight: v.codedHeight,
    description: v.description,
    hardwareAcceleration: 'no-preference',
  };
  const decSupport = await VideoDecoder.isConfigSupported(decCfg).catch(() => ({ supported: false }));
  if (!decSupport.supported) throw new UnsupportedByWebCodecsError(`Cannot decode ${v.codec}`);

  /* ---------------- Audio (configure first: actual bitrate may differ) ---------------- */
  let audioEncCfg: AudioEncoderConfig | null = null;
  let audioDecCfg: AudioDecoderConfig | null = null;
  let outRate = 48000;
  let outCh = 2;
  if (a) {
    if (typeof AudioDecoder === 'undefined') throw new UnsupportedByWebCodecsError('AudioDecoder unavailable');
    audioDecCfg = { codec: a.codec, sampleRate: a.sampleRate, numberOfChannels: a.channels, description: a.description };
    const ads = await AudioDecoder.isConfigSupported(audioDecCfg).catch(() => ({ supported: false }));
    if (!ads.supported) throw new UnsupportedByWebCodecsError(`Cannot decode audio ${a.codec}`);
    outRate = a.sampleRate === 44100 || a.sampleRate === 48000 ? a.sampleRate : 48000;
    outCh = Math.min(2, Math.max(1, a.channels));
    audioEncCfg = await pickAudioEncoderConfig(outRate, outCh, s.audioBitrate);
  }
  const audioExtra = audioEncCfg ? (audioEncCfg.bitrate ?? s.audioBitrate) - s.audioBitrate : 0;
  const videoBitrate = Math.max(50_000, s.videoBitrate - Math.max(0, audioExtra));

  /* ---------------- Video encoder ---------------- */
  // s.width/height are display dimensions; encode in coded orientation and let
  // the MP4 matrix carry the rotation (like phones do).
  const rotated = v.rotation === 90 || v.rotation === 270;
  const encW = evenDown(rotated ? s.height : s.width);
  const encH = evenDown(rotated ? s.width : s.height);
  const fps = Math.max(1, s.fps);
  const encCfg = await pickVideoEncoderConfig(encW, encH, fps, videoBitrate);

  /* ---------------- Muxer ---------------- */
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: encW, height: encH, rotation: v.rotation },
    audio: audioEncCfg ? { codec: 'aac', numberOfChannels: outCh, sampleRate: outRate } : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'cross-track-offset',
  });

  let fatal: Error | null = null;
  const fail = (e: unknown) => {
    if (!fatal) fatal = e instanceof Error ? e : new Error(String(e));
  };

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: fail,
  });
  videoEncoder.configure(encCfg);

  const canvas = new OffscreenCanvas(encW, encH);
  const ctx = canvas.getContext('2d', { alpha: false }) as OffscreenCanvasRenderingContext2D | null;
  if (!ctx) throw new UnsupportedByWebCodecsError('OffscreenCanvas 2D unavailable');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const frameIntervalUs = 1e6 / fps;
  const keyEvery = Math.max(1, Math.round(fps * 2));
  let nextKeepUs = startUs;
  let framesOut = 0;
  let lastOutUs = 0;

  const videoDecoder = new VideoDecoder({
    output: (frame) => {
      try {
        if (fatal) return;
        const ts = frame.timestamp;
        if (ts < startUs - 1000 || ts >= endUs) return;
        if (s.limitFps) {
          if (ts + frameIntervalUs * 0.1 < nextKeepUs) return; // drop to reach target fps
          nextKeepUs += frameIntervalUs;
          while (nextKeepUs <= ts) nextKeepUs += frameIntervalUs;
        }
        const outTs = Math.max(0, Math.round(ts - startUs));
        const duration = s.limitFps ? Math.round(frameIntervalUs) : (frame.duration ?? Math.round(frameIntervalUs));
        let out: VideoFrame;
        if (frame.displayWidth === encW && frame.displayHeight === encH) {
          out = new VideoFrame(frame, { timestamp: outTs, duration });
        } else {
          ctx.drawImage(frame, 0, 0, encW, encH);
          out = new VideoFrame(canvas, { timestamp: outTs, duration });
        }
        try {
          videoEncoder.encode(out, { keyFrame: framesOut % keyEvery === 0 });
        } finally {
          out.close(); // encoder keeps its own clone
        }
        framesOut++;
        lastOutUs = outTs;
      } catch (e) {
        fail(e);
      } finally {
        frame.close(); // release decoder surface immediately
      }
    },
    error: fail,
  });
  videoDecoder.configure(decCfg);

  /* ---------------- Audio pipeline ---------------- */
  let audioDecoder: AudioDecoder | null = null;
  let audioEncoder: AudioEncoder | null = null;
  if (a && audioEncCfg && audioDecCfg) {
    const enc = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: fail,
    });
    enc.configure(audioEncCfg);
    audioEncoder = enc;

    let resampler: LinearResampler | null = null;
    let resamplerRate = 0;
    let samplesOut = 0;
    let firstOutUs: number | null = null;

    audioDecoder = new AudioDecoder({
      output: (data) => {
        try {
          if (fatal) return;
          const srcRate = data.sampleRate;
          const n = data.numberOfFrames;
          const tsUs = data.timestamp;
          const skip = Math.max(0, Math.round(((startUs - tsUs) * srcRate) / 1e6));
          const keepEnd = Math.min(n, Math.round(((endUs - tsUs) * srcRate) / 1e6));
          if (keepEnd <= skip) return;

          const planes: Float32Array[] = [];
          for (let c = 0; c < data.numberOfChannels; c++) {
            const buf = new Float32Array(n);
            data.copyTo(buf, { planeIndex: c, format: 'f32-planar' });
            planes.push(skip > 0 || keepEnd < n ? buf.subarray(skip, keepEnd) : buf);
          }
          let mixed = downmix(planes, outCh);
          if (srcRate !== outRate) {
            if (!resampler || resamplerRate !== srcRate) {
              resampler = new LinearResampler(srcRate, outRate, outCh);
              resamplerRate = srcRate;
            }
            mixed = resampler.process(mixed);
          }
          const len = mixed[0].length;
          if (len === 0) return;
          if (firstOutUs === null) firstOutUs = Math.max(0, tsUs + (skip / srcRate) * 1e6 - startUs);
          const planar = new Float32Array(len * outCh);
          for (let c = 0; c < outCh; c++) planar.set(mixed[c], c * len);
          const out = new AudioData({
            format: 'f32-planar',
            sampleRate: outRate,
            numberOfFrames: len,
            numberOfChannels: outCh,
            timestamp: Math.round(firstOutUs + (samplesOut / outRate) * 1e6),
            data: planar,
          });
          samplesOut += len;
          try {
            enc.encode(out);
          } finally {
            out.close();
          }
        } catch (e) {
          fail(e);
        } finally {
          data.close();
        }
      },
      error: fail,
    });
    audioDecoder.configure(audioDecCfg);
  }

  /* ---------------- Build sample job list ---------------- */
  const jobs: Job[] = [];
  // Video: start from the last keyframe at/before the trim start.
  let firstIdx = 0;
  for (let i = 0; i < v.samples.length; i++) {
    const smp = v.samples[i];
    if (smp.is_sync && sampleTimeUs(v, smp.cts) <= startUs) firstIdx = i;
    if (sampleTimeUs(v, smp.dts) > startUs) break;
  }
  const videoCutoffUs = endUs + 500_000; // allow B-frame reordering past the end
  for (let i = firstIdx; i < v.samples.length; i++) {
    const smp = v.samples[i];
    const dtsUs = sampleTimeUs(v, smp.dts);
    if (dtsUs > videoCutoffUs) break;
    jobs.push({ kind: 'v', sample: smp, timeUs: dtsUs });
  }
  if (a) {
    for (const smp of a.samples) {
      const t = sampleTimeUs(a, smp.cts);
      const dur = (smp.duration / a.timescale) * 1e6;
      if (t + dur < startUs) continue;
      if (t > endUs) break;
      jobs.push({ kind: 'a', sample: smp, timeUs: t });
    }
  }
  jobs.sort((x, y) => x.timeUs - y.timeUs);

  /* ---------------- Feed with backpressure ---------------- */
  let wake: (() => void) | null = null;
  const poke = () => {
    const w = wake;
    wake = null;
    w?.();
  };
  videoDecoder.addEventListener('dequeue', poke);
  videoEncoder.addEventListener('dequeue', poke);
  audioDecoder?.addEventListener('dequeue', poke);
  audioEncoder?.addEventListener('dequeue', poke);
  const tick = () =>
    new Promise<void>((resolve) => {
      wake = resolve;
      setTimeout(poke, 8);
    });
  const congested = () =>
    videoDecoder.decodeQueueSize > MAX_VIDEO_QUEUE ||
    videoEncoder.encodeQueueSize > MAX_VIDEO_QUEUE ||
    (audioDecoder !== null && audioDecoder.decodeQueueSize > MAX_AUDIO_QUEUE) ||
    (audioEncoder !== null && audioEncoder.encodeQueueSize > MAX_AUDIO_QUEUE);

  const vReader = new ByteReader(file);
  const aReader = new ByteReader(file);
  let lastReport = 0;
  const report = (force = false) => {
    const now = performance.now();
    if (!force && now - lastReport < 120) return;
    lastReport = now;
    onProgress({
      ratio: Math.min(1, lastOutUs / durationUs),
      processedSec: lastOutUs / 1e6,
      frames: framesOut,
    });
  };

  const closeAll = () => {
    for (const c of [videoDecoder, videoEncoder, audioDecoder, audioEncoder]) {
      try {
        if (c && c.state !== 'closed') c.close();
      } catch {
        /* ignore */
      }
    }
  };

  try {
    for (const job of jobs) {
      if (fatal) throw fatal;
      while (congested() && !fatal) await tick();
      if (fatal) throw fatal;
      const smp = job.sample;
      if (job.kind === 'v') {
        const data = await vReader.read(smp.offset, smp.size);
        videoDecoder.decode(
          new EncodedVideoChunk({
            type: smp.is_sync ? 'key' : 'delta',
            timestamp: Math.round(sampleTimeUs(v, smp.cts)),
            duration: Math.round((smp.duration / v.timescale) * 1e6),
            data,
          }),
        );
      } else if (audioDecoder && a) {
        const data = await aReader.read(smp.offset, smp.size);
        audioDecoder.decode(
          new EncodedAudioChunk({
            type: 'key',
            timestamp: Math.round(sampleTimeUs(a, smp.cts)),
            duration: Math.round((smp.duration / a.timescale) * 1e6),
            data,
          }),
        );
      }
      report();
    }

    await videoDecoder.flush();
    if (audioDecoder) await audioDecoder.flush();
    if (fatal) throw fatal;
    await videoEncoder.flush();
    if (audioEncoder) await audioEncoder.flush();
    if (fatal) throw fatal;
    if (framesOut === 0) throw new Error('No video frames in the selected range');

    lastOutUs = durationUs;
    report(true);
    muxer.finalize();
    return target.buffer;
  } finally {
    closeAll();
  }
}

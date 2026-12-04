export type EngineKind = 'webcodecs' | 'wasm';

/** Metadata gathered from the source file (display orientation already applied). */
export interface VideoMeta {
  fileName: string;
  fileSize: number;
  durationSec: number;
  /** Display width (after rotation). */
  width: number;
  /** Display height (after rotation). */
  height: number;
  /** null when unknown (e.g. WebM without demuxer info). */
  fps: number | null;
  /** null when unknown. */
  hasAudio: boolean | null;
  videoCodec: string | null;
  audioCodec: string | null;
  /** True when the file is an MP4/MOV that mp4box could parse. */
  mp4Parsable: boolean;
}

/** Final encode settings handed to an engine. */
export interface EncodeSettings {
  startSec: number;
  endSec: number;
  /** Output display size (even numbers). */
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  /** 0 = no audio track in output. */
  audioBitrate: number;
  /** When true, reduce fps by dropping frames to `fps`. */
  limitFps: boolean;
}

export interface EngineProgress {
  /** 0..1 */
  ratio: number;
  /** Seconds of output media processed. */
  processedSec: number;
  frames: number;
}

export interface EngineResult {
  blob: Blob;
  engine: EngineKind;
}

export class UnsupportedByWebCodecsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedByWebCodecsError';
  }
}

export class CancelledError extends Error {
  constructor() {
    super('Cancelled');
    this.name = 'CancelledError';
  }
}

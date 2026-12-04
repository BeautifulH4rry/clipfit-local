import { createFile, DataStream, Endianness, MP4BoxBuffer } from 'mp4box';
import type { Movie, Sample, Track } from 'mp4box';

/**
 * MP4 / MOV demuxer built on mp4box.
 *
 * Only box metadata is parsed (mdat payload is discarded), then sample bytes
 * are read lazily from the File with `slice()`. This keeps memory low and lets
 * us jump straight to the trim start without reading the whole file.
 */

const PARSE_CHUNK = 4 * 1024 * 1024;

export interface DemuxedTrack {
  track: Track;
  codec: string;
  timescale: number;
  samples: Sample[];
  description?: Uint8Array;
  /** Media-time (in track timescale) that maps to presentation time 0. */
  mediaStart: number;
  /** Extra presentation delay from empty edits, in microseconds. */
  delayUs: number;
}

export interface DemuxedVideo extends DemuxedTrack {
  codedWidth: number;
  codedHeight: number;
  /** Clockwise rotation from the track matrix: 0 / 90 / 180 / 270. */
  rotation: 0 | 90 | 180 | 270;
}

export interface DemuxedAudio extends DemuxedTrack {
  sampleRate: number;
  channels: number;
}

export interface Demuxed {
  info: Movie;
  durationSec: number;
  video?: DemuxedVideo;
  audio?: DemuxedAudio;
}

export function sampleTimeUs(t: DemuxedTrack, mediaTime: number): number {
  return ((mediaTime - t.mediaStart) / t.timescale) * 1e6 + t.delayUs;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function editOffsets(trak: any, movieTimescale: number): { mediaStart: number; delayUs: number } {
  const entries: Array<{ media_time: number; segment_duration: number }> = trak?.edts?.elst?.entries ?? [];
  let delayUs = 0;
  for (const e of entries) {
    if (e.media_time === -1) {
      delayUs += (e.segment_duration / movieTimescale) * 1e6;
    } else {
      return { mediaStart: e.media_time, delayUs };
    }
  }
  return { mediaStart: 0, delayUs };
}

function videoDescription(trak: any): Uint8Array | undefined {
  for (const entry of trak.mdia.minf.stbl.stsd.entries as any[]) {
    const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
    if (box) {
      const stream = new DataStream(undefined, 0, Endianness.BIG_ENDIAN);
      box.write(stream);
      return new Uint8Array(stream.buffer, 8); // strip the 8-byte box header
    }
  }
  return undefined;
}

function audioDescription(trak: any): Uint8Array | undefined {
  for (const entry of trak.mdia.minf.stbl.stsd.entries as any[]) {
    const esds = entry.esds ?? entry.wave?.esds;
    const dsi = esds?.esd?.findDescriptor?.(4)?.findDescriptor?.(5);
    if (dsi?.data) return new Uint8Array(dsi.data);
  }
  return undefined;
}

function rotationFromMatrix(m: ArrayLike<number> | undefined): 0 | 90 | 180 | 270 {
  if (!m || m.length < 5) return 0;
  const a = m[0] | 0;
  const b = m[1] | 0;
  const deg = Math.round((Math.atan2(b, a) * 180) / Math.PI);
  const norm = (((Math.round(deg / 90) * 90) % 360) + 360) % 360;
  return norm as 0 | 90 | 180 | 270;
}

function normalizeCodec(codec: string): string {
  // mp4box reports e.g. "Opus" / "mp4a.40.2" / "avc1.64002a"
  if (codec.toLowerCase() === 'opus') return 'opus';
  return codec;
}

function trackDurationSec(t: DemuxedTrack): number {
  if (!t.samples.length) return 0;
  let minCts = Infinity;
  let maxEnd = 0;
  for (const s of t.samples) {
    if (s.cts < minCts) minCts = s.cts;
    if (s.cts + s.duration > maxEnd) maxEnd = s.cts + s.duration;
  }
  return (maxEnd - Math.max(minCts, t.mediaStart)) / t.timescale;
}

export async function demux(file: File): Promise<Demuxed> {
  const mp4 = createFile();
  let info: Movie | null = null;
  let parseError: string | null = null;
  mp4.onReady = (i) => {
    info = i;
  };
  mp4.onError = (_module, message) => {
    parseError = message;
  };

  let pos = 0;
  while (pos < file.size) {
    const end = Math.min(file.size, pos + PARSE_CHUNK);
    const ab = await file.slice(pos, end).arrayBuffer();
    const next = mp4.appendBuffer(MP4BoxBuffer.fromArrayBuffer(ab, pos), end >= file.size);
    if (parseError) break;
    const ready = info as Movie | null;
    if (ready && !ready.isFragmented) break; // moov parsed, sample tables complete
    // mp4box tells us where it wants to continue (it skips over mdat payloads).
    pos = next > pos ? next : end;
  }
  mp4.flush();

  const movie = info as Movie | null;
  if (!movie) throw new Error(parseError ?? 'Not a valid MP4/MOV file');

  const result: Demuxed = { info: movie, durationSec: movie.duration / movie.timescale || 0 };

  const vTrack = movie.videoTracks[0];
  if (vTrack) {
    const trak: any = mp4.getTrackById(vTrack.id);
    const samples: Sample[] = trak.samples ?? [];
    const { mediaStart, delayUs } = editOffsets(trak, movie.timescale);
    const entry: any = trak.mdia.minf.stbl.stsd.entries[0];
    result.video = {
      track: vTrack,
      codec: normalizeCodec(vTrack.codec),
      timescale: vTrack.timescale,
      samples,
      description: videoDescription(trak),
      mediaStart,
      delayUs,
      codedWidth: entry?.width || vTrack.video?.width || vTrack.track_width,
      codedHeight: entry?.height || vTrack.video?.height || vTrack.track_height,
      rotation: rotationFromMatrix(vTrack.matrix as ArrayLike<number>),
    };
    const d = trackDurationSec(result.video);
    if (d > 0) result.durationSec = d;
  }

  const aTrack = movie.audioTracks[0];
  if (aTrack) {
    const trak: any = mp4.getTrackById(aTrack.id);
    const samples: Sample[] = trak.samples ?? [];
    const { mediaStart, delayUs } = editOffsets(trak, movie.timescale);
    const entry: any = trak.mdia.minf.stbl.stsd.entries[0];
    result.audio = {
      track: aTrack,
      codec: normalizeCodec(aTrack.codec),
      timescale: aTrack.timescale,
      samples,
      description: audioDescription(trak),
      mediaStart,
      delayUs,
      sampleRate: aTrack.audio?.sample_rate || entry?.samplerate || 48000,
      channels: aTrack.audio?.channel_count || entry?.channel_count || 2,
    };
    if (!result.video) {
      const d = trackDurationSec(result.audio);
      if (d > 0) result.durationSec = d;
    }
  }

  return result;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Windowed reader so thousands of tiny samples don't each hit File.slice(). */
export class ByteReader {
  private buf: Uint8Array | null = null;
  private start = 0;
  private readonly file: File;
  private readonly window: number;

  constructor(file: File, window = 8 * 1024 * 1024) {
    this.file = file;
    this.window = window;
  }

  async read(offset: number, size: number): Promise<Uint8Array> {
    const b = this.buf;
    if (b && offset >= this.start && offset + size <= this.start + b.length) {
      return b.subarray(offset - this.start, offset - this.start + size);
    }
    const len = Math.max(size, this.window);
    const ab = await this.file.slice(offset, Math.min(this.file.size, offset + len)).arrayBuffer();
    this.buf = new Uint8Array(ab);
    this.start = offset;
    if (this.buf.length < size) throw new Error('Unexpected end of file');
    return this.buf.subarray(0, size);
  }
}

// Runs inside a dedicated module Worker so the UI never freezes.
import { demux } from './demux';
import { transcodeWebCodecs } from './transcode';
import { UnsupportedByWebCodecsError, type EncodeSettings, type VideoMeta } from '../types';

export type WorkerRequest =
  | { type: 'probe'; file: File }
  | { type: 'encode'; file: File; settings: EncodeSettings };

export type WorkerResponse =
  | { type: 'probe-result'; meta: VideoMeta }
  | { type: 'progress'; ratio: number; processedSec: number; frames: number }
  | { type: 'done'; buffer: ArrayBuffer }
  | { type: 'error'; message: string; unsupported: boolean };

const scope = self as unknown as {
  postMessage(msg: WorkerResponse, transfer?: Transferable[]): void;
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
};

async function probe(file: File): Promise<VideoMeta> {
  const dm = await demux(file);
  const v = dm.video;
  if (!v) throw new Error('No video track found');
  const rotated = v.rotation === 90 || v.rotation === 270;
  const dur = dm.durationSec || 0;
  const fps = dur > 0 && v.samples.length > 1 ? v.samples.length / dur : null;
  return {
    fileName: file.name,
    fileSize: file.size,
    durationSec: dur,
    width: rotated ? v.codedHeight : v.codedWidth,
    height: rotated ? v.codedWidth : v.codedHeight,
    fps: fps ? Math.round(fps * 100) / 100 : null,
    hasAudio: !!dm.audio && dm.audio.samples.length > 0,
    videoCodec: v.codec,
    audioCodec: dm.audio?.codec ?? null,
    mp4Parsable: true,
  };
}

scope.onmessage = async (ev) => {
  const msg = ev.data;
  try {
    if (msg.type === 'probe') {
      const meta = await probe(msg.file);
      scope.postMessage({ type: 'probe-result', meta });
    } else if (msg.type === 'encode') {
      const buffer = await transcodeWebCodecs(msg.file, msg.settings, (p) =>
        scope.postMessage({ type: 'progress', ...p }),
      );
      scope.postMessage({ type: 'done', buffer }, [buffer]);
    }
  } catch (e) {
    scope.postMessage({
      type: 'error',
      message: e instanceof Error ? e.message : String(e),
      unsupported: e instanceof UnsupportedByWebCodecsError,
    });
  }
};

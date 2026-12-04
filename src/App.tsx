import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header } from './components/Header';
import { DropZone } from './components/DropZone';
import { Editor, type EditorSettings } from './components/Editor';
import { ProgressView } from './components/ProgressView';
import { ResultView } from './components/ResultView';
import { Footer, InfoSections } from './components/InfoSections';
import {
  preferredEngine,
  probeMp4,
  startCompression,
  type CompressionJob,
  type JobProgress,
  type JobResult,
} from './engine/compressor';
import { makePlan } from './engine/planner';
import { CancelledError, type VideoMeta } from './engine/types';
import { useI18n } from './i18n';

type Phase = 'idle' | 'loading' | 'ready' | 'processing' | 'done';

const DEFAULT_SETTINGS: EditorSettings = {
  preset: '10',
  customMB: '8',
  muteAudio: false,
  qualityMode: 'auto',
  resolution: 'original',
  fps: 'original',
  trimStart: 0,
  trimEnd: 0,
};

const MP4_EXT = /\.(mp4|m4v|mov|3gp|3g2)$/i;

/** Read basic metadata through a detached <video> element (works for WebM/MKV too). */
function readElementMeta(url: string): Promise<{ duration: number; width: number; height: number; hasAudio: boolean | null }> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('timeout'));
    }, 10_000);
    const cleanup = () => {
      clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
    };
    v.onloadedmetadata = () => {
      const finish = () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const anyV = v as any;
        let hasAudio: boolean | null = null;
        if (typeof anyV.mozHasAudio === 'boolean') hasAudio = anyV.mozHasAudio;
        else if (anyV.audioTracks && typeof anyV.audioTracks.length === 'number') hasAudio = anyV.audioTracks.length > 0;
        const res = { duration: v.duration, width: v.videoWidth, height: v.videoHeight, hasAudio };
        cleanup();
        if (!res.width || !res.height) reject(new Error('no video'));
        else resolve(res);
      };
      // MediaRecorder WebMs report Infinity until we seek to the end.
      if (!Number.isFinite(v.duration)) {
        v.ontimeupdate = () => {
          v.ontimeupdate = null;
          finish();
        };
        v.currentTime = 1e101;
      } else finish();
    };
    v.onerror = () => {
      cleanup();
      reject(new Error('unreadable'));
    };
    v.src = url;
  });
}

export default function App() {
  const { t } = useI18n();
  const [phase, setPhase] = useState<Phase>('idle');
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<VideoMeta | null>(null);
  const [settings, setSettingsState] = useState<EditorSettings>(DEFAULT_SETTINGS);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<JobProgress | null>(null);
  const [fellBack, setFellBack] = useState(false);
  const [result, setResult] = useState<JobResult | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const job = useRef<CompressionJob | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const setSettings = useCallback((patch: Partial<EditorSettings>) => {
    setSettingsState((s) => ({ ...s, ...patch }));
  }, []);

  // Revoke preview URLs.
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const targetMB = useMemo(() => {
    if (settings.preset !== 'custom') return Number(settings.preset);
    const n = parseFloat(settings.customMB);
    return Number.isFinite(n) ? Math.min(4000, Math.max(1, n)) : 10;
  }, [settings.preset, settings.customMB]);

  const engine = preferredEngine(meta);
  const durationSec = Math.max(0.1, settings.trimEnd - settings.trimStart);

  const plan = useMemo(() => {
    if (!meta) return null;
    return makePlan({
      meta,
      targetMB,
      durationSec,
      muteAudio: settings.muteAudio,
      resolution: settings.qualityMode === 'auto' ? 'auto' : settings.resolution,
      fps: settings.qualityMode === 'auto' ? 'auto' : settings.fps,
      engine,
    });
  }, [meta, targetMB, durationSec, settings.muteAudio, settings.qualityMode, settings.resolution, settings.fps, engine]);

  const reset = () => {
    job.current?.cancel();
    job.current = null;
    setPhase('idle');
    setFile(null);
    setUrl(null);
    setMeta(null);
    setResult(null);
    setProgress(null);
    setError(null);
    setNotice(null);
  };

  const onFile = async (f: File) => {
    setError(null);
    setNotice(null);
    setResult(null);
    setPhase('loading');
    const objectUrl = URL.createObjectURL(f);
    setUrl(objectUrl);
    setFile(f);

    const looksMp4 = MP4_EXT.test(f.name) || f.type === 'video/mp4' || f.type === 'video/quicktime';
    const [probe, elem] = await Promise.allSettled([
      looksMp4 ? probeMp4(f) : Promise.reject(new Error('not mp4')),
      readElementMeta(objectUrl),
    ]);

    let m: VideoMeta | null = null;
    if (probe.status === 'fulfilled') {
      m = probe.value;
      if (!(m.durationSec > 0) && elem.status === 'fulfilled') m.durationSec = elem.value.duration;
    } else if (elem.status === 'fulfilled' && elem.value.duration > 0) {
      m = {
        fileName: f.name,
        fileSize: f.size,
        durationSec: elem.value.duration,
        width: elem.value.width,
        height: elem.value.height,
        fps: null,
        hasAudio: elem.value.hasAudio,
        videoCodec: null,
        audioCodec: null,
        mp4Parsable: false,
      };
    }

    if (!m || !(m.durationSec > 0) || !m.width) {
      setError(t.notVideo);
      setPhase('idle');
      setUrl(null);
      setFile(null);
      return;
    }
    setMeta(m);
    setSettingsState((s) => ({
      ...DEFAULT_SETTINGS,
      preset: s.preset,
      customMB: s.customMB,
      trimStart: 0,
      trimEnd: m.durationSec,
      muteAudio: m.hasAudio === false ? false : s.muteAudio,
    }));
    setPhase('ready');
    requestAnimationFrame(() => editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const onCompress = async () => {
    if (!file || !meta || !plan || plan.impossible) return;
    setError(null);
    setNotice(null);
    setFellBack(false);
    setProgress({ ratio: 0, processedSec: 0, frames: 0, pass: 1, engine, loadingEngine: null });
    setStartedAt(performance.now());
    setPhase('processing');

    const j = startCompression(
      file,
      {
        meta,
        targetMB,
        durationSec,
        muteAudio: settings.muteAudio,
        resolution: settings.qualityMode === 'auto' ? 'auto' : settings.resolution,
        fps: settings.qualityMode === 'auto' ? 'auto' : settings.fps,
      },
      { startSec: settings.trimStart, endSec: settings.trimEnd },
      (p) => {
        if (p.engine !== engine) setFellBack(true);
        setProgress(p);
      },
    );
    job.current = j;
    try {
      const r = await j.promise;
      if (job.current !== j) return;
      setResult(r);
      setPhase('done');
    } catch (e) {
      if (job.current !== j) return;
      if (e instanceof CancelledError || (e as Error)?.message === 'Cancelled') {
        setNotice(t.cancelled);
      } else {
        console.error(e);
        setError(`${t.failed}: ${(e as Error)?.message ?? e}`);
      }
      setPhase('ready');
    } finally {
      if (job.current === j) job.current = null;
    }
  };

  const onCancel = () => {
    job.current?.cancel();
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4">
        {/* ---------- Hero ---------- */}
        <section className="pb-8 pt-10 text-center sm:pt-14">
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-5xl">{t.heroTitle}</h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-muted sm:text-lg">{t.heroSub}</p>
          <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs text-neutral-400 sm:text-sm">
            {t.trust.map((b, i) => (
              <li key={b} className="flex items-center gap-3">
                {i > 0 && <span className="text-neutral-700">•</span>}
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </section>

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 rounded-xl border border-line bg-card px-4 py-3 text-sm text-muted">{notice}</div>
        )}

        <div ref={editorRef} className="scroll-mt-20">
          {(phase === 'idle' || phase === 'loading') && <DropZone onFile={onFile} busy={phase === 'loading'} />}

          {phase === 'ready' && meta && url && plan && (
            <Editor
              url={url}
              meta={meta}
              settings={settings}
              setSettings={setSettings}
              plan={plan}
              targetMB={targetMB}
              engine={engine}
              onCompress={onCompress}
              onChangeFile={reset}
            />
          )}

          {phase === 'processing' && progress && (
            <ProgressView
              progress={progress}
              durationSec={durationSec}
              startedAt={startedAt}
              fellBack={fellBack}
              onCancel={onCancel}
            />
          )}

          {phase === 'done' && result && meta && (
            <ResultView
              result={result}
              originalName={meta.fileName}
              originalSize={meta.fileSize}
              targetMB={targetMB}
              preset={settings.preset}
              onAnother={reset}
              onAdjust={() => setPhase('ready')}
            />
          )}
        </div>

        <InfoSections />
      </main>
      <Footer />
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { JobProgress } from '../engine/compressor';
import { useI18n } from '../i18n';
import { formatClock, formatTime } from '../utils/format';
import { EngineBadge } from './EngineBadge';

interface Props {
  progress: JobProgress;
  durationSec: number;
  startedAt: number;
  fellBack: boolean;
  onCancel: () => void;
}

export function ProgressView({ progress, durationSec, startedAt, fellBack, onCancel }: Props) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => performance.now());
  // Speed/ETA are measured per pass (each pass restarts from 0).
  const passStart = useRef({ key: '', at: performance.now() });
  const key = `${progress.pass}-${progress.engine}-${progress.loadingEngine === null}`;
  if (passStart.current.key !== key) passStart.current = { key, at: performance.now() };

  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(id);
  }, []);

  const elapsedSec = (now - startedAt) / 1000;
  const passElapsed = (now - passStart.current.at) / 1000;
  const speed = passElapsed > 0.5 && progress.processedSec > 0 ? progress.processedSec / passElapsed : 0;
  const eta = speed > 0 ? (durationSec - progress.processedSec) / speed : NaN;
  const loading = progress.loadingEngine !== null;
  const pct = loading ? (progress.loadingEngine ?? 0) * 100 : progress.ratio * 100;

  const stat = (label: string, value: string) => (
    <div className="rounded-lg border border-line bg-card-2 px-3 py-2">
      <div className="text-[11px] uppercase tracking-wider text-muted">{label}</div>
      <div className="font-mono text-sm text-white">{value}</div>
    </div>
  );

  return (
    <div className="card mx-auto max-w-2xl p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-white">{loading ? t.loadingEngine : t.compressing}</h2>
        <EngineBadge engine={progress.engine} />
      </div>

      {fellBack && progress.engine === 'wasm' && (
        <p className="mb-3 rounded-lg border border-line bg-card-2 px-3 py-2 text-xs text-neutral-300">
          {t.fallbackMsg}
        </p>
      )}
      {progress.pass > 1 && <p className="mb-3 text-xs text-neutral-400">{t.passMsg(progress.pass)}</p>}

      <div className="flex items-end justify-between">
        <div className="font-mono text-4xl font-semibold tracking-tight text-white">
          {pct.toFixed(1)}
          <span className="text-xl text-muted">%</span>
        </div>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
        <div
          className="h-full rounded-full bg-white transition-[width] duration-300 ease-out"
          style={{ width: `${Math.max(1, pct)}%` }}
        />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {stat(t.frames, progress.frames.toLocaleString())}
        {stat(t.processed, `${formatTime(progress.processedSec)} / ${formatTime(durationSec)}`)}
        {stat(t.speed, speed > 0 ? `${speed.toFixed(1)}${t.realtime}` : '—')}
        {stat(t.elapsed, formatClock(elapsedSec))}
        {stat(t.eta, Number.isFinite(eta) ? formatClock(Math.max(0, eta)) : '—')}
        {stat(t.pass, String(progress.pass))}
      </div>

      <button
        type="button"
        onClick={onCancel}
        className="mt-6 w-full rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-muted transition hover:border-neutral-500 hover:text-white"
      >
        {t.cancel}
      </button>
    </div>
  );
}

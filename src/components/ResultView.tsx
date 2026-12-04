import { useEffect, useState } from 'react';
import type { JobResult } from '../engine/compressor';
import { useI18n } from '../i18n';
import { formatBitrate, formatBytes, outputFileName } from '../utils/format';
import { EngineBadge } from './EngineBadge';
import type { Preset } from './Editor';

interface Props {
  result: JobResult;
  originalName: string;
  originalSize: number;
  targetMB: number;
  preset: Preset;
  onAnother: () => void;
  onAdjust: () => void;
}

/**
 * Download via a fresh blob URL created at click time. Reusing one long-lived
 * URL is fragile: if it gets revoked (e.g. React StrictMode's mount/unmount/
 * remount runs the cleanup) the browser reports a "Network error" download.
 */
function downloadBlob(blob: Blob, fileName: string) {
  const file = new File([blob], fileName, { type: 'video/mp4' });
  const href = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = href;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Keep the URL alive long enough for large files / slow disks.
  setTimeout(() => URL.revokeObjectURL(href), 120_000);
}

export function ResultView({ result, originalName, originalSize, targetMB, preset, onAnother, onAdjust }: Props) {
  const { t } = useI18n();
  // Preview URL owned by the effect, so a create/revoke always pairs up.
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(result.blob);
    setPreviewUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [result.blob]);

  const after = result.blob.size;
  const reduction = originalSize > 0 ? (1 - after / originalSize) * 100 : 0;
  const success = after <= targetMB * 1_000_000;
  const badge =
    preset === '25' ? t.badgeGmail(targetMB) : preset === 'custom' ? t.badgeCustom(targetMB) : t.badgeDiscord(targetMB);
  const fileName = outputFileName(originalName, targetMB);

  return (
    <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
      <div className="card p-3">
        {previewUrl && (
          <video src={previewUrl} controls playsInline preload="auto" className="aspect-video w-full rounded-lg bg-black" />
        )}
      </div>

      <div className="card flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">{t.doneTitle}</h2>
          <EngineBadge engine={result.engine} />
        </div>

        {success ? (
          <div className="flex items-center gap-2 rounded-lg border border-line bg-card-2 px-3 py-2.5 text-sm font-medium text-white">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-success">
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3">
                <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            {badge}
          </div>
        ) : (
          <div className="rounded-lg border border-line bg-card-2 px-3 py-2.5 text-sm text-neutral-300">
            ⚠ {t.overTarget(targetMB)}
          </div>
        )}

        <div className="flex items-end justify-between gap-3 border-y border-line py-4">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-muted">{t.before}</div>
            <div className="mt-1 font-mono text-base text-muted line-through decoration-neutral-600">
              {formatBytes(originalSize)}
            </div>
          </div>
          <div className="pb-1 text-muted">→</div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-muted">{t.after}</div>
            <div className="mt-1 font-mono text-3xl font-semibold tracking-tight text-white">{formatBytes(after)}</div>
          </div>
        </div>
        {reduction > 0 && (
          <div className="-mt-2 text-right text-xs text-muted">
            <span className="font-mono text-white">−{reduction.toFixed(1)}%</span> {t.smaller}
          </div>
        )}

        <div className="text-xs text-muted">
          {t.outputInfo}: H.264 + {result.plan.audioBitrate > 0 ? 'AAC' : '—'} · {result.plan.width}×
          {result.plan.height} · {result.plan.fps}fps · {formatBitrate(result.plan.videoBitrate)}
        </div>

        <button
          type="button"
          onClick={() => downloadBlob(result.blob, fileName)}
          className="btn-primary mt-auto flex w-full items-center justify-center gap-2"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5">
            <path d="M12 4v12m0 0l-5-5m5 5l5-5M5 20h14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {t.download}
        </button>
        <div className="-mt-2 truncate text-center font-mono text-xs text-muted" title={fileName}>
          {fileName}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onAdjust} className="btn-ghost py-2 text-sm">
            {t.adjust}
          </button>
          <button type="button" onClick={onAnother} className="btn-ghost py-2 text-sm">
            {t.another}
          </button>
        </div>
      </div>
    </div>
  );
}

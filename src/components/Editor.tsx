import { useEffect, useRef, useState } from 'react';
import type { FpsChoice, Plan, ResolutionChoice } from '../engine/planner';
import type { EngineKind, VideoMeta } from '../engine/types';
import { useI18n } from '../i18n';
import { formatBitrate, formatBytes, formatClock, resolutionLabel } from '../utils/format';
import { EngineBadge } from './EngineBadge';
import { TrimSlider } from './TrimSlider';

export type Preset = '10' | '25' | '50' | 'custom';

export interface EditorSettings {
  preset: Preset;
  customMB: string;
  muteAudio: boolean;
  qualityMode: 'auto' | 'manual';
  resolution: ResolutionChoice;
  fps: FpsChoice;
  trimStart: number;
  trimEnd: number;
}

interface Props {
  url: string;
  meta: VideoMeta;
  settings: EditorSettings;
  setSettings: (patch: Partial<EditorSettings>) => void;
  plan: Plan;
  targetMB: number;
  engine: EngineKind;
  onCompress: () => void;
  onChangeFile: () => void;
}

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-card-2 px-3 py-2">
      <div className="text-[11px] uppercase tracking-wide text-muted">{label}</div>
      <div className="font-mono text-sm font-semibold text-white">{value}</div>
    </div>
  );
}

export function Editor({ url, meta, settings, setSettings, plan, targetMB, engine, onCompress, onChangeFile }: Props) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [current, setCurrent] = useState(0);
  const { trimStart, trimEnd } = settings;
  const trimmed = trimStart > 0.05 || trimEnd < meta.durationSec - 0.05;

  // Latest trim range for the media listeners (avoids re-subscribing while dragging).
  const range = useRef({ start: trimStart, end: trimEnd, trimmed });
  range.current = { start: trimStart, end: trimEnd, trimmed };

  // Loop playback inside the trimmed range — but only when normal playback
  // runs past the end. A manual seek (clicking the seek bar) is always
  // respected, even outside the range, so the playhead never jumps back.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let last = v.currentTime;
    const onTime = () => {
      const now = v.currentTime;
      setCurrent(now);
      const { start, end, trimmed: isTrimmed } = range.current;
      if (isTrimmed && !v.paused && !v.seeking && last < end && now >= end) {
        v.currentTime = start;
      }
      last = now;
    };
    // A seek is a jump, not playback crossing the end: forget the previous
    // position. (Chrome fires `timeupdate` with seeking=false before `seeked`.)
    const onSeeking = () => {
      last = Number.POSITIVE_INFINITY;
    };
    const onSeeked = () => {
      last = v.currentTime;
      setCurrent(v.currentTime);
    };
    // Pressing play outside the trimmed range starts from the trim start.
    const onPlay = () => {
      const { start, end, trimmed: isTrimmed } = range.current;
      if (isTrimmed && (v.currentTime < start - 0.05 || v.currentTime >= end - 0.05)) v.currentTime = start;
    };
    // If the trim end is the very end of the file, `ended` fires instead.
    const onEnded = () => {
      const { start, trimmed: isTrimmed } = range.current;
      if (isTrimmed) {
        v.currentTime = start;
        void v.play().catch(() => {});
      }
    };
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('seeking', onSeeking);
    v.addEventListener('seeked', onSeeked);
    v.addEventListener('play', onPlay);
    v.addEventListener('ended', onEnded);
    return () => {
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('seeking', onSeeking);
      v.removeEventListener('seeked', onSeeked);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('ended', onEnded);
    };
  }, []);

  const seek = (s: number) => {
    const v = video.current;
    if (v && Number.isFinite(s)) v.currentTime = s;
  };

  const presets: Array<{ id: Preset; mb: string; label: string }> = [
    { id: '10', mb: '10 MB', label: t.presetDiscord },
    { id: '25', mb: '25 MB', label: t.presetGmail },
    { id: '50', mb: '50 MB', label: t.presetNitro },
    { id: 'custom', mb: 'Custom', label: t.presetCustom },
  ];

  const resOptions: ResolutionChoice[] = ['original', 1080, 720, 480, 360];
  const fpsOptions: FpsChoice[] = ['original', 60, 30];
  const srcShort = Math.min(meta.width, meta.height);
  const outRes = resolutionLabel(plan.width, plan.height);
  const alreadyUnder = meta.fileSize <= targetMB * 1_000_000 && !trimmed;

  return (
    <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
      {/* ---------- Left: preview + trim ---------- */}
      <div className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <div className="min-w-0 flex-1 truncate font-semibold text-white" title={meta.fileName}>
            {meta.fileName}
          </div>
          <button type="button" onClick={onChangeFile} className="btn-ghost">
            {t.changeFile}
          </button>
        </div>
        <video
          ref={video}
          src={url}
          controls
          playsInline
          muted
          preload="auto"
          className="aspect-video w-full rounded-lg bg-black"
        />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <MetaItem label={t.metaSize} value={formatBytes(meta.fileSize)} />
          <MetaItem label={t.metaResolution} value={`${meta.width}×${meta.height}`} />
          <MetaItem label={t.metaDuration} value={formatClock(meta.durationSec)} />
          <MetaItem label={t.metaFps} value={meta.fps ? `${Math.round(meta.fps)}` : t.unknown} />
          <MetaItem
            label={t.metaAudio}
            value={meta.hasAudio === null ? t.unknown : meta.hasAudio ? t.yes : t.no}
          />
        </div>

        {alreadyUnder && (
          <div className="mt-3 rounded-lg border border-line bg-card-2 px-3 py-2 text-sm text-neutral-300">
            <span className="text-success">✓</span> {t.alreadyUnder(targetMB)}
          </div>
        )}

        <div className="mt-5">
          <div className="mb-1 flex items-baseline gap-2">
            <h3 className="font-semibold text-white">{t.trimTitle}</h3>
            <span className="text-xs text-muted">{t.trimHint}</span>
          </div>
          <TrimSlider
            duration={meta.durationSec}
            start={trimStart}
            end={trimEnd}
            current={current}
            onChange={(s, e, moved) => {
              setSettings({ trimStart: s, trimEnd: e });
              seek(moved === 'start' ? s : Math.max(s, e - 0.05));
            }}
            onSetFromCurrent={(which) => {
              const c = video.current?.currentTime ?? 0;
              if (which === 'start') setSettings({ trimStart: Math.min(c, trimEnd - 0.5) });
              else setSettings({ trimEnd: Math.max(c, trimStart + 0.5) });
            }}
            onReset={() => setSettings({ trimStart: 0, trimEnd: meta.durationSec })}
          />
        </div>
      </div>

      {/* ---------- Right: settings ---------- */}
      <div className="card flex flex-col gap-5 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-white">{t.targetTitle}</h3>
          <EngineBadge engine={engine} />
        </div>

        <div className="grid grid-cols-2 gap-2">
          {presets.map((p) => {
            const active = settings.preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setSettings({ preset: p.id })}
                className={`chip ${
                  active ? 'border-white bg-card-2' : 'border-line bg-card hover:border-neutral-500'
                }`}
              >
                <div className={`font-semibold ${active ? 'text-white' : 'text-neutral-300'}`}>
                  {p.id === 'custom' ? t.presetCustom : p.mb}
                </div>
                <div className="text-xs text-muted">{p.id === 'custom' ? 'MB' : p.label}</div>
              </button>
            );
          })}
        </div>
        {settings.preset === 'custom' && (
          <label className="-mt-2 flex items-center gap-2 text-sm text-muted">
            {t.customLabel}
            <input
              type="number"
              min={1}
              max={4000}
              step={1}
              inputMode="decimal"
              value={settings.customMB}
              onChange={(e) => setSettings({ customMB: e.target.value })}
              className="w-28 rounded-lg border border-line bg-bg px-2 py-1.5 font-mono text-white outline-none focus:border-accent"
            />
          </label>
        )}

        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={settings.muteAudio}
            disabled={meta.hasAudio === false}
            onChange={(e) => setSettings({ muteAudio: e.target.checked })}
            className="mt-1 h-4 w-4 accent-white"
          />
          <span>
            <span className="block text-sm font-semibold text-white">{t.muteAudio}</span>
            <span className="block text-xs text-muted">{t.muteHint}</span>
          </span>
        </label>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold text-white">{t.qualityTitle}</h3>
            <div className="flex rounded-lg border border-line bg-bg p-0.5 text-xs font-semibold">
              {(['auto', 'manual'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setSettings({ qualityMode: m })}
                  className={`rounded-md px-2.5 py-1 transition ${
                    settings.qualityMode === m ? 'bg-accent text-bg' : 'text-muted hover:text-white'
                  }`}
                >
                  {m === 'auto' ? t.auto : t.manual}
                </button>
              ))}
            </div>
          </div>

          {settings.qualityMode === 'manual' && (
            <div className="mb-3 grid grid-cols-2 gap-2 text-sm">
              <label className="flex flex-col gap-1 text-xs text-muted">
                {t.resolution}
                <select
                  value={String(settings.resolution)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSettings({ resolution: v === 'original' ? 'original' : (Number(v) as ResolutionChoice) });
                  }}
                  className="rounded-lg border border-line bg-bg px-2 py-1.5 text-sm text-white outline-none focus:border-accent"
                >
                  {resOptions
                    .filter((r) => r === 'original' || (typeof r === 'number' && r <= srcShort))
                    .map((r) => (
                      <option key={String(r)} value={String(r)}>
                        {r === 'original' ? `${t.original} (${srcShort}p)` : `${r}p`}
                      </option>
                    ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">
                {t.fps}
                <select
                  value={String(settings.fps)}
                  onChange={(e) => {
                    const v = e.target.value;
                    setSettings({ fps: v === 'original' ? 'original' : (Number(v) as FpsChoice) });
                  }}
                  className="rounded-lg border border-line bg-bg px-2 py-1.5 text-sm text-white outline-none focus:border-accent"
                >
                  {fpsOptions
                    .filter(
                      (f) => f === 'original' || (typeof f === 'number' && (meta.fps === null || f <= Math.round(meta.fps))),
                    )
                    .map((f) => (
                      <option key={String(f)} value={String(f)}>
                        {f === 'original' ? `${t.original}${meta.fps ? ` (${Math.round(meta.fps)})` : ''}` : `${f}`}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          )}

          <div className="rounded-lg border border-line bg-card-2 px-3 py-2.5 text-sm">
            <div className="font-medium text-white">
              {plan.downscaled || plan.fpsReduced ? t.planMsg(outRes, plan.fps) : t.planKeep(outRes, plan.fps)}
            </div>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-xs">
              <dt className="text-muted">{t.estVideo}</dt>
              <dd className="font-mono text-white">
                {formatBitrate(plan.videoBitrate)} · {plan.width}×{plan.height}
              </dd>
              <dt className="text-muted">{t.estAudio}</dt>
              <dd className="font-mono text-white">
                {plan.audioBitrate > 0 ? `${formatBitrate(plan.audioBitrate)} AAC` : t.audioOff}
              </dd>
              <dt className="text-muted">{t.estLimit}</dt>
              <dd className="font-mono text-white">
                ≤ {plan.limitBytes.toLocaleString()} bytes ({formatBytes(plan.limitBytes)})
              </dd>
            </dl>
          </div>
          {engine === 'wasm' && <p className="mt-2 text-xs text-neutral-400">{t.engineWasmNote}</p>}
          {plan.impossible ? (
            <p className="mt-2 text-xs text-red-400">{t.impossible}</p>
          ) : (
            plan.lowQuality && <p className="mt-2 text-xs text-neutral-300">⚠ {t.lowQuality}</p>
          )}
        </div>

        <button
          type="button"
          onClick={onCompress}
          disabled={plan.impossible}
          className="btn-primary mt-auto w-full"
        >
          {t.compress(targetMB)}
        </button>
      </div>
    </div>
  );
}

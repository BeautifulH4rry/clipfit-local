import { formatTime } from '../utils/format';
import { useI18n } from '../i18n';

interface Props {
  duration: number;
  start: number;
  end: number;
  current: number;
  onChange: (start: number, end: number, moved: 'start' | 'end') => void;
  onSetFromCurrent: (which: 'start' | 'end') => void;
  onReset: () => void;
}

const MIN_GAP = 0.5;

export function TrimSlider({ duration, start, end, current, onChange, onSetFromCurrent, onReset }: Props) {
  const { t } = useI18n();
  const step = duration > 600 ? 0.5 : duration > 60 ? 0.1 : 0.05;
  const pct = (v: number) => (duration > 0 ? (v / duration) * 100 : 0);

  return (
    <div>
      <div className="relative">
        {/* track */}
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-neutral-400"
          style={{ left: `${pct(start)}%`, width: `${pct(end - start)}%` }}
        />
        {/* playhead */}
        <div
          className="pointer-events-none absolute top-0 h-7 w-px bg-neutral-500"
          style={{ left: `${pct(current)}%` }}
        />
        <div className="dual-range">
          <input
            type="range"
            aria-label={t.trimStart}
            min={0}
            max={duration}
            step={step}
            value={start}
            onChange={(e) => {
              const v = Math.min(Number(e.target.value), end - MIN_GAP);
              onChange(Math.max(0, v), end, 'start');
            }}
          />
          <input
            type="range"
            aria-label={t.trimEnd}
            min={0}
            max={duration}
            step={step}
            value={end}
            onChange={(e) => {
              const v = Math.max(Number(e.target.value), start + MIN_GAP);
              onChange(start, Math.min(duration, v), 'end');
            }}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-muted">
          {t.trimStart} <b className="font-mono text-white">{formatTime(start)}</b>
        </span>
        <span className="text-muted">
          {t.trimEnd} <b className="font-mono text-white">{formatTime(end)}</b>
        </span>
        <span className="text-muted">
          {t.trimLength} <b className="font-mono text-white">{formatTime(end - start)}</b>
        </span>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={() => onSetFromCurrent('start')} className="btn-ghost">
            ⇤ {t.setStart}
          </button>
          <button type="button" onClick={() => onSetFromCurrent('end')} className="btn-ghost">
            {t.setEnd} ⇥
          </button>
          <button type="button" onClick={onReset} className="btn-ghost">
            {t.resetTrim}
          </button>
        </div>
      </div>
    </div>
  );
}

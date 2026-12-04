import { useRef, useState, type DragEvent } from 'react';
import { useI18n } from '../i18n';

export const ACCEPT = 'video/*,.mp4,.mov,.m4v,.webm,.mkv';

export function DropZone({ onFile, busy }: { onFile: (f: File) => void; busy: boolean }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) onFile(f);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      onClick={() => input.current?.click()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      className={`group relative flex min-h-64 cursor-pointer flex-col items-center justify-center gap-4 rounded-xl border border-dashed p-10 text-center transition ${
        over ? 'border-neutral-400 bg-card-2' : 'border-neutral-700 bg-card hover:border-neutral-500 hover:bg-card-2'
      }`}
    >
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
      {busy ? (
        <div className="flex flex-col items-center gap-3 text-muted">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-white" />
          {t.analyzing}
        </div>
      ) : (
        <>
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-line bg-card-2 text-neutral-300 transition group-hover:text-white">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path d="M12 16V4m0 0l-4 4m4-4l4 4" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <div className="text-lg font-medium text-white">{over ? t.dropActive : t.dropTitle}</div>
            <div className="mt-3 text-sm text-muted">
              {t.dropOr}{' '}
              <span className="ml-1 inline-block rounded-md bg-white px-3 py-1.5 font-semibold text-black">
                {t.dropChoose}
              </span>
            </div>
          </div>
          <div className="text-xs text-muted">{t.dropHint}</div>
        </>
      )}
    </div>
  );
}

import type { EngineKind } from '../engine/types';
import { useI18n } from '../i18n';

export function EngineBadge({ engine }: { engine: EngineKind }) {
  const { t } = useI18n();
  const gpu = engine === 'webcodecs';
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card-2 px-2.5 py-1 text-[11px] font-medium text-neutral-300"
      title={gpu ? undefined : t.engineWasmNote}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${gpu ? 'bg-success' : 'bg-neutral-500'}`} />
      {gpu ? t.engineWebCodecs : t.engineWasm}
    </span>
  );
}

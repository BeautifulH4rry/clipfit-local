/** Decimal MB (1 MB = 1,000,000 bytes), matching how Discord & Gmail count. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(2)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(0)} KB`;
  return `${bytes} B`;
}

export function formatBitrate(bps: number): string {
  if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
  return `${Math.round(bps / 1000)} kbps`;
}

/** 75.3 -> "1:15.3" */
export function formatTime(sec: number, decimals = 1): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  const sStr = s.toFixed(decimals).padStart(decimals > 0 ? 3 + decimals : 2, '0');
  return `${m}:${sStr}`;
}

/** 75 -> "1:15" */
export function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '--:--';
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

export function resolutionLabel(w: number, h: number): string {
  const short = Math.min(w, h);
  return `${short}p`;
}

export function outputFileName(inputName: string, targetMB: number): string {
  const base = inputName.replace(/\.[^.]+$/, '') || 'video';
  const mb = Number.isInteger(targetMB) ? String(targetMB) : String(targetMB).replace('.', '_');
  return `${base}_${mb}mb.mp4`;
}

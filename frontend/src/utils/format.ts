export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) {
    return '0:00';
  }
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytes(bytes: number | null | undefined, decimals = 1): string {
  if (!bytes || bytes <= 0) {
    return '—';
  }
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx === 0 ? 0 : decimals)} ${units[idx]}`;
}

export function isValidVideoUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getPlatformMeta(source: string | null | undefined): {
  label: string;
  color: string;
} {
  const lower = (source || '').toLowerCase();
  if (lower.includes('youtube') || lower.includes('youtu.be')) {
    return { label: 'YouTube', color: '#EF4444' };
  }
  if (lower.includes('instagram')) {
    return { label: 'Instagram', color: '#EC4899' };
  }
  if (lower.includes('tiktok')) {
    return { label: 'TikTok', color: '#06B6D4' };
  }
  if (lower.includes('twitter') || lower.includes('x.com')) {
    return { label: 'X / Twitter', color: '#38BDF8' };
  }
  if (lower.includes('facebook') || lower.includes('fb.watch')) {
    return { label: 'Facebook', color: '#3B82F6' };
  }
  if (lower.includes('device')) {
    return { label: 'Device', color: '#10B981' };
  }
  return { label: source || 'Web', color: '#A855F7' };
}

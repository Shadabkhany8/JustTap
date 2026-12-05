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

export function extractVideoUrl(raw: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  const candidate = match ? match[0] : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidVideoUrl(raw: string): boolean {
  return extractVideoUrl(raw) !== null;
}

export function isYouTubeUrl(raw: string): boolean {
  const lower = (raw || '').toLowerCase();
  return lower.includes('youtube.com') || lower.includes('youtu.be');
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
  if (lower.includes('snapchat')) {
    return { label: 'Snapchat', color: '#FACC15' };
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

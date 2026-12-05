import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  CreateJobRequest,
  HealthStatusResponse,
  MediaJob,
  ResplitRequest,
  SplitPreset,
  VideoInspectResponse,
} from '../types/media';

const STORAGE_KEY = 'blackhole_backend_url';
export const PRODUCTION_BACKEND_URL = 'https://justtap-production.up.railway.app';

export function getDefaultBackendUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_BACKEND_URL?.trim().replace(/\/+$/, '');
  if (envUrl) {
    return envUrl;
  }
  return PRODUCTION_BACKEND_URL;
}

export async function loadSavedBackendUrl(): Promise<string> {
  const detected = getDefaultBackendUrl();
  try {
    const saved = await AsyncStorage.getItem(STORAGE_KEY);
    if (saved && saved.trim()) {
      const clean = saved.trim().replace(/\/+$/, '');
      const isLocalhost = clean.includes('://localhost') || clean.includes('://127.0.0.1');
      if (Platform.OS !== 'web' && isLocalhost && !detected.includes('://localhost')) {
        return detected;
      }
      return clean;
    }
  } catch {
    // ignore storage errors
  }
  return detected;
}

export async function saveBackendUrl(url: string): Promise<string> {
  const normalized = url.trim().replace(/\/+$/, '');
  await AsyncStorage.setItem(STORAGE_KEY, normalized);
  return normalized;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    const message = parsed?.message || parsed?.error || `Request failed (${res.status})`;
    throw new Error(message);
  }
  return parsed as T;
}

export function resolveMediaUrl(baseUrl: string, path: string | null | undefined): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  return `${baseUrl.replace(/\/+$/, '')}${path.startsWith('/') ? '' : '/'}${path}`;
}

export async function getHealth(baseUrl: string): Promise<HealthStatusResponse> {
  return requestJson<HealthStatusResponse>(`${baseUrl}/api/health`);
}

export async function inspectVideoUrl(
  baseUrl: string,
  url: string
): Promise<VideoInspectResponse> {
  return requestJson<VideoInspectResponse>(`${baseUrl}/api/media/inspect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
}

export async function createUrlJob(
  baseUrl: string,
  payload: CreateJobRequest
): Promise<MediaJob> {
  return requestJson<MediaJob>(`${baseUrl}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export interface PickedVideoAsset {
  uri: string;
  name: string;
  mimeType?: string;
  size?: number;
  file?: File;
}

export async function uploadAndSplitVideo(
  baseUrl: string,
  asset: PickedVideoAsset,
  options: {
    preset: SplitPreset;
    customSplitSeconds?: number;
    trimStartSeconds?: number;
    trimEndSeconds?: number;
    fastCopy?: boolean;
    muteAudio?: boolean;
  }
): Promise<MediaJob> {
  const form = new FormData();

  if (Platform.OS === 'web') {
    if (asset.file) {
      form.append('file', asset.file, asset.name);
    } else {
      const resp = await fetch(asset.uri);
      const blob = await resp.blob();
      form.append('file', blob, asset.name);
    }
  } else {
    form.append('file', {
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType || 'video/mp4',
    } as any);
  }

  const params = new URLSearchParams();
  params.set('preset', options.preset);
  if (options.customSplitSeconds) {
    params.set('customSplitSeconds', String(options.customSplitSeconds));
  }
  if (options.trimStartSeconds !== undefined) {
    params.set('trimStartSeconds', String(options.trimStartSeconds));
  }
  if (options.trimEndSeconds !== undefined) {
    params.set('trimEndSeconds', String(options.trimEndSeconds));
  }
  params.set('fastCopy', String(Boolean(options.fastCopy)));
  params.set('muteAudio', String(Boolean(options.muteAudio)));

  return requestJson<MediaJob>(`${baseUrl}/api/jobs/upload?${params.toString()}`, {
    method: 'POST',
    body: form,
  });
}

export async function listJobs(baseUrl: string): Promise<MediaJob[]> {
  return requestJson<MediaJob[]>(`${baseUrl}/api/jobs`);
}

export async function getJob(baseUrl: string, jobId: string): Promise<MediaJob> {
  return requestJson<MediaJob>(`${baseUrl}/api/jobs/${jobId}`);
}

export async function resplitJob(
  baseUrl: string,
  jobId: string,
  payload: ResplitRequest
): Promise<MediaJob> {
  return requestJson<MediaJob>(`${baseUrl}/api/jobs/${jobId}/resplit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function deleteJob(baseUrl: string, jobId: string): Promise<void> {
  const res = await fetch(`${baseUrl}/api/jobs/${jobId}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 204) {
    throw new Error(`Failed to delete job (${res.status})`);
  }
}

export async function renameJob(
  baseUrl: string,
  jobId: string,
  title: string
): Promise<MediaJob> {
  return requestJson<MediaJob>(`${baseUrl}/api/jobs/${jobId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
}

export async function updateCookieSettings(
  baseUrl: string,
  payload: { cookiesFromBrowser?: string; cookiesTxt?: string }
): Promise<HealthStatusResponse> {
  return requestJson<HealthStatusResponse>(`${baseUrl}/api/settings/cookies`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export async function clearCookieSettings(baseUrl: string): Promise<HealthStatusResponse> {
  return requestJson<HealthStatusResponse>(`${baseUrl}/api/settings/cookies`, {
    method: 'DELETE',
  });
}

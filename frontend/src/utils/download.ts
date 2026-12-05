import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';

function isAudioFilename(filename: string): boolean {
  const lower = filename.toLowerCase();
  return lower.endsWith('.mp3') || lower.endsWith('.m4a') || lower.endsWith('.opus') || lower.endsWith('.wav');
}

export async function requestGalleryWritePermission(): Promise<boolean> {
  if (Platform.OS === 'web') return true;
  const current = await MediaLibrary.getPermissionsAsync(true);
  if (current.granted) return true;
  const requested = await MediaLibrary.requestPermissionsAsync(true);
  return requested.granted;
}

export async function ensureCachedLocalFile(
  url: string,
  filename: string,
  onProgress?: (percent: number) => void
): Promise<File> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, '_') || 'blackhole_video.mp4';
  const destFile = new File(Paths.cache, safeName);

  if (destFile.exists && (destFile.size ?? 0) > 0) {
    onProgress?.(100);
    return destFile;
  }

  return File.downloadFileAsync(url, destFile, {
    idempotent: true,
    onProgress: ({ bytesWritten, totalBytes }) => {
      if (totalBytes > 0) {
        onProgress?.(Math.min(100, Math.round((bytesWritten * 100) / totalBytes)));
      }
    },
  });
}

export async function downloadClipToDevice(
  url: string,
  filename: string,
  mode: 'download' | 'share' | 'gallery' = 'download'
): Promise<string> {
  if (Platform.OS === 'web') {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return 'Download started in your browser.';
  }

  const audioFile = isAudioFilename(filename);

  if (mode === 'gallery' && !audioFile) {
    const granted = await requestGalleryWritePermission();
    if (!granted) {
      throw new Error('Photos library permission was denied. Allow "Add Photos Only" in iPhone Settings.');
    }
  }

  const safeName = filename.replace(/[^a-zA-Z0-9._-]+/g, '_') || 'blackhole_video.mp4';
  const downloaded = await ensureCachedLocalFile(url, safeName);

  if (mode === 'gallery' && !audioFile) {
    try {
      await MediaLibrary.Asset.create(downloaded.uri);
      return 'Saved to your Photos / Gallery!';
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('3302') && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(downloaded.uri, {
          dialogTitle: `Save or Share ${safeName}`,
        });
        return 'Opened share sheet (codec unsupported by Photos; re-download for direct Photos save).';
      }
      throw err;
    }
  }

  if (mode === 'share' || audioFile || (await Sharing.isAvailableAsync())) {
    await Sharing.shareAsync(downloaded.uri, {
      dialogTitle: `Save or Share ${safeName}`,
    });
    return audioFile ? 'Opened share sheet to save audio.' : `Ready to share ${safeName}.`;
  }

  return `Downloaded ${safeName} to app cache.`;
}

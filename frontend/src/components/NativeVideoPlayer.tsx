import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Colors, Radii } from '../theme';
import { MediaJob } from '../types/media';
import { resolveMediaUrl } from '../services/api';
import { ensureCachedLocalFile } from '../utils/download';

interface NativeVideoPlayerProps {
  job: MediaJob | null;
  backendUrl: string;
  onClose: () => void;
}

const LocalFullscreenFallback: React.FC<{
  uri: string;
  onClose: () => void;
}> = ({ uri, onClose }) => {
  const videoRef = useRef<VideoView>(null);
  const enteredRef = useRef(false);

  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
    p.play();
  });

  const openFs = () => {
    if (Platform.OS === 'web' || enteredRef.current) return;
    if (videoRef.current) {
      enteredRef.current = true;
      videoRef.current.enterFullscreen().catch(() => {
        enteredRef.current = false;
      });
    }
  };

  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status === 'readyToPlay') {
      try {
        player.play();
      } catch {
        // ignore
      }
      openFs();
    } else if (status === 'error') {
      Alert.alert('Playback Error', error?.message || 'Unable to play video.');
      onClose();
    }
  });

  useEffect(() => {
    const t = setTimeout(openFs, 120);
    return () => clearTimeout(t);
  }, [uri]);

  if (Platform.OS === 'web') {
    return (
      <View style={styles.webOverlay}>
        <VideoView
          ref={videoRef}
          player={player}
          style={styles.webVideo}
          nativeControls
          contentFit="contain"
          allowsPictureInPicture
          onFullscreenExit={onClose}
        />
        <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={12}>
          <Ionicons name="close" size={24} color="#FFFFFF" />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.nativeAnchor} pointerEvents="none">
      <VideoView
        ref={videoRef}
        player={player}
        style={styles.nativeVideo}
        nativeControls
        contentFit="contain"
        allowsPictureInPicture
        onFirstFrameRender={openFs}
        onFullscreenExit={onClose}
      />
    </View>
  );
};

export const NativeVideoPlayer: React.FC<NativeVideoPlayerProps> = ({
  job,
  backendUrl,
  onClose,
}) => {
  const [loadingPct, setLoadingPct] = useState<number | null>(null);
  const [fallbackUri, setFallbackUri] = useState<string | null>(null);

  useEffect(() => {
    setFallbackUri(null);
    setLoadingPct(null);

    if (!job) return;
    if (job.status === 'FAILED') {
      Alert.alert('Download Failed', job.error || 'Video could not be downloaded.');
      onClose();
      return;
    }
    if (!job.sourceMedia) {
      Alert.alert('Not Ready', job.stageMessage || 'Video is still processing.');
      onClose();
      return;
    }

    let rawPath = job.sourceMedia.streamUrl;
    if (rawPath.endsWith('/source')) {
      rawPath = `${rawPath}/${job.sourceMedia.filename}`;
    }
    const streamUrl = resolveMediaUrl(backendUrl, rawPath);

    if (Platform.OS === 'web') {
      setFallbackUri(streamUrl);
      return;
    }

    let cancelled = false;
    const cacheName = `${job.jobId}_${job.sourceMedia.filename}`;
    setLoadingPct(0);

    ensureCachedLocalFile(streamUrl, cacheName, (pct) => {
      if (!cancelled) setLoadingPct(pct);
    })
      .then(async (localFile) => {
        if (cancelled) return;
        setLoadingPct(null);
        try {
          const canPreview = await localFile.canPreview();
          if (canPreview) {
            await localFile.preview({ title: job.title });
            if (!cancelled) onClose();
            return;
          }
        } catch {
          // Fall back to VideoView local file fullscreen
        }
        if (!cancelled) {
          setFallbackUri(localFile.uri);
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        setLoadingPct(null);
        Alert.alert('Playback Error', err?.message || 'Could not load video.');
        onClose();
      });

    return () => {
      cancelled = true;
    };
  }, [job?.jobId, backendUrl]);

  if (!job || !job.sourceMedia) {
    return null;
  }

  if (fallbackUri) {
    return (
      <LocalFullscreenFallback
        key={fallbackUri}
        uri={fallbackUri}
        onClose={onClose}
      />
    );
  }

  if (loadingPct !== null) {
    return (
      <View style={styles.loadingPillWrap} pointerEvents="none">
        <View style={styles.loadingPill}>
          <ActivityIndicator size="small" color={Colors.gold} />
          <Text style={styles.loadingText}>
            {loadingPct > 0 ? `Opening player... ${loadingPct}%` : 'Opening player...'}
          </Text>
        </View>
      </View>
    );
  }

  return null;
};

const styles = StyleSheet.create({
  nativeAnchor: {
    position: 'absolute',
    width: 1,
    height: 1,
    opacity: 0.01,
    overflow: 'hidden',
  },
  nativeVideo: {
    width: 1,
    height: 1,
  },
  loadingPillWrap: {
    position: 'absolute',
    bottom: 34,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 90,
  },
  loadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(28, 28, 30, 0.94)',
    borderWidth: 1,
    borderColor: Colors.goldMuted,
    borderRadius: Radii.pill,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  loadingText: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  webOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 99,
  },
  webVideo: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  closeBtn: {
    position: 'absolute',
    top: 24,
    left: 18,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(28, 28, 30, 0.8)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

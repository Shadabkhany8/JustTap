import React, { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radii, Spacing } from '../theme';
import {
  HealthStatusResponse,
  MediaJob,
  VideoInspectResponse,
} from '../types/media';
import { createUrlJob, inspectVideoUrl } from '../services/api';
import { extractVideoUrl, formatBytes, isYouTubeUrl } from '../utils/format';
import { BlackholeOrb } from '../components/BlackholeOrb';
import { VideosHexDotsIcon } from '../components/BlackholeIcons';
import { QuickPullModal } from '../components/QuickPullModal';
import { ChooseQualityModal } from '../components/ChooseQualityModal';

interface HomeScreenProps {
  backendUrl: string;
  health: HealthStatusResponse | null;
  activeJob: MediaJob | null;
  hasActiveDownload: boolean;
  jobsCount: number;
  onJobStarted: (job: MediaJob) => void;
  onOpenJob: (job: MediaJob) => void;
  onOpenVideos: () => void;
  onOpenSettings: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  backendUrl,
  health,
  activeJob,
  hasActiveDownload,
  jobsCount,
  onJobStarted,
  onOpenJob,
  onOpenVideos,
  onOpenSettings,
}) => {
  const [pullModalOpen, setPullModalOpen] = useState(false);
  const [selectedQuality, setSelectedQuality] = useState('BEST');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Choose quality sheet state
  const [qualitySheetOpen, setQualitySheetOpen] = useState(false);
  const [pendingUrl, setPendingUrl] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspected, setInspected] = useState<VideoInspectResponse | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const isJobBusy =
    activeJob &&
    activeJob.status !== 'COMPLETED' &&
    activeJob.status !== 'FAILED';

  const startUrlDownload = async (url: string, qualityOverride?: string) => {
    if (hasActiveDownload || isJobBusy) {
      throw new Error('One video is already downloading. Please wait for it to finish.');
    }
    setErrorMsg(null);
    const job = await createUrlJob(backendUrl, {
      url,
      quality: qualityOverride || selectedQuality,
      preset: 'FULL',
    });
    onJobStarted(job);
  };

  const openQualityFlowForUrl = async (url: string) => {
    if (hasActiveDownload || isJobBusy) {
      return;
    }
    const cleanUrl = extractVideoUrl(url) || url.trim();
    if (!isYouTubeUrl(cleanUrl)) {
      try {
        await startUrlDownload(cleanUrl, 'BEST');
      } catch (err: any) {
        setErrorMsg(err?.message || 'Failed to start download.');
      }
      return;
    }
    setPendingUrl(cleanUrl);
    setInspected(null);
    setInspectError(null);
    setInspecting(true);
    setQualitySheetOpen(true);

    try {
      const info = await inspectVideoUrl(backendUrl, cleanUrl);
      setInspected(info);
    } catch (err: any) {
      setInspectError(err?.message || 'Could not inspect qualities. You can still choose a preset.');
    } finally {
      setInspecting(false);
    }
  };

  const handleSelectQuality = async (qualityId: string) => {
    const url = pendingUrl;
    setQualitySheetOpen(false);
    setSelectedQuality(qualityId);
    if (!url) return;
    try {
      await startUrlDownload(url, qualityId);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to start download.');
    }
  };

  const handleOrbPress = async () => {
    setErrorMsg(null);
    if (hasActiveDownload || isJobBusy) {
      return;
    }

    try {
      const clip = await Clipboard.getStringAsync();
      const extracted = extractVideoUrl(clip || '');
      if (extracted) {
        await openQualityFlowForUrl(extracted);
        return;
      }
    } catch {
      // Clipboard blocked -> open manual input sheet
    }

    setPullModalOpen(true);
  };

  const progressText = (() => {
    if (!activeJob) return '';
    const pct = activeJob.progressPercent ?? 0;
    const dl = activeJob.downloadedBytes || 0;
    const total = activeJob.totalBytes || 0;
    if (total > 0) {
      return `${pct}% · ${formatBytes(dl)} of ${formatBytes(total)}`;
    }
    if (dl > 0) {
      return `${pct}% · ${formatBytes(dl)}`;
    }
    return `${pct}% · ${activeJob.stageMessage}`;
  })();

  return (
    <View style={styles.container}>
      {/* Discreet top-right status/settings control */}
      <View style={styles.topUtilityRow}>
        <Pressable onPress={onOpenSettings} style={styles.statusDotBtn}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor:
                  health?.status === 'READY'
                    ? Colors.emerald
                    : health
                      ? Colors.gold
                      : Colors.crimson,
              },
            ]}
          />
          <Ionicons name="ellipsis-horizontal" size={16} color={Colors.textMuted} />
        </Pressable>
      </View>

      {/* Top centered JustTap branding */}
      <View style={styles.titleBlock}>
        <Text style={styles.titleMain}>JustTap</Text>
      </View>

      {/* Centerpiece Black Hole Sphere + Progress Bar */}
      <View style={styles.orbSection}>
        <BlackholeOrb
          status={inspecting ? 'INSPECTING' : activeJob ? activeJob.status : 'IDLE'}
          onPress={handleOrbPress}
          onLongPress={() => {
            if (!hasActiveDownload && !isJobBusy) {
              setPullModalOpen(true);
            }
          }}
        />

        <View style={styles.belowOrbSlot}>
          {isJobBusy ? (
            <View style={styles.progressBlock}>
              <Text style={styles.progressLabel} numberOfLines={1}>
                {progressText}
              </Text>
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${Math.max(4, activeJob.progressPercent)}%` },
                  ]}
                />
              </View>
            </View>
          ) : errorMsg || activeJob?.status === 'FAILED' ? (
            <Pressable
              onPress={() => setPullModalOpen(true)}
              style={styles.feedbackPillError}
            >
              <Text style={styles.feedbackErrorText} numberOfLines={2}>
                {errorMsg || activeJob?.error}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Bottom centered VIDEOS button */}
      <View style={styles.bottomSection}>
        <Pressable onPress={onOpenVideos} style={styles.videosBtn}>
          <VideosHexDotsIcon color={Colors.gold} />
          <Text style={styles.videosLabel}>V I D E O S</Text>
          {jobsCount > 0 && (
            <View style={styles.countDot}>
              <Text style={styles.countText}>{jobsCount}</Text>
            </View>
          )}
        </Pressable>
      </View>

      <ChooseQualityModal
        visible={qualitySheetOpen}
        inspecting={inspecting}
        inspected={inspected}
        errorMsg={inspectError}
        onSelectQuality={handleSelectQuality}
        onCancel={() => {
          setQualitySheetOpen(false);
          setInspecting(false);
        }}
      />

      <QuickPullModal
        visible={pullModalOpen}
        backendUrl={backendUrl}
        selectedQuality={selectedQuality}
        onChangeQuality={setSelectedQuality}
        onStartUrlJob={(url) => openQualityFlowForUrl(url)}
        onClose={() => setPullModalOpen(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: 10,
    paddingBottom: 28,
  },
  topUtilityRow: {
    alignItems: 'flex-end',
  },
  statusDotBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  titleBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  titleMain: {
    color: '#E4E4E7',
    fontSize: 22,
    fontWeight: '400',
    letterSpacing: 2.2,
  },
  orbSection: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
  },
  belowOrbSlot: {
    minHeight: 46,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressBlock: {
    width: '78%',
    alignItems: 'center',
    gap: 14,
  },
  progressLabel: {
    color: '#E4E4E7',
    fontSize: 13.5,
    fontWeight: '400',
    letterSpacing: 0.2,
  },
  progressTrack: {
    width: '100%',
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#323236',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.gold,
    borderRadius: 2,
  },
  feedbackPillError: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radii.md,
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.3)',
    maxWidth: '90%',
  },
  feedbackErrorText: {
    color: '#FCA5A5',
    fontSize: 12,
    textAlign: 'center',
  },
  bottomSection: {
    alignItems: 'center',
    marginBottom: 8,
  },
  videosBtn: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 24,
    paddingVertical: 10,
    position: 'relative',
  },
  videosLabel: {
    color: Colors.goldMuted,
    fontSize: 13,
    fontWeight: '400',
    letterSpacing: 3.5,
  },
  countDot: {
    position: 'absolute',
    top: 4,
    right: 10,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: Colors.cardElevated,
    borderWidth: 1,
    borderColor: Colors.goldMuted,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  countText: {
    color: Colors.gold,
    fontSize: 9.5,
    fontWeight: '700',
  },
});

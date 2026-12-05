import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radii, Spacing } from '../theme';
import { VideoInspectResponse } from '../types/media';
import { inspectVideoUrl } from '../services/api';
import {
  extractVideoUrl,
  formatBytes,
  formatDuration,
  getPlatformMeta,
  isYouTubeUrl,
} from '../utils/format';

interface QuickPullModalProps {
  visible: boolean;
  backendUrl: string;
  selectedQuality: string;
  onChangeQuality: (q: string) => void;
  onStartUrlJob: (url: string) => Promise<void>;
  onClose: () => void;
}

const DEFAULT_QUALITIES = [
  { id: 'BEST', label: 'Best' },
  { id: '1080P', label: '1080p' },
  { id: '720P', label: '720p' },
  { id: '480P', label: '480p' },
  { id: '360P', label: '360p' },
  { id: 'AUDIO_MP3', label: 'MP3 Audio' },
];

export const QuickPullModal: React.FC<QuickPullModalProps> = ({
  visible,
  backendUrl,
  selectedQuality,
  onChangeQuality,
  onStartUrlJob,
  onClose,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [inspected, setInspected] = useState<VideoInspectResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handlePaste = async () => {
    try {
      const text = await Clipboard.getStringAsync();
      if (text && text.trim()) {
        setUrlInput(text.trim());
        setErrorMsg(null);
      }
    } catch {
      setErrorMsg('Clipboard access unavailable. Paste link manually.');
    }
  };

  const handleInspect = async () => {
    const clean = extractVideoUrl(urlInput);
    if (!clean || !isYouTubeUrl(clean)) {
      setErrorMsg('Enter a valid YouTube video URL.');
      return;
    }
    setUrlInput(clean);
    setErrorMsg(null);
    setInspecting(true);
    try {
      const info = await inspectVideoUrl(backendUrl, clean);
      setInspected(info);
      if (info.formats?.length) {
        onChangeQuality(info.formats[0].id);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to inspect URL.');
    } finally {
      setInspecting(false);
    }
  };

  const handleDownload = async () => {
    const clean = extractVideoUrl(urlInput);
    if (!clean || !isYouTubeUrl(clean)) {
      setErrorMsg('Enter a valid YouTube video URL.');
      return;
    }
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await onStartUrlJob(clean);
      setUrlInput('');
      setInspected(null);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not start download.');
    } finally {
      setSubmitting(false);
    }
  };

  const qualityChoices =
    inspected?.formats && inspected.formats.length > 0
      ? inspected.formats
      : DEFAULT_QUALITIES.map((q) => ({
          id: q.id,
          label: q.label,
          filesizeBytes: null as number | null,
        }));

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>DOWNLOAD VIDEO</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={Colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.inputWrap}>
              <Ionicons name="logo-youtube" size={17} color={Colors.gold} />
              <TextInput
                style={styles.input}
                placeholder="Paste YouTube video link..."
                placeholderTextColor={Colors.textMuted}
                value={urlInput}
                onChangeText={(txt) => {
                  setUrlInput(txt);
                  if (inspected && inspected.url !== txt.trim()) setInspected(null);
                }}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Pressable onPress={handlePaste} style={styles.pasteBtn}>
                <Text style={styles.pasteText}>Paste</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={handleInspect}
              disabled={inspecting || !urlInput.trim()}
              style={[styles.inspectBtn, (!urlInput.trim() || inspecting) && styles.disabled]}
            >
              {inspecting ? (
                <ActivityIndicator size="small" color={Colors.gold} />
              ) : (
                <Ionicons name="search-outline" size={15} color={Colors.gold} />
              )}
              <Text style={styles.inspectBtnText}>
                {inspecting ? 'Checking Video...' : 'Preview Video Info'}
              </Text>
            </Pressable>

            {errorMsg && (
              <View style={styles.errBox}>
                <Text style={styles.errText}>{errorMsg}</Text>
              </View>
            )}

            {inspected && (
              <View style={styles.previewCard}>
                {inspected.thumbnailUrl ? (
                  <Image source={{ uri: inspected.thumbnailUrl }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, styles.thumbFallback]}>
                    <Ionicons name="videocam-outline" size={22} color={Colors.gold} />
                  </View>
                )}
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={styles.previewMeta}>
                    {getPlatformMeta(inspected.extractor).label} •{' '}
                    {formatDuration(inspected.durationSeconds)}
                  </Text>
                  <Text style={styles.previewTitle} numberOfLines={2}>
                    {inspected.title}
                  </Text>
                  <Text style={styles.previewSub} numberOfLines={1}>
                    {inspected.uploader}
                  </Text>
                </View>
              </View>
            )}

            <Text style={styles.sectionLabel}>QUALITY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.qRow}>
              {qualityChoices.map((fmt) => {
                const active = selectedQuality === fmt.id;
                return (
                  <Pressable
                    key={fmt.id}
                    onPress={() => onChangeQuality(fmt.id)}
                    style={[styles.qChip, active && styles.qChipActive]}
                  >
                    <Text style={[styles.qText, active && styles.qTextActive]}>
                      {fmt.label}
                    </Text>
                    {fmt.filesizeBytes ? (
                      <Text style={styles.qSize}>{formatBytes(fmt.filesizeBytes)}</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              onPress={handleDownload}
              disabled={submitting || !urlInput.trim()}
              style={[styles.goBtn, (!urlInput.trim() || submitting) && styles.disabled]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#121212" />
              ) : (
                <Text style={styles.goBtnText}>DOWNLOAD NOW</Text>
              )}
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.82)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: Colors.divider,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  headerTitle: {
    color: Colors.silver,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 3,
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    padding: Spacing.md,
    gap: 12,
    paddingBottom: 34,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingHorizontal: 12,
    gap: 8,
  },
  input: {
    flex: 1,
    color: Colors.textPrimary,
    paddingVertical: 11,
    fontSize: 13.5,
  },
  pasteBtn: {
    backgroundColor: Colors.goldSoft,
    borderRadius: Radii.sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pasteText: {
    color: Colors.gold,
    fontWeight: '700',
    fontSize: 12,
  },
  inspectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingVertical: 10,
  },
  inspectBtnText: {
    color: Colors.gold,
    fontSize: 12.5,
    fontWeight: '700',
  },
  disabled: {
    opacity: 0.45,
  },
  errBox: {
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    borderRadius: Radii.sm,
    padding: 10,
  },
  errText: {
    color: '#FCA5A5',
    fontSize: 12,
  },
  previewCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.goldMuted,
    borderRadius: Radii.md,
    padding: 10,
    alignItems: 'center',
  },
  thumb: {
    width: 88,
    height: 56,
    borderRadius: 6,
    backgroundColor: Colors.bg,
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewMeta: {
    color: Colors.gold,
    fontSize: 11,
    fontWeight: '700',
  },
  previewTitle: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  previewSub: {
    color: Colors.textMuted,
    fontSize: 11,
  },
  sectionLabel: {
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  qRow: {
    gap: 8,
  },
  qChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  qChipActive: {
    backgroundColor: Colors.goldSoft,
    borderColor: Colors.gold,
  },
  qText: {
    color: Colors.textSecondary,
    fontSize: 12.5,
    fontWeight: '600',
  },
  qTextActive: {
    color: Colors.gold,
    fontWeight: '700',
  },
  qSize: {
    color: Colors.textMuted,
    fontSize: 10.5,
  },
  goBtn: {
    backgroundColor: Colors.gold,
    borderRadius: Radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  goBtnText: {
    color: '#121212',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
});

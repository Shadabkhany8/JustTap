import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radii, Spacing } from '../theme';
import { MediaJob } from '../types/media';
import { renameJob, resolveMediaUrl } from '../services/api';
import { formatBytes } from '../utils/format';
import { downloadClipToDevice } from '../utils/download';
import { FourRingsIcon } from '../components/BlackholeIcons';

interface VaultScreenProps {
  backendUrl: string;
  jobs: MediaJob[];
  autoSave: boolean;
  refreshing: boolean;
  onToggleAutoSave: (next: boolean) => void;
  onBack: () => void;
  onRefresh: () => void;
  onOpenJob: (job: MediaJob) => void;
  onJobRenamed: (job: MediaJob) => void;
  onDeleteJob: (jobId: string) => void;
}

export const VaultScreen: React.FC<VaultScreenProps> = ({
  backendUrl,
  jobs,
  autoSave,
  refreshing,
  onToggleAutoSave,
  onBack,
  onRefresh,
  onOpenJob,
  onJobRenamed,
  onDeleteJob,
}) => {
  const [savingJobId, setSavingJobId] = useState<string | null>(null);
  const [menuJob, setMenuJob] = useState<MediaJob | null>(null);
  const [menuTop, setMenuTop] = useState<number>(150);
  const [renameTarget, setRenameTarget] = useState<MediaJob | null>(null);
  const [renameText, setRenameText] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelected = (jobId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(jobId)) next.delete(jobId);
      else next.add(jobId);
      return next;
    });
  };

  const handleQuickSave = async (
    job: MediaJob,
    mode: 'download' | 'gallery' | 'share'
  ) => {
    if (!job.sourceMedia) return;
    setSavingJobId(job.jobId);
    try {
      const uniqueName = `${job.jobId}_${job.sourceMedia.filename}`;
      const msg = await downloadClipToDevice(
        resolveMediaUrl(backendUrl, job.sourceMedia.downloadUrl),
        uniqueName,
        mode
      );
      if (Platform.OS !== 'web' && mode === 'gallery') {
        Alert.alert('Saved', msg);
      }
    } catch (err: any) {
      Alert.alert('Save Error', err?.message || 'Could not save video.');
    } finally {
      setSavingJobId(null);
    }
  };

  const handleBatchSave = async () => {
    const targets = jobs.filter(
      (j) => selectedIds.has(j.jobId) && j.sourceMedia
    );
    for (const j of targets) {
      await handleQuickSave(j, Platform.OS === 'web' ? 'download' : 'gallery');
    }
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const handleBatchDelete = async () => {
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      await onDeleteJob(id);
    }
    setSelectMode(false);
    setSelectedIds(new Set());
  };

  const openMenuAt = (job: MediaJob, pageY?: number) => {
    const winH = Dimensions.get('window').height;
    const clampedTop = Math.max(96, Math.min((pageY ?? 160) + 8, winH - 300));
    setMenuTop(clampedTop);
    setMenuJob(job);
  };

  const openRenameDialog = (job: MediaJob) => {
    setMenuJob(null);
    setRenameTarget(job);
    setRenameText(job.title);
  };

  const submitRename = async () => {
    if (!renameTarget || !renameText.trim()) return;
    setRenaming(true);
    try {
      const updated = await renameJob(
        backendUrl,
        renameTarget.jobId,
        renameText.trim()
      );
      onJobRenamed(updated);
      setRenameTarget(null);
    } catch (err: any) {
      Alert.alert('Rename Error', err?.message || 'Could not rename video.');
    } finally {
      setRenaming(false);
    }
  };

  return (
    <View style={styles.root}>
      {/* Top Header matching Image 4 + Screenshot 2 */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable onPress={onBack} style={styles.backBtn}>
            <Ionicons name="return-up-back" size={21} color={Colors.goldMuted} />
          </Pressable>
          <Pressable
            onPress={() => {
              setSelectMode((v) => !v);
              setSelectedIds(new Set());
            }}
          >
            <Text style={styles.selectText}>
              {selectMode ? 'Cancel' : 'Select'}
            </Text>
          </Pressable>
        </View>

        <Text style={styles.headerTitle}>V I D E O S</Text>

        <View style={styles.autoSaveWrap}>
          <View style={styles.togglePill}>
            <Pressable
              onPress={() => onToggleAutoSave(true)}
              style={[styles.toggleHalf, autoSave && styles.toggleHalfActive]}
            >
              <Text style={[styles.toggleText, autoSave && styles.toggleTextActive]}>
                ON
              </Text>
            </Pressable>
            <Pressable
              onPress={() => onToggleAutoSave(false)}
              style={[styles.toggleHalf, !autoSave && styles.toggleHalfActive]}
            >
              <Text style={[styles.toggleText, !autoSave && styles.toggleTextActive]}>
                OFF
              </Text>
            </Pressable>
          </View>
          <Text style={styles.autoSaveLabel}>Auto save</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.gold}
          />
        }
      >
        {jobs.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="film-outline" size={34} color={Colors.textMuted} />
            <Text style={styles.emptyTitle}>No Videos Yet</Text>
            <Text style={styles.emptySub}>
              Copy a YouTube video link and tap the Black Hole to download.
            </Text>
          </View>
        ) : (
          <View>
            {jobs.map((job) => {
              const thumbUri = job.sourceMedia?.thumbnailUrl
                ? resolveMediaUrl(backendUrl, job.sourceMedia.thumbnailUrl)
                : null;
              const isBusy = job.status !== 'COMPLETED' && job.status !== 'FAILED';
              const isSelected = selectedIds.has(job.jobId);
              const displayName =
                job.sourceMedia?.filename && job.title === 'Downloaded Video'
                  ? job.sourceMedia.filename
                  : job.title;

              return (
                <Pressable
                  key={job.jobId}
                  onPress={() =>
                    selectMode ? toggleSelected(job.jobId) : onOpenJob(job)
                  }
                  onLongPress={(e) => openMenuAt(job, e.nativeEvent?.pageY)}
                  style={styles.row}
                >
                  {selectMode && (
                    <Ionicons
                      name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={isSelected ? Colors.gold : Colors.textMuted}
                    />
                  )}

                  {thumbUri ? (
                    <Image source={{ uri: thumbUri }} style={styles.thumb} />
                  ) : (
                    <View style={[styles.thumb, styles.thumbFallback]}>
                      <Ionicons
                        name={
                          job.status === 'FAILED'
                            ? 'alert-circle-outline'
                            : 'videocam-outline'
                        }
                        size={18}
                        color={job.status === 'FAILED' ? Colors.crimson : Colors.textMuted}
                      />
                    </View>
                  )}

                  <View style={styles.rowMiddle}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {displayName}
                    </Text>
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {savingJobId === job.jobId
                        ? 'Saving to device...'
                        : isBusy
                          ? `${job.progressPercent}% • ${formatBytes(job.downloadedBytes)}${
                              job.totalBytes ? ` of ${formatBytes(job.totalBytes)}` : ''
                            }`
                          : job.status === 'FAILED'
                            ? job.error || 'Download failed'
                            : formatBytes(job.sourceMedia?.sizeBytes)}
                    </Text>
                    {isBusy && (
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            { width: `${job.progressPercent}%` },
                          ]}
                        />
                      </View>
                    )}
                  </View>

                  {!selectMode && (
                    <Pressable
                      onPress={(e) => openMenuAt(job, e.nativeEvent?.pageY)}
                      style={styles.ringsBtn}
                      hitSlop={10}
                    >
                      <FourRingsIcon color={Colors.goldMuted} />
                    </Pressable>
                  )}
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Multi-select bottom action bar */}
      {selectMode && selectedIds.size > 0 && (
        <View style={styles.batchBar}>
          <Pressable onPress={handleBatchSave} style={styles.batchBtn}>
            <Ionicons name="download-outline" size={17} color={Colors.gold} />
            <Text style={styles.batchBtnText}>Save ({selectedIds.size})</Text>
          </Pressable>
          <Pressable onPress={handleBatchDelete} style={styles.batchBtn}>
            <Ionicons name="trash-outline" size={17} color={Colors.crimson} />
            <Text style={[styles.batchBtnText, { color: Colors.crimson }]}>
              Delete ({selectedIds.size})
            </Text>
          </Pressable>
        </View>
      )}

      {/* Context Menu Popup matching Image 4 */}
      <Modal
        visible={Boolean(menuJob)}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuJob(null)}
      >
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuJob(null)}>
          {menuJob && (
            <Pressable
              style={[styles.menuCard, { top: menuTop }]}
              onPress={(e) => e.stopPropagation?.()}
            >
              <MenuRow
                icon="download-outline"
                label="Save"
                disabled={!menuJob.sourceMedia}
                onPress={() => {
                  const target = menuJob;
                  setMenuJob(null);
                  handleQuickSave(
                    target,
                    Platform.OS === 'web' ? 'download' : 'gallery'
                  );
                }}
              />
              <MenuRow
                icon="share-outline"
                label="Share"
                disabled={!menuJob.sourceMedia}
                onPress={() => {
                  const target = menuJob;
                  setMenuJob(null);
                  handleQuickSave(
                    target,
                    Platform.OS === 'web' ? 'download' : 'share'
                  );
                }}
              />
              <MenuRow
                icon="open-outline"
                label="Open with"
                disabled={!menuJob.sourceMedia}
                onPress={() => {
                  const target = menuJob;
                  setMenuJob(null);
                  if (Platform.OS === 'web') {
                    onOpenJob(target);
                  } else {
                    handleQuickSave(target, 'share');
                  }
                }}
              />
              <MenuRow
                icon="pencil-outline"
                label="Rename"
                onPress={() => openRenameDialog(menuJob)}
              />
              <MenuRow
                icon="trash-outline"
                label="Delete"
                danger
                last
                onPress={() => {
                  const id = menuJob.jobId;
                  setMenuJob(null);
                  onDeleteJob(id);
                }}
              />
            </Pressable>
          )}
        </Pressable>
      </Modal>

      {/* Rename Modal */}
      <Modal
        visible={Boolean(renameTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setRenameTarget(null)}
      >
        <View style={styles.renameBackdrop}>
          <View style={styles.renameCard}>
            <Text style={styles.renameTitle}>Rename Video</Text>
            <TextInput
              style={styles.renameInput}
              value={renameText}
              onChangeText={setRenameText}
              placeholder="Video title"
              placeholderTextColor={Colors.textMuted}
              autoFocus
            />
            <View style={styles.renameActions}>
              <Pressable
                onPress={() => setRenameTarget(null)}
                style={styles.renameCancel}
              >
                <Text style={styles.renameCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={submitRename}
                disabled={renaming || !renameText.trim()}
                style={styles.renameSave}
              >
                {renaming ? (
                  <ActivityIndicator size="small" color="#121212" />
                ) : (
                  <Text style={styles.renameSaveText}>Save</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const MenuRow: React.FC<{
  icon: any;
  label: string;
  danger?: boolean;
  disabled?: boolean;
  last?: boolean;
  onPress: () => void;
}> = ({ icon, label, danger, disabled, onPress }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    style={({ pressed }) => [
      styles.menuRow,
      pressed && { backgroundColor: 'rgba(255,255,255,0.06)' },
      disabled && { opacity: 0.4 },
    ]}
  >
    <Ionicons
      name={icon}
      size={20}
      color={danger ? Colors.crimson : '#F4F4F5'}
    />
    <Text style={[styles.menuLabel, danger && { color: Colors.crimson }]}>
      {label}
    </Text>
  </Pressable>
);

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 94,
  },
  backBtn: {
    padding: 4,
  },
  selectText: {
    color: Colors.gold,
    fontSize: 15,
    fontWeight: '500',
  },
  headerTitle: {
    color: '#B8B8BE',
    fontSize: 14,
    fontWeight: '400',
    letterSpacing: 3.2,
  },
  autoSaveWrap: {
    alignItems: 'center',
    gap: 3,
    minWidth: 74,
  },
  togglePill: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Colors.divider,
    overflow: 'hidden',
  },
  toggleHalf: {
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  toggleHalfActive: {
    backgroundColor: Colors.gold,
  },
  toggleText: {
    color: Colors.textMuted,
    fontSize: 10.5,
    fontWeight: '700',
  },
  toggleTextActive: {
    color: '#121212',
  },
  autoSaveLabel: {
    color: Colors.goldMuted,
    fontSize: 9.5,
    fontWeight: '500',
  },
  listContent: {
    paddingBottom: 70,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
    gap: 12,
  },
  thumb: {
    width: 66,
    height: 40,
    borderRadius: 4,
    backgroundColor: '#000',
  },
  thumbFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.divider,
  },
  rowMiddle: {
    flex: 1,
    gap: 3,
  },
  rowTitle: {
    color: '#D4D4D8',
    fontSize: 13.5,
    fontWeight: '400',
  },
  rowMeta: {
    color: Colors.textMuted,
    fontSize: 11,
  },
  progressTrack: {
    height: 2.5,
    backgroundColor: Colors.divider,
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.gold,
  },
  ringsBtn: {
    padding: 4,
  },
  emptyBox: {
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingTop: 110,
    gap: 10,
  },
  emptyTitle: {
    color: Colors.silver,
    fontSize: 15,
    fontWeight: '600',
  },
  emptySub: {
    color: Colors.textMuted,
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  batchBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.divider,
    paddingVertical: 12,
  },
  batchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  batchBtnText: {
    color: Colors.gold,
    fontSize: 14,
    fontWeight: '600',
  },
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  menuCard: {
    position: 'absolute',
    right: 16,
    width: 240,
    backgroundColor: 'rgba(28, 28, 30, 0.96)',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    paddingVertical: 8,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.6,
    shadowRadius: 28,
    elevation: 18,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    paddingHorizontal: 22,
    paddingVertical: 14,
  },
  menuLabel: {
    color: '#F4F4F5',
    fontSize: 16.5,
    fontWeight: '400',
  },
  renameBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  renameCard: {
    backgroundColor: '#1E1E20',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#323236',
    padding: 18,
    gap: 14,
  },
  renameTitle: {
    color: '#F4F4F5',
    fontSize: 16,
    fontWeight: '700',
  },
  renameInput: {
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.sm,
    color: Colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  renameActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  renameCancel: {
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  renameCancelText: {
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  renameSave: {
    backgroundColor: Colors.gold,
    borderRadius: Radii.sm,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  renameSaveText: {
    color: '#121212',
    fontWeight: '700',
  },
});

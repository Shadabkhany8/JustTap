import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme';
import { VideoInspectResponse } from '../types/media';
import { formatBytes } from '../utils/format';

interface ChooseQualityModalProps {
  visible: boolean;
  inspecting: boolean;
  inspected: VideoInspectResponse | null;
  errorMsg: string | null;
  onSelectQuality: (qualityId: string) => void;
  onCancel: () => void;
}

interface TierOption {
  code: 'SD' | 'MD' | 'HD';
  title: string;
  qualityId: string;
  resolutionText: string;
}

function buildTiers(inspected: VideoInspectResponse | null): TierOption[] {
  const formats = inspected?.formats || [];
  const findFmt = (id: string) => formats.find((f) => f.id === id);

  const f360 = findFmt('360P');
  const f720 = findFmt('720P');
  const f1080 = findFmt('1080P');

  return [
    {
      code: 'SD',
      title: 'Standard',
      qualityId: '360P',
      resolutionText: f360?.filesizeBytes
        ? `360p · ${formatBytes(f360.filesizeBytes, 2)}`
        : '360p',
    },
    {
      code: 'MD',
      title: 'Balanced',
      qualityId: '720P',
      resolutionText: f720?.filesizeBytes
        ? `720p · ${formatBytes(f720.filesizeBytes, 2)}`
        : '720p',
    },
    {
      code: 'HD',
      title: 'High definition',
      qualityId: '1080P',
      resolutionText: f1080?.filesizeBytes
        ? `1080p · ${formatBytes(f1080.filesizeBytes, 2)}`
        : '1080p',
    },
  ];
}

export const ChooseQualityModal: React.FC<ChooseQualityModalProps> = ({
  visible,
  inspecting,
  inspected,
  errorMsg,
  onSelectQuality,
  onCancel,
}) => {
  const tiers = buildTiers(inspected);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Pressable style={styles.dismissArea} onPress={onCancel} />
        <View style={styles.sheet}>
          <View style={styles.handle} />

          <Text style={styles.title}>Choose quality</Text>
          <Text style={styles.subtitle}>Choose video quality.</Text>

          {inspecting ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="small" color={Colors.gold} />
              <Text style={styles.loadingText}>Checking available sizes...</Text>
            </View>
          ) : errorMsg ? (
            <View style={styles.errorWrap}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <View style={styles.cards}>
            {tiers.map((tier) => (
              <Pressable
                key={tier.code}
                onPress={() => onSelectQuality(tier.qualityId)}
                disabled={inspecting}
                style={({ pressed }) => [
                  styles.card,
                  pressed && { backgroundColor: '#2A2A2D' },
                  inspecting && { opacity: 0.55 },
                ]}
              >
                <Text style={styles.badgeCode}>{tier.code}</Text>
                <View style={styles.cardMiddle}>
                  <Text style={styles.cardTitle}>{tier.title}</Text>
                  <Text style={styles.cardSub}>{tier.resolutionText}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#6E6E73" />
              </Pressable>
            ))}
          </View>

          <Pressable onPress={onCancel} style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    backgroundColor: '#19191B',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 30,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#4E4E52',
    alignSelf: 'center',
    marginBottom: 22,
  },
  title: {
    color: '#F4F4F5',
    fontSize: 22,
    fontWeight: '700',
  },
  subtitle: {
    color: '#8E8E93',
    fontSize: 13.5,
    marginTop: 5,
    marginBottom: 20,
  },
  loadingWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  loadingText: {
    color: Colors.textSecondary,
    fontSize: 12.5,
  },
  errorWrap: {
    backgroundColor: 'rgba(248, 113, 113, 0.14)',
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
  },
  errorText: {
    color: '#FCA5A5',
    fontSize: 12,
  },
  cards: {
    gap: 12,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#212123',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#2D2D30',
    paddingVertical: 18,
    paddingHorizontal: 20,
    gap: 20,
  },
  badgeCode: {
    color: '#E5B060',
    fontSize: 16,
    fontWeight: '600',
    width: 30,
  },
  cardMiddle: {
    flex: 1,
    gap: 5,
  },
  cardTitle: {
    color: '#F4F4F5',
    fontSize: 16,
    fontWeight: '600',
  },
  cardSub: {
    color: '#8E8E93',
    fontSize: 13.5,
  },
  cancelBtn: {
    alignItems: 'center',
    paddingVertical: 18,
    marginTop: 8,
  },
  cancelText: {
    color: '#8E8E93',
    fontSize: 15.5,
    fontWeight: '500',
  },
});

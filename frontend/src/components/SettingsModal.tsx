import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Radii, Spacing } from '../theme';
import { HealthStatusResponse } from '../types/media';
import {
  clearCookieSettings,
  getDefaultBackendUrl,
  getHealth,
  saveBackendUrl,
  updateCookieSettings,
} from '../services/api';

interface SettingsModalProps {
  visible: boolean;
  backendUrl: string;
  health: HealthStatusResponse | null;
  onClose: () => void;
  onUpdated: (newUrl: string, health: HealthStatusResponse | null) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  visible,
  backendUrl,
  health,
  onClose,
  onUpdated,
}) => {
  const [urlInput, setUrlInput] = useState(backendUrl);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [selectedBrowser, setSelectedBrowser] = useState(health?.cookiesFromBrowser || '');
  const [cookiesTxt, setCookiesTxt] = useState('');
  const [savingCookies, setSavingCookies] = useState(false);

  useEffect(() => {
    if (visible) {
      setUrlInput(backendUrl);
      setSelectedBrowser(health?.cookiesFromBrowser || '');
      setFeedback(null);
    }
  }, [visible, backendUrl, health?.cookiesFromBrowser]);

  const testAndSave = async (targetUrl: string) => {
    setTesting(true);
    setFeedback(null);
    try {
      const normalized = await saveBackendUrl(targetUrl);
      const result = await getHealth(normalized);
      onUpdated(normalized, result);
      setFeedback(`Connected! yt-dlp ${result.ytDlpVersion || ''} & ffmpeg ready.`);
    } catch (err: any) {
      setFeedback(`Connection failed: ${err?.message || 'Unable to reach server'}`);
      onUpdated(targetUrl.trim().replace(/\/+$/, ''), null);
    } finally {
      setTesting(false);
    }
  };

  const handleSaveCookies = async (browserOverride?: string) => {
    const browser = browserOverride !== undefined ? browserOverride : selectedBrowser;
    setSelectedBrowser(browser);
    setSavingCookies(true);
    setFeedback(null);
    try {
      const updated = await updateCookieSettings(backendUrl, {
        cookiesFromBrowser: browser,
        cookiesTxt: cookiesTxt.trim() ? cookiesTxt : undefined,
      });
      onUpdated(backendUrl, updated);
      setCookiesTxt('');
      setFeedback(
        updated.cookiesFileConfigured
          ? 'Saved cookies.txt to backend.'
          : browser
            ? `Using ${browser} cookies for yt-dlp.`
            : 'Cleared browser cookie selection.'
      );
    } catch (err: any) {
      setFeedback(`Cookie save failed: ${err?.message || 'Error'}`);
    } finally {
      setSavingCookies(false);
    }
  };

  const handleClearCookies = async () => {
    setSavingCookies(true);
    setFeedback(null);
    try {
      const updated = await clearCookieSettings(backendUrl);
      setSelectedBrowser('');
      setCookiesTxt('');
      onUpdated(backendUrl, updated);
      setFeedback('Cleared all saved yt-dlp cookies.');
    } catch (err: any) {
      setFeedback(`Failed to clear cookies: ${err?.message || 'Error'}`);
    } finally {
      setSavingCookies(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Engine & Server Settings</Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={Colors.textSecondary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.label}>Spring Boot Backend URL</Text>
            <Text style={styles.hint}>
              Use http://localhost:8080 on Web, http://10.0.2.2:8080 on Android Emulator, or your PC's LAN IP (e.g. http://192.168.1.50:8080) on a physical phone.
            </Text>

            <TextInput
              style={styles.input}
              value={urlInput}
              onChangeText={setUrlInput}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="http://localhost:8080"
              placeholderTextColor={Colors.textMuted}
            />

            <View style={styles.btnRow}>
              <Pressable
                onPress={() => {
                  const def = getDefaultBackendUrl();
                  setUrlInput(def);
                  testAndSave(def);
                }}
                style={styles.secondaryBtn}
              >
                <Text style={styles.secondaryBtnText}>Reset Default</Text>
              </Pressable>
              <Pressable
                onPress={() => testAndSave(urlInput)}
                style={styles.primaryBtn}
                disabled={testing}
              >
                {testing ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save & Test</Text>
                )}
              </Pressable>
            </View>

            {feedback && (
              <View style={styles.feedbackBox}>
                <Text style={styles.feedbackText}>{feedback}</Text>
              </View>
            )}

            <Text style={[styles.label, { marginTop: 10 }]}>Engine Diagnostics</Text>
            <View style={styles.diagCard}>
              <DiagRow
                label="Spring Boot API"
                ok={Boolean(health)}
                detail={health ? health.status : 'Offline / Unreachable'}
              />
              <DiagRow
                label="yt-dlp Downloader"
                ok={Boolean(health?.ytDlpAvailable)}
                detail={
                  health?.ytDlpAvailable
                    ? `v${health.ytDlpVersion} (yt-dlp/yt-dlp)`
                    : 'Not detected'
                }
              />
              <DiagRow
                label="FFmpeg Splitter"
                ok={Boolean(health?.ffmpegAvailable)}
                detail={health?.ffmpegAvailable ? health.ffmpegVersion || 'Ready' : 'Not detected'}
              />
              <DiagRow
                label="FFprobe Inspector"
                ok={Boolean(health?.ffprobeAvailable)}
                detail={health?.ffprobeAvailable ? 'Available' : 'Not detected'}
              />
            </View>

            <Text style={[styles.label, { marginTop: 10 }]}>
              YouTube Auth (yt-dlp Cookies)
            </Text>
            <Text style={styles.hint}>
              If YouTube asks to sign in ("confirm you're not a bot"), pick a logged-in PC browser or paste an exported Netscape cookies.txt file.
            </Text>

            <View style={styles.browserRow}>
              {[
                { id: '', label: 'None' },
                { id: 'firefox', label: 'Firefox' },
                { id: 'edge', label: 'Edge' },
                { id: 'chrome', label: 'Chrome' },
                { id: 'brave', label: 'Brave' },
              ].map((b) => {
                const active = selectedBrowser === b.id;
                return (
                  <Pressable
                    key={b.label}
                    onPress={() => handleSaveCookies(b.id)}
                    style={[styles.browserChip, active && styles.browserChipActive]}
                    disabled={savingCookies || !health}
                  >
                    <Text
                      style={[
                        styles.browserChipText,
                        active && styles.browserChipTextActive,
                      ]}
                    >
                      {b.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              style={[styles.input, styles.cookiesInput]}
              value={cookiesTxt}
              onChangeText={setCookiesTxt}
              multiline
              numberOfLines={4}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={
                health?.cookiesFileConfigured
                  ? 'cookies.txt is active on backend (paste here to replace)'
                  : 'Optional: paste Netscape cookies.txt contents here...'
              }
              placeholderTextColor={Colors.textMuted}
            />

            <View style={styles.btnRow}>
              <Pressable
                onPress={handleClearCookies}
                style={styles.secondaryBtn}
                disabled={savingCookies || !health}
              >
                <Text style={styles.secondaryBtnText}>Clear Cookies</Text>
              </Pressable>
              <Pressable
                onPress={() => handleSaveCookies()}
                style={styles.primaryBtn}
                disabled={savingCookies || !health}
              >
                {savingCookies ? (
                  <ActivityIndicator size="small" color="#FFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save Cookies</Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const DiagRow: React.FC<{ label: string; ok: boolean; detail: string }> = ({
  label,
  ok,
  detail,
}) => (
  <View style={styles.diagRow}>
    <View style={styles.diagLeft}>
      <View style={[styles.dot, { backgroundColor: ok ? Colors.emerald : Colors.crimson }]} />
      <Text style={styles.diagLabel}>{label}</Text>
    </View>
    <Text style={styles.diagDetail} numberOfLines={1}>
      {detail}
    </Text>
  </View>
);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.82)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderColor: Colors.divider,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.divider,
  },
  title: {
    color: Colors.textPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  body: {
    padding: Spacing.md,
    gap: 12,
    paddingBottom: 30,
  },
  label: {
    color: Colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  hint: {
    color: Colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  input: {
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    color: Colors.textPrimary,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryBtn: {
    flex: 1,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: Colors.textSecondary,
    fontWeight: '700',
    fontSize: 13,
  },
  primaryBtn: {
    flex: 1.5,
    backgroundColor: Colors.gold,
    borderRadius: Radii.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#121212',
    fontWeight: '700',
    fontSize: 14,
  },
  feedbackBox: {
    backgroundColor: Colors.cardElevated,
    borderRadius: Radii.sm,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  feedbackText: {
    color: Colors.textPrimary,
    fontSize: 12.5,
  },
  diagCard: {
    backgroundColor: Colors.card,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    gap: 10,
  },
  diagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  diagLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  diagLabel: {
    color: Colors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  diagDetail: {
    color: Colors.textSecondary,
    fontSize: 12,
    flexShrink: 1,
    textAlign: 'right',
  },
  browserRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  browserChip: {
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  browserChipActive: {
    backgroundColor: Colors.goldSoft,
    borderColor: Colors.gold,
  },
  browserChipText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '700',
  },
  browserChipTextActive: {
    color: Colors.gold,
  },
  cookiesInput: {
    minHeight: 82,
    textAlignVertical: 'top',
    fontSize: 12,
  },
});

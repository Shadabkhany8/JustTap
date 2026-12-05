import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from './src/theme';
import { HealthStatusResponse, MediaJob } from './src/types/media';
import {
  deleteJob,
  getDefaultBackendUrl,
  getHealth,
  getJob,
  listJobs,
  loadSavedBackendUrl,
  resolveMediaUrl,
} from './src/services/api';
import { downloadClipToDevice, requestGalleryWritePermission } from './src/utils/download';
import { HomeScreen } from './src/screens/HomeScreen';
import { VaultScreen } from './src/screens/VaultScreen';
import { NativeVideoPlayer } from './src/components/NativeVideoPlayer';
import { SettingsModal } from './src/components/SettingsModal';

const AUTO_SAVE_KEY = 'blackhole_auto_save';

type ScreenView = 'BLACKHOLE' | 'VIDEOS';

function AppContent() {
  const [screen, setScreen] = useState<ScreenView>('BLACKHOLE');
  const [backendUrl, setBackendUrl] = useState<string>(getDefaultBackendUrl());
  const [health, setHealth] = useState<HealthStatusResponse | null>(null);
  const [jobs, setJobs] = useState<MediaJob[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [modalJobId, setModalJobId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [autoSave, setAutoSave] = useState(false);

  const autoSavedIdsRef = useRef<Set<string>>(new Set());
  const prevStatusRef = useRef<Map<string, string>>(new Map());

  const refreshAll = useCallback(async (url: string) => {
    try {
      const [h, j] = await Promise.all([getHealth(url), listJobs(url)]);
      setHealth(h);
      setJobs(j);
      for (const item of j) {
        if (!prevStatusRef.current.has(item.jobId)) {
          prevStatusRef.current.set(item.jobId, item.status);
          if (item.status === 'COMPLETED') {
            autoSavedIdsRef.current.add(item.jobId);
          }
        }
      }
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(AUTO_SAVE_KEY)
      .then((val) => {
        if (mounted && val === 'true') setAutoSave(true);
      })
      .catch(() => {});

    loadSavedBackendUrl().then((saved) => {
      if (!mounted) return;
      setBackendUrl(saved);
      refreshAll(saved);
    });
    return () => {
      mounted = false;
    };
  }, [refreshAll]);

  const handleToggleAutoSave = async (next: boolean) => {
    if (next && Platform.OS !== 'web') {
      await requestGalleryWritePermission().catch(() => false);
    }
    setAutoSave(next);
    try {
      await AsyncStorage.setItem(AUTO_SAVE_KEY, next ? 'true' : 'false');
    } catch {
      // ignore
    }
  };

  const triggerAutoSaveForJob = useCallback(
    async (job: MediaJob) => {
      if (!autoSave || autoSavedIdsRef.current.has(job.jobId)) return;
      autoSavedIdsRef.current.add(job.jobId);
      const mode = Platform.OS === 'web' ? 'download' : 'gallery';
      try {
        if (job.sourceMedia) {
          await downloadClipToDevice(
            resolveMediaUrl(backendUrl, job.sourceMedia.downloadUrl),
            `${job.jobId}_${job.sourceMedia.filename}`,
            mode
          );
        }
      } catch {
        // ignore background auto-save permission issues
      }
    },
    [autoSave, backendUrl]
  );

  const activeJobs = useMemo(
    () =>
      jobs.filter(
        (j) =>
          j.status === 'QUEUED' ||
          j.status === 'FETCHING_INFO' ||
          j.status === 'DOWNLOADING' ||
          j.status === 'SPLITTING'
      ),
    [jobs]
  );

  useEffect(() => {
    if (activeJobs.length === 0) return;
    const timer = setInterval(async () => {
      try {
        const updates = await Promise.all(
          activeJobs.map((aj) => getJob(backendUrl, aj.jobId))
        );
        setJobs((prev) => {
          const map = new Map(prev.map((p) => [p.jobId, p]));
          for (const u of updates) {
            const oldStatus = prevStatusRef.current.get(u.jobId);
            prevStatusRef.current.set(u.jobId, u.status);
            if (oldStatus !== 'COMPLETED' && u.status === 'COMPLETED') {
              triggerAutoSaveForJob(u);
            }
            map.set(u.jobId, u);
          }
          return Array.from(map.values()).sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt)
          );
        });
      } catch {
        // ignore transient poll failures
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [activeJobs, backendUrl, triggerAutoSaveForJob]);

  const handleJobStarted = (job: MediaJob) => {
    prevStatusRef.current.set(job.jobId, job.status);
    setActiveJobId(job.jobId);
    setJobs((prev) => [job, ...prev.filter((p) => p.jobId !== job.jobId)]);
  };

  const handleJobUpdated = (job: MediaJob) => {
    setJobs((prev) => prev.map((p) => (p.jobId === job.jobId ? job : p)));
  };

  const handleDeleteJob = async (jobId: string) => {
    try {
      await deleteJob(backendUrl, jobId);
      setJobs((prev) => prev.filter((p) => p.jobId !== jobId));
      if (activeJobId === jobId) setActiveJobId(null);
      if (modalJobId === jobId) setModalJobId(null);
    } catch {
      // ignore
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await refreshAll(backendUrl);
    setRefreshing(false);
  };

  const activeJob = useMemo(
    () => jobs.find((j) => j.jobId === activeJobId) || null,
    [jobs, activeJobId]
  );

  const modalJob = useMemo(
    () => (modalJobId ? jobs.find((j) => j.jobId === modalJobId) || null : null),
    [jobs, modalJobId]
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="light" />
      <View style={styles.shell}>
        {screen === 'BLACKHOLE' ? (
          <HomeScreen
            backendUrl={backendUrl}
            health={health}
            activeJob={activeJob}
            hasActiveDownload={activeJobs.length > 0}
            jobsCount={jobs.length}
            onJobStarted={handleJobStarted}
            onOpenJob={(j) => setModalJobId(j.jobId)}
            onOpenVideos={() => {
              setScreen('VIDEOS');
              refreshAll(backendUrl);
            }}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        ) : (
          <VaultScreen
            backendUrl={backendUrl}
            jobs={jobs}
            autoSave={autoSave}
            refreshing={refreshing}
            onToggleAutoSave={handleToggleAutoSave}
            onBack={() => setScreen('BLACKHOLE')}
            onRefresh={handleManualRefresh}
            onOpenJob={(j) => setModalJobId(j.jobId)}
            onJobRenamed={handleJobUpdated}
            onDeleteJob={handleDeleteJob}
          />
        )}
      </View>

      <NativeVideoPlayer
        job={modalJob}
        backendUrl={backendUrl}
        onClose={() => setModalJobId(null)}
      />

      <SettingsModal
        visible={settingsOpen}
        backendUrl={backendUrl}
        health={health}
        onClose={() => setSettingsOpen(false)}
        onUpdated={(newUrl, nextHealth) => {
          setBackendUrl(newUrl);
          setHealth(nextHealth);
          if (nextHealth) refreshAll(newUrl);
        }}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  shell: {
    flex: 1,
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
    backgroundColor: Colors.bg,
  },
});

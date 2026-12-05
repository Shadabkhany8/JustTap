export type SplitPreset =
  | 'FULL'
  | 'IG_STORY_15S'
  | 'WHATSAPP_30S'
  | 'REELS_60S'
  | 'CUSTOM';

export type JobStatus =
  | 'QUEUED'
  | 'FETCHING_INFO'
  | 'DOWNLOADING'
  | 'SPLITTING'
  | 'COMPLETED'
  | 'FAILED';

export interface VideoFormatOption {
  id: string;
  label: string;
  resolution: string;
  ext: string;
  filesizeBytes: number | null;
  audioOnly: boolean;
}

export interface VideoInspectResponse {
  url: string;
  title: string;
  uploader: string;
  extractor: string;
  durationSeconds: number;
  thumbnailUrl: string;
  viewCount: number | null;
  formats: VideoFormatOption[];
}

export interface CreateJobRequest {
  url: string;
  quality: string;
  preset: SplitPreset;
  customSplitSeconds?: number;
  trimStartSeconds?: number;
  trimEndSeconds?: number;
  fastCopy?: boolean;
  muteAudio?: boolean;
}

export interface ResplitRequest {
  preset: SplitPreset;
  customSplitSeconds?: number;
  trimStartSeconds?: number;
  trimEndSeconds?: number;
  fastCopy?: boolean;
  muteAudio?: boolean;
}

export interface SplitClipInfo {
  index: number;
  totalClips: number;
  filename: string;
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
  sizeBytes: number;
  streamUrl: string;
  downloadUrl: string;
}

export interface SourceMediaInfo {
  filename: string;
  durationSeconds: number;
  sizeBytes: number;
  width: number;
  height: number;
  audioOnly: boolean;
  streamUrl: string;
  downloadUrl: string;
  thumbnailUrl: string | null;
}

export interface MediaJob {
  jobId: string;
  sourceType: 'URL' | 'LOCAL_UPLOAD';
  originalUrl: string | null;
  title: string;
  uploader: string | null;
  extractor: string | null;
  quality: string;
  preset: SplitPreset;
  splitSeconds: number;
  trimStartSeconds: number | null;
  trimEndSeconds: number | null;
  fastCopy: boolean;
  muteAudio: boolean;
  status: JobStatus;
  progressPercent: number;
  downloadedBytes?: number;
  totalBytes?: number;
  stageMessage: string;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  sourceMedia: SourceMediaInfo | null;
  clips: SplitClipInfo[];
  zipUrl: string | null;
}

export interface HealthStatusResponse {
  status: string;
  ytDlpAvailable: boolean;
  ytDlpPath: string | null;
  ytDlpVersion: string | null;
  ytDlpSourceUrl: string;
  ffmpegAvailable: boolean;
  ffmpegPath: string | null;
  ffmpegVersion: string | null;
  ffprobeAvailable: boolean;
  storageDir: string;
  activeJobs: number;
  totalJobs: number;
  cookiesFromBrowser?: string | null;
  cookiesFileConfigured?: boolean;
}

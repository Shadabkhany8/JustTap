package com.blackhole.splitter.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

public class MediaJob {
    private String jobId;
    private String sourceType; // URL or LOCAL_UPLOAD
    private String originalUrl;
    private String title;
    private String uploader;
    private String extractor;
    private String quality;
    private SplitPreset preset;
    private int splitSeconds;
    private Double trimStartSeconds;
    private Double trimEndSeconds;
    private boolean fastCopy;
    private boolean muteAudio;
    private JobStatus status;
    private int progressPercent;
    private long downloadedBytes;
    private long totalBytes;
    private String stageMessage;
    private String error;
    private Instant createdAt;
    private Instant updatedAt;
    private SourceMediaInfo sourceMedia;
    private List<SplitClipInfo> clips = new ArrayList<>();
    private String zipUrl;

    public MediaJob() {
    }

    public String getJobId() {
        return jobId;
    }

    public void setJobId(String jobId) {
        this.jobId = jobId;
    }

    public String getSourceType() {
        return sourceType;
    }

    public void setSourceType(String sourceType) {
        this.sourceType = sourceType;
    }

    public String getOriginalUrl() {
        return originalUrl;
    }

    public void setOriginalUrl(String originalUrl) {
        this.originalUrl = originalUrl;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getUploader() {
        return uploader;
    }

    public void setUploader(String uploader) {
        this.uploader = uploader;
    }

    public String getExtractor() {
        return extractor;
    }

    public void setExtractor(String extractor) {
        this.extractor = extractor;
    }

    public String getQuality() {
        return quality;
    }

    public void setQuality(String quality) {
        this.quality = quality;
    }

    public SplitPreset getPreset() {
        return preset;
    }

    public void setPreset(SplitPreset preset) {
        this.preset = preset;
    }

    public int getSplitSeconds() {
        return splitSeconds;
    }

    public void setSplitSeconds(int splitSeconds) {
        this.splitSeconds = splitSeconds;
    }

    public Double getTrimStartSeconds() {
        return trimStartSeconds;
    }

    public void setTrimStartSeconds(Double trimStartSeconds) {
        this.trimStartSeconds = trimStartSeconds;
    }

    public Double getTrimEndSeconds() {
        return trimEndSeconds;
    }

    public void setTrimEndSeconds(Double trimEndSeconds) {
        this.trimEndSeconds = trimEndSeconds;
    }

    public boolean isFastCopy() {
        return fastCopy;
    }

    public void setFastCopy(boolean fastCopy) {
        this.fastCopy = fastCopy;
    }

    public boolean isMuteAudio() {
        return muteAudio;
    }

    public void setMuteAudio(boolean muteAudio) {
        this.muteAudio = muteAudio;
    }

    public JobStatus getStatus() {
        return status;
    }

    public void setStatus(JobStatus status) {
        this.status = status;
    }

    public int getProgressPercent() {
        return progressPercent;
    }

    public void setProgressPercent(int progressPercent) {
        this.progressPercent = progressPercent;
    }

    public long getDownloadedBytes() {
        return downloadedBytes;
    }

    public void setDownloadedBytes(long downloadedBytes) {
        this.downloadedBytes = downloadedBytes;
    }

    public long getTotalBytes() {
        return totalBytes;
    }

    public void setTotalBytes(long totalBytes) {
        this.totalBytes = totalBytes;
    }

    public String getStageMessage() {
        return stageMessage;
    }

    public void setStageMessage(String stageMessage) {
        this.stageMessage = stageMessage;
    }

    public String getError() {
        return error;
    }

    public void setError(String error) {
        this.error = error;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public void setUpdatedAt(Instant updatedAt) {
        this.updatedAt = updatedAt;
    }

    public SourceMediaInfo getSourceMedia() {
        return sourceMedia;
    }

    public void setSourceMedia(SourceMediaInfo sourceMedia) {
        this.sourceMedia = sourceMedia;
    }

    public List<SplitClipInfo> getClips() {
        return clips;
    }

    public void setClips(List<SplitClipInfo> clips) {
        this.clips = clips;
    }

    public String getZipUrl() {
        return zipUrl;
    }

    public void setZipUrl(String zipUrl) {
        this.zipUrl = zipUrl;
    }
}

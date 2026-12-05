package com.blackhole.splitter.service;

import com.blackhole.splitter.config.AppProperties;
import com.blackhole.splitter.model.*;
import jakarta.annotation.PreDestroy;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@Service
public class JobOrchestratorService {

    private final YtDlpService ytDlpService;
    private final VideoSplitService videoSplitService;
    private final JobStorageService jobStorageService;
    private final ExecutorService executor;

    public JobOrchestratorService(
            AppProperties properties,
            YtDlpService ytDlpService,
            VideoSplitService videoSplitService,
            JobStorageService jobStorageService
    ) {
        this.ytDlpService = ytDlpService;
        this.videoSplitService = videoSplitService;
        this.jobStorageService = jobStorageService;
        this.executor = Executors.newFixedThreadPool(Math.max(1, properties.getMaxConcurrentJobs()));
    }

    @PreDestroy
    public void shutdown() {
        executor.shutdownNow();
    }

    public MediaJob submitUrlJob(CreateJobRequest request) {
        if (jobStorageService.countActiveJobs() > 0) {
            throw new IllegalStateException("Only one video can download at a time. Please wait for the current download to finish.");
        }
        ytDlpService.validateHttpUrl(request.url());

        SplitPreset preset = request.preset() != null ? request.preset() : SplitPreset.WHATSAPP_30S;
        int splitSeconds = preset.resolveSegmentSeconds(request.customSplitSeconds());

        MediaJob job = new MediaJob();
        job.setJobId(generateJobId());
        job.setSourceType("URL");
        job.setOriginalUrl(request.url().trim());
        job.setTitle("Pulling from Blackhole...");
        job.setQuality(request.quality() != null && !request.quality().isBlank() ? request.quality().toUpperCase() : "BEST");
        job.setPreset(preset);
        job.setSplitSeconds(splitSeconds);
        job.setTrimStartSeconds(request.trimStartSeconds());
        job.setTrimEndSeconds(request.trimEndSeconds());
        job.setFastCopy(Boolean.TRUE.equals(request.fastCopy()));
        job.setMuteAudio(Boolean.TRUE.equals(request.muteAudio()));
        job.setStatus(JobStatus.QUEUED);
        job.setProgressPercent(0);
        job.setStageMessage("Queued in Blackhole engine");
        job.setCreatedAt(Instant.now());
        job.setUpdatedAt(Instant.now());

        jobStorageService.save(job);
        executor.submit(() -> runUrlPipeline(job));
        return job;
    }

    public MediaJob submitUploadJob(
            MultipartFile file,
            SplitPreset preset,
            Integer customSplitSeconds,
            Double trimStartSeconds,
            Double trimEndSeconds,
            boolean fastCopy,
            boolean muteAudio
    ) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Video file is required.");
        }

        SplitPreset effectivePreset = preset != null ? preset : SplitPreset.WHATSAPP_30S;
        int splitSeconds = effectivePreset.resolveSegmentSeconds(customSplitSeconds);
        String jobId = generateJobId();

        Path sourceDir = jobStorageService.getSourceDir(jobId);
        Files.createDirectories(sourceDir);

        String originalName = file.getOriginalFilename() != null ? file.getOriginalFilename() : "upload.mp4";
        String ext = extractExtension(originalName, "mp4");
        String safeFileName = "source." + ext;
        Path sourcePath = sourceDir.resolve(safeFileName);
        Files.copy(file.getInputStream(), sourcePath, StandardCopyOption.REPLACE_EXISTING);

        MediaJob job = new MediaJob();
        job.setJobId(jobId);
        job.setSourceType("LOCAL_UPLOAD");
        job.setOriginalUrl(null);
        job.setTitle(stripExtension(originalName));
        job.setUploader("Local Device");
        job.setExtractor("Device Upload");
        job.setQuality("ORIGINAL");
        job.setPreset(effectivePreset);
        job.setSplitSeconds(splitSeconds);
        job.setTrimStartSeconds(trimStartSeconds);
        job.setTrimEndSeconds(trimEndSeconds);
        job.setFastCopy(fastCopy);
        job.setMuteAudio(muteAudio);
        job.setStatus(JobStatus.QUEUED);
        job.setProgressPercent(10);
        job.setStageMessage("Uploaded local video, preparing splitter...");
        job.setCreatedAt(Instant.now());
        job.setUpdatedAt(Instant.now());

        jobStorageService.save(job);
        executor.submit(() -> runSplitPipeline(job, sourcePath));
        return job;
    }

    public MediaJob resplitJob(String jobId, ResplitRequest request) {
        MediaJob job = jobStorageService.findById(jobId)
                .orElseThrow(() -> new IllegalArgumentException("Job not found: " + jobId));
        Path sourceFile = jobStorageService.resolveSourceFile(jobId);
        if (sourceFile == null) {
            throw new IllegalStateException("Source media file is no longer available for re-splitting.");
        }

        SplitPreset preset = request.preset() != null ? request.preset() : SplitPreset.WHATSAPP_30S;
        job.setPreset(preset);
        job.setSplitSeconds(preset.resolveSegmentSeconds(request.customSplitSeconds()));
        job.setTrimStartSeconds(request.trimStartSeconds());
        job.setTrimEndSeconds(request.trimEndSeconds());
        job.setFastCopy(Boolean.TRUE.equals(request.fastCopy()));
        job.setMuteAudio(Boolean.TRUE.equals(request.muteAudio()));
        job.setStatus(JobStatus.SPLITTING);
        job.setProgressPercent(5);
        job.setError(null);
        job.setStageMessage("Re-splitting media with updated settings...");
        job.setUpdatedAt(Instant.now());
        jobStorageService.save(job);

        executor.submit(() -> runSplitPipeline(job, sourceFile));
        return job;
    }

    public MediaJob renameJob(String jobId, String newTitle) {
        MediaJob job = jobStorageService.findById(jobId)
                .orElseThrow(() -> new IllegalArgumentException("Job not found: " + jobId));
        job.setTitle(newTitle.trim());
        job.setUpdatedAt(Instant.now());
        jobStorageService.save(job);
        return job;
    }

    private void runUrlPipeline(MediaJob job) {
        try {
            updateJob(job, JobStatus.FETCHING_INFO, 5, "Inspecting video metadata with yt-dlp...");
            try {
                VideoInspectResponse info = ytDlpService.inspect(job.getOriginalUrl());
                job.setTitle(info.title());
                job.setUploader(info.uploader());
                job.setExtractor(info.extractor());
                jobStorageService.save(job);
            } catch (Exception inspectEx) {
                // Continue directly to download if quick metadata inspection fails on some extractors
                job.setTitle("Downloaded Video");
            }

            updateJob(job, JobStatus.DOWNLOADING, 10, "Downloading video via yt-dlp...");
            boolean willSplit = job.getSplitSeconds() > 0 || job.getTrimStartSeconds() != null
                    || job.getTrimEndSeconds() != null || job.isMuteAudio();

            Path sourceDir = jobStorageService.getSourceDir(job.getJobId());
            YtDlpService.DownloadOutcome outcome = ytDlpService.download(
                    job.getOriginalUrl(),
                    job.getQuality(),
                    sourceDir,
                    prog -> {
                        int mapped = willSplit ? 10 + (int) Math.round(prog.percent() * 0.55) : prog.percent();
                        job.setDownloadedBytes(prog.downloadedBytes());
                        if (prog.totalBytes() > 0) {
                            job.setTotalBytes(prog.totalBytes());
                        }
                        updateJob(job, JobStatus.DOWNLOADING, mapped, "Downloading media (" + prog.percent() + "%)...");
                    },
                    msg -> updateJob(job, JobStatus.DOWNLOADING, job.getProgressPercent(), msg)
            );

            Path thumbTarget = jobStorageService.getThumbnailPath(job.getJobId());
            if (outcome.thumbnailFile() != null && Files.isRegularFile(outcome.thumbnailFile())) {
                Files.copy(outcome.thumbnailFile(), thumbTarget, StandardCopyOption.REPLACE_EXISTING);
            }

            runSplitPipelineAfterDownload(job, outcome.mediaFile(), willSplit ? 65 : 95);
        } catch (Exception ex) {
            failJob(job, ex.getMessage());
        }
    }

    private void runSplitPipeline(MediaJob job, Path sourceFile) {
        try {
            runSplitPipelineAfterDownload(job, sourceFile, 15);
        } catch (Exception ex) {
            failJob(job, ex.getMessage());
        }
    }

    private void runSplitPipelineAfterDownload(MediaJob job, Path sourceFile, int baseProgress) throws IOException {
        VideoSplitService.MediaProbe probe = videoSplitService.probe(sourceFile);
        Path compatibleFile = videoSplitService.ensureIosCompatibleMp4(sourceFile, probe);
        if (!compatibleFile.equals(sourceFile)) {
            sourceFile = compatibleFile;
            probe = videoSplitService.probe(sourceFile);
        }
        Path thumbPath = jobStorageService.getThumbnailPath(job.getJobId());
        if (!Files.isRegularFile(thumbPath) && probe.hasVideo()) {
            videoSplitService.generateThumbnail(sourceFile, thumbPath, probe.durationSeconds());
        }

        String sourceFilename = sourceFile.getFileName().toString();
        String sourceStreamUrl = "/api/jobs/" + job.getJobId() + "/source/" + sourceFilename;
        String thumbUrl = Files.isRegularFile(thumbPath) ? "/api/jobs/" + job.getJobId() + "/thumbnail" : null;
        job.setSourceMedia(new SourceMediaInfo(
                sourceFilename,
                probe.durationSeconds(),
                Files.size(sourceFile),
                probe.width(),
                probe.height(),
                !probe.hasVideo(),
                sourceStreamUrl,
                sourceStreamUrl + "?download=true",
                thumbUrl
        ));

        jobStorageService.clearClips(job.getJobId());
        updateJob(job, JobStatus.SPLITTING, baseProgress, "Splitting video into clips...");

        VideoSplitService.SplitOptions options = new VideoSplitService.SplitOptions(
                job.getPreset(),
                job.getSplitSeconds(),
                job.getTrimStartSeconds(),
                job.getTrimEndSeconds(),
                job.isFastCopy(),
                job.isMuteAudio()
        );

        List<SplitClipInfo> clips = videoSplitService.split(
                job.getJobId(),
                sourceFile,
                jobStorageService.getClipsDir(job.getJobId()),
                probe,
                options,
                pct -> {
                    int mapped = baseProgress + (int) Math.round((100 - baseProgress) * (pct / 100.0));
                    updateJob(job, JobStatus.SPLITTING, Math.min(99, mapped), "Splitting clips (" + pct + "%)...");
                }
        );

        job.setClips(clips);
        job.setZipUrl(clips.isEmpty() ? null : "/api/jobs/" + job.getJobId() + "/zip");
        updateJob(job, JobStatus.COMPLETED, 100,
                clips.isEmpty() ? "Download complete!" : "Ready! Created " + clips.size() + " split clip(s).");
    }

    private void updateJob(MediaJob job, JobStatus status, int progress, String message) {
        job.setStatus(status);
        job.setProgressPercent(Math.max(0, Math.min(100, progress)));
        job.setStageMessage(message);
        job.setUpdatedAt(Instant.now());
        jobStorageService.save(job);
    }

    private void failJob(MediaJob job, String error) {
        job.setStatus(JobStatus.FAILED);
        job.setError(error != null && !error.isBlank() ? error : "Processing failed");
        job.setStageMessage("Failed");
        job.setUpdatedAt(Instant.now());
        jobStorageService.save(job);
    }

    private String generateJobId() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }

    private String extractExtension(String filename, String fallback) {
        int idx = filename.lastIndexOf('.');
        if (idx > 0 && idx < filename.length() - 1) {
            String ext = filename.substring(idx + 1).replaceAll("[^a-zA-Z0-9]", "").toLowerCase();
            if (!ext.isBlank()) return ext;
        }
        return fallback;
    }

    private String stripExtension(String filename) {
        int idx = filename.lastIndexOf('.');
        return idx > 0 ? filename.substring(0, idx) : filename;
    }
}

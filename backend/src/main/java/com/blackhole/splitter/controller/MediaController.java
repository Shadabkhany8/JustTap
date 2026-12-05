package com.blackhole.splitter.controller;

import com.blackhole.splitter.config.AppProperties;
import com.blackhole.splitter.model.*;
import com.blackhole.splitter.service.JobOrchestratorService;
import com.blackhole.splitter.service.JobStorageService;
import com.blackhole.splitter.service.RuntimeSettingsService;
import com.blackhole.splitter.service.ToolLocatorService;
import com.blackhole.splitter.service.YtDlpService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.channels.SeekableByteChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.util.List;
import java.util.Locale;

@RestController
@RequestMapping("/api")
public class MediaController {

    private static final long CHUNK_SIZE = 4L * 1024L * 1024L;

    private final AppProperties properties;
    private final ToolLocatorService toolLocator;
    private final RuntimeSettingsService runtimeSettings;
    private final YtDlpService ytDlpService;
    private final JobStorageService jobStorageService;
    private final JobOrchestratorService orchestratorService;

    public MediaController(
            AppProperties properties,
            ToolLocatorService toolLocator,
            RuntimeSettingsService runtimeSettings,
            YtDlpService ytDlpService,
            JobStorageService jobStorageService,
            JobOrchestratorService orchestratorService
    ) {
        this.properties = properties;
        this.toolLocator = toolLocator;
        this.runtimeSettings = runtimeSettings;
        this.ytDlpService = ytDlpService;
        this.jobStorageService = jobStorageService;
        this.orchestratorService = orchestratorService;
    }

    @GetMapping("/health")
    public HealthStatusResponse health() {
        ToolLocatorService.ToolResolution ytdlp = toolLocator.resolveYtDlp();
        ToolLocatorService.ToolResolution ffmpeg = toolLocator.resolveFfmpeg();
        ToolLocatorService.ToolResolution ffprobe = toolLocator.resolveFfprobe();
        boolean ok = ytdlp.available() && ffmpeg.available() && ffprobe.available();

        return new HealthStatusResponse(
                ok ? "READY" : "DEGRADED",
                ytdlp.available(),
                ytdlp.command(),
                ytdlp.version(),
                "https://github.com/yt-dlp/yt-dlp",
                ffmpeg.available(),
                ffmpeg.command(),
                ffmpeg.version(),
                ffprobe.available(),
                Paths.get(properties.getStorageDir()).toAbsolutePath().normalize().toString(),
                jobStorageService.countActiveJobs(),
                jobStorageService.countTotalJobs(),
                runtimeSettings.getCookiesFromBrowser(),
                runtimeSettings.isCookiesFileConfigured()
        );
    }

    @PostMapping("/settings/cookies")
    public HealthStatusResponse updateCookieSettings(@RequestBody CookieSettingsRequest request) throws IOException {
        runtimeSettings.updateSettings(request.cookiesFromBrowser(), request.cookiesTxt());
        return health();
    }

    @DeleteMapping("/settings/cookies")
    public HealthStatusResponse clearCookieSettings() throws IOException {
        runtimeSettings.clearAllCookies();
        return health();
    }

    @PostMapping("/media/inspect")
    public VideoInspectResponse inspect(@Valid @RequestBody VideoInspectRequest request) {
        return ytDlpService.inspect(request.url());
    }

    @PostMapping("/jobs")
    public ResponseEntity<MediaJob> createJob(@Valid @RequestBody CreateJobRequest request) {
        MediaJob job = orchestratorService.submitUrlJob(request);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(job);
    }

    @PostMapping(value = "/jobs/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<MediaJob> uploadAndSplit(
            @RequestPart("file") MultipartFile file,
            @RequestParam(value = "preset", required = false, defaultValue = "WHATSAPP_30S") SplitPreset preset,
            @RequestParam(value = "customSplitSeconds", required = false) Integer customSplitSeconds,
            @RequestParam(value = "trimStartSeconds", required = false) Double trimStartSeconds,
            @RequestParam(value = "trimEndSeconds", required = false) Double trimEndSeconds,
            @RequestParam(value = "fastCopy", required = false, defaultValue = "false") boolean fastCopy,
            @RequestParam(value = "muteAudio", required = false, defaultValue = "false") boolean muteAudio
    ) throws IOException {
        MediaJob job = orchestratorService.submitUploadJob(
                file, preset, customSplitSeconds, trimStartSeconds, trimEndSeconds, fastCopy, muteAudio
        );
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(job);
    }

    @GetMapping("/jobs")
    public List<MediaJob> listJobs() {
        return jobStorageService.findAllSorted();
    }

    @GetMapping("/jobs/{jobId}")
    public ResponseEntity<MediaJob> getJob(@PathVariable String jobId) {
        return jobStorageService.findById(jobId)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @PostMapping("/jobs/{jobId}/resplit")
    public ResponseEntity<MediaJob> resplitJob(
            @PathVariable String jobId,
            @RequestBody ResplitRequest request
    ) {
        MediaJob job = orchestratorService.resplitJob(jobId, request);
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(job);
    }

    @PatchMapping("/jobs/{jobId}")
    public MediaJob renameJob(
            @PathVariable String jobId,
            @Valid @RequestBody RenameJobRequest request
    ) {
        return orchestratorService.renameJob(jobId, request.title());
    }

    @DeleteMapping("/jobs/{jobId}")
    public ResponseEntity<Void> deleteJob(@PathVariable String jobId) throws IOException {
        boolean deleted = jobStorageService.deleteJob(jobId);
        return deleted ? ResponseEntity.noContent().build() : ResponseEntity.notFound().build();
    }

    @GetMapping({"/jobs/{jobId}/source", "/jobs/{jobId}/source/{filename}"})
    public void streamSource(
            @PathVariable String jobId,
            @PathVariable(required = false) String filename,
            @RequestParam(value = "download", defaultValue = "false") boolean download,
            @RequestHeader HttpHeaders headers,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        Path file = jobStorageService.resolveSourceFile(jobId);
        if (file == null) {
            response.setStatus(HttpStatus.NOT_FOUND.value());
            return;
        }
        serveMediaFile(file, download, headers, request, response);
    }

    @GetMapping("/jobs/{jobId}/clips/{filename}")
    public void streamClip(
            @PathVariable String jobId,
            @PathVariable String filename,
            @RequestParam(value = "download", defaultValue = "false") boolean download,
            @RequestHeader HttpHeaders headers,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        Path file = jobStorageService.resolveClipFile(jobId, filename);
        if (file == null) {
            response.setStatus(HttpStatus.NOT_FOUND.value());
            return;
        }
        serveMediaFile(file, download, headers, request, response);
    }

    @GetMapping("/jobs/{jobId}/thumbnail")
    public ResponseEntity<Resource> getThumbnail(@PathVariable String jobId) {
        Path thumb = jobStorageService.getThumbnailPath(jobId);
        if (!Files.isRegularFile(thumb)) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_JPEG)
                .cacheControl(CacheControl.noCache())
                .body(new FileSystemResource(thumb));
    }

    @GetMapping("/jobs/{jobId}/zip")
    public void downloadClipsZip(@PathVariable String jobId, HttpServletResponse response) throws IOException {
        MediaJob job = jobStorageService.findById(jobId)
                .orElseThrow(() -> new IllegalArgumentException("Job not found: " + jobId));
        String safeTitle = (job.getTitle() != null ? job.getTitle() : "blackhole-clips")
                .replaceAll("[^a-zA-Z0-9._-]+", "_")
                .replaceAll("^_+|_+$", "");
        if (safeTitle.isBlank()) safeTitle = "blackhole-clips";

        response.setContentType("application/zip");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + safeTitle + "_clips.zip\"");
        jobStorageService.writeClipsZip(jobId, response.getOutputStream());
    }

    private void serveMediaFile(
            Path file,
            boolean download,
            HttpHeaders headers,
            HttpServletRequest request,
            HttpServletResponse response
    ) throws IOException {
        long contentLength = Files.size(file);
        MediaType mediaType = resolveMediaType(file.getFileName().toString());
        String disposition = (download ? "attachment" : "inline") + "; filename=\"" + file.getFileName() + "\"";
        boolean isHead = "HEAD".equalsIgnoreCase(request.getMethod());

        response.setContentType(mediaType.toString());
        response.setHeader(HttpHeaders.ACCEPT_RANGES, "bytes");
        response.setHeader(HttpHeaders.CONTENT_DISPOSITION, disposition);

        List<HttpRange> ranges = headers.getRange();
        if (!download && !ranges.isEmpty()) {
            HttpRange range = ranges.get(0);
            long start = range.getRangeStart(contentLength);
            long end = Math.min(range.getRangeEnd(contentLength), start + CHUNK_SIZE - 1);
            long rangeLength = end - start + 1;
            response.setStatus(HttpStatus.PARTIAL_CONTENT.value());
            response.setContentLengthLong(rangeLength);
            response.setHeader(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + contentLength);
            if (!isHead) {
                copyFileRange(file, start, rangeLength, response.getOutputStream());
            }
            return;
        }

        response.setStatus(HttpStatus.OK.value());
        response.setContentLengthLong(contentLength);
        if (!isHead) {
            Files.copy(file, response.getOutputStream());
        }
    }

    private void copyFileRange(Path file, long start, long length, OutputStream outputStream) throws IOException {
        byte[] buffer = new byte[16384];
        ByteBuffer bb = ByteBuffer.wrap(buffer);
        try (SeekableByteChannel channel = Files.newByteChannel(file, StandardOpenOption.READ)) {
            channel.position(start);
            long remaining = length;
            while (remaining > 0) {
                bb.clear();
                if (remaining < buffer.length) {
                    bb.limit((int) remaining);
                }
                int read = channel.read(bb);
                if (read == -1) break;
                outputStream.write(buffer, 0, read);
                remaining -= read;
            }
        }
    }

    private MediaType resolveMediaType(String filename) {
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".mp3")) return MediaType.parseMediaType("audio/mpeg");
        if (lower.endsWith(".m4a")) return MediaType.parseMediaType("audio/mp4");
        if (lower.endsWith(".webm")) return MediaType.parseMediaType("video/webm");
        if (lower.endsWith(".mov")) return MediaType.parseMediaType("video/quicktime");
        return MediaType.parseMediaType("video/mp4");
    }
}

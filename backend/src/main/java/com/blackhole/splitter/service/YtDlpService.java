package com.blackhole.splitter.service;

import com.blackhole.splitter.model.VideoFormatOption;
import com.blackhole.splitter.model.VideoInspectResponse;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class YtDlpService {

    private static final Pattern PROGRESS_PATTERN = Pattern.compile("\\[download\\]\\s+(\\d+(?:\\.\\d+)?)%");

    private final ToolLocatorService toolLocator;
    private final RuntimeSettingsService runtimeSettings;
    private final ObjectMapper objectMapper;

    public YtDlpService(
            ToolLocatorService toolLocator,
            RuntimeSettingsService runtimeSettings,
            ObjectMapper objectMapper
    ) {
        this.toolLocator = toolLocator;
        this.runtimeSettings = runtimeSettings;
        this.objectMapper = objectMapper;
    }

    public record DownloadOutcome(Path mediaFile, Path thumbnailFile) {
    }

    public record DownloadProgress(int percent, long downloadedBytes, long totalBytes) {
    }

    public void validateHttpUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new IllegalArgumentException("Video URL cannot be empty.");
        }
        String trimmed = rawUrl.trim();
        try {
            URI uri = URI.create(trimmed);
            String scheme = uri.getScheme();
            if (scheme == null || (!scheme.equalsIgnoreCase("http") && !scheme.equalsIgnoreCase("https"))) {
                throw new IllegalArgumentException("Only http:// and https:// URLs are supported.");
            }
            if (uri.getHost() == null || uri.getHost().isBlank()) {
                throw new IllegalArgumentException("Invalid video URL host.");
            }
        } catch (IllegalArgumentException ex) {
            throw new IllegalArgumentException("Invalid video URL: " + ex.getMessage());
        }
    }

    public VideoInspectResponse inspect(String rawUrl) {
        validateHttpUrl(rawUrl);
        String url = rawUrl.trim();
        ToolLocatorService.ToolResolution ytdlp = requireYtDlp();

        List<String> cmd = new ArrayList<>();
        cmd.add(ytdlp.command());
        cmd.addAll(runtimeSettings.getYtDlpAuthArgs());
        cmd.add("--dump-single-json");
        cmd.add("--no-playlist");
        cmd.add("--no-warnings");
        cmd.add("--skip-download");
        cmd.add(url);

        ProcessResult result = runAndCapture(cmd, 60);
        if (result.exitCode() != 0) {
            throw new IllegalStateException("yt-dlp failed to inspect URL: " + summarizeError(result.output()));
        }

        String jsonPayload = extractJsonLine(result.output());
        if (jsonPayload == null) {
            throw new IllegalStateException("yt-dlp did not return video metadata.");
        }
        return parseInspectJson(url, jsonPayload);
    }

    public VideoInspectResponse parseInspectJson(String url, String jsonPayload) {
        JsonNode root = objectMapper.readTree(jsonPayload);
        String title = nonBlank(root.path("title").asString(""), "Untitled Video");
        String uploader = nonBlank(
                root.path("uploader").asString(root.path("channel").asString("")),
                "Unknown Creator"
        );
        String extractor = nonBlank(root.path("extractor_key").asString(root.path("extractor").asString("")), "Web");
        double duration = root.path("duration").asDouble(0.0);
        String thumbnail = root.path("thumbnail").asString("");
        Long viewCount = root.hasNonNull("view_count") ? root.path("view_count").asLong() : null;

        List<VideoFormatOption> formats = buildQualityOptions(root.path("formats"));
        return new VideoInspectResponse(url, title, uploader, extractor, duration, thumbnail, viewCount, formats);
    }

    public DownloadOutcome download(
            String rawUrl,
            String quality,
            Path outputDir,
            Consumer<DownloadProgress> progressCallback,
            Consumer<String> stageCallback
    ) throws IOException {
        validateHttpUrl(rawUrl);
        String url = rawUrl.trim();
        ToolLocatorService.ToolResolution ytdlp = requireYtDlp();
        Files.createDirectories(outputDir);

        String normalizedQuality = quality == null ? "BEST" : quality.trim().toUpperCase(Locale.ROOT);
        boolean audioOnly = "AUDIO_MP3".equals(normalizedQuality);

        List<String> cmd = new ArrayList<>();
        cmd.add(ytdlp.command());
        cmd.addAll(runtimeSettings.getYtDlpAuthArgs());
        cmd.add("--newline");
        cmd.add("--progress");
        cmd.add("--progress-template");
        cmd.add("download:BH_PROG:%(progress.downloaded_bytes)s:%(progress.total_bytes)s:%(progress.total_bytes_estimate)s:%(progress._percent_str)s");
        cmd.add("--no-playlist");
        cmd.add("--no-warnings");
        cmd.add("--write-thumbnail");
        cmd.add("--convert-thumbnails");
        cmd.add("jpg");

        Path ffmpegDir = toolLocator.getFfmpegParentDirIfLocal();
        if (ffmpegDir != null) {
            cmd.add("--ffmpeg-location");
            cmd.add(ffmpegDir.toString());
        }

        if (audioOnly) {
            cmd.add("-x");
            cmd.add("--audio-format");
            cmd.add("mp3");
            cmd.add("--audio-quality");
            cmd.add("0");
        } else {
            cmd.add("-S");
            cmd.add(resolveFormatSort(normalizedQuality));
            cmd.add("-f");
            cmd.add("bv*+ba/b");
            cmd.add("--merge-output-format");
            cmd.add("mp4");
        }

        cmd.add("-o");
        cmd.add(outputDir.resolve("source.%(ext)s").toString());
        cmd.add(url);

        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.environment().put("PYTHONIOENCODING", "utf-8");
        pb.redirectErrorStream(true);
        Process process = pb.start();

        StringBuilder tailLogs = new StringBuilder();
        int lastPct = -1;
        long lastEmitMs = 0L;
        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                appendTail(tailLogs, line);
                if (line.startsWith("BH_PROG:")) {
                    DownloadProgress prog = parseProgressTemplateLine(line);
                    long now = System.currentTimeMillis();
                    if (prog != null && (prog.percent() > lastPct || now - lastEmitMs >= 450)) {
                        lastPct = Math.max(lastPct, prog.percent());
                        lastEmitMs = now;
                        progressCallback.accept(prog);
                    }
                    continue;
                }
                Matcher matcher = PROGRESS_PATTERN.matcher(line);
                if (matcher.find()) {
                    double pct = Double.parseDouble(matcher.group(1));
                    int rounded = Math.max(0, Math.min(100, (int) Math.round(pct)));
                    if (rounded > lastPct) {
                        lastPct = rounded;
                        progressCallback.accept(new DownloadProgress(rounded, 0L, 0L));
                    }
                } else if (line.contains("[Merger]") || line.contains("[ExtractAudio]")) {
                    stageCallback.accept("Finalizing downloaded media...");
                }
            }
        }

        try {
            boolean finished = process.waitFor(20, TimeUnit.MINUTES);
            if (!finished) {
                process.destroyForcibly();
                throw new IllegalStateException("yt-dlp download timed out.");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            process.destroyForcibly();
            throw new IllegalStateException("Download interrupted.");
        }

        if (process.exitValue() != 0) {
            throw new IllegalStateException("yt-dlp download failed: " + summarizeError(tailLogs.toString()));
        }

        Path mediaFile = findDownloadedMedia(outputDir, audioOnly);
        if (mediaFile == null) {
            throw new IllegalStateException("Downloaded file not found after yt-dlp completed.");
        }
        Path thumbFile = findDownloadedThumbnail(outputDir);
        return new DownloadOutcome(mediaFile, thumbFile);
    }

    public String resolveFormatSort(String quality) {
        return switch (quality) {
            case "1080P" -> "res:1080,vcodec:h264,acodec:aac,ext:mp4:m4a";
            case "720P" -> "res:720,vcodec:h264,acodec:aac,ext:mp4:m4a";
            case "480P" -> "res:480,vcodec:h264,acodec:aac,ext:mp4:m4a";
            case "360P" -> "res:360,vcodec:h264,acodec:aac,ext:mp4:m4a";
            default -> "vcodec:h264,acodec:aac,ext:mp4:m4a";
        };
    }

    public String resolveFormatSelector(String quality) {
        return switch (quality) {
            case "1080P" -> "bv*[height<=1080]+ba/b[height<=1080]/bv*+ba/b";
            case "720P" -> "bv*[height<=720]+ba/b[height<=720]/bv*+ba/b";
            case "480P" -> "bv*[height<=480]+ba/b[height<=480]/bv*+ba/b";
            case "360P" -> "bv*[height<=360]+ba/b[height<=360]/bv*+ba/b";
            default -> "bv*+ba/b";
        };
    }

    private List<VideoFormatOption> buildQualityOptions(JsonNode formatsNode) {
        long maxHeight = 0;
        Long bestSize = null;
        Long size1080 = null;
        Long size720 = null;
        Long size480 = null;
        Long size360 = null;
        Long audioSize = null;

        if (formatsNode != null && formatsNode.isArray()) {
            for (JsonNode f : formatsNode) {
                int rawW = f.path("width").asInt(0);
                int rawH = f.path("height").asInt(0);
                int h = (rawW > 0 && rawH > 0) ? Math.min(rawW, rawH) : Math.max(rawW, rawH);
                String vcodec = f.path("vcodec").asString("none");
                String acodec = f.path("acodec").asString("none");
                long size = f.path("filesize").asLong(f.path("filesize_approx").asLong(0L));

                if (!"none".equals(vcodec) && h > 0) {
                    if (h > maxHeight) {
                        maxHeight = h;
                        bestSize = size > 0 ? Long.valueOf(size) : null;
                    } else if (h == maxHeight && size > 0 && (bestSize == null || size > bestSize)) {
                        bestSize = size;
                    }
                    if (size > 0) {
                        if (h <= 1080 && (size1080 == null || h == 1080)) size1080 = size;
                        if (h <= 720 && (size720 == null || h == 720)) size720 = size;
                        if (h <= 480 && (size480 == null || h == 480)) size480 = size;
                        if (h <= 360 && (size360 == null || h == 360)) size360 = size;
                    }
                } else if ("none".equals(vcodec) && !"none".equals(acodec) && size > 0) {
                    if (audioSize == null || size > audioSize) {
                        audioSize = size;
                    }
                }
            }
        }

        List<VideoFormatOption> options = new ArrayList<>();
        String bestLabel = maxHeight > 0 ? "Best (" + maxHeight + "p)" : "Best Available";
        options.add(new VideoFormatOption("BEST", bestLabel, maxHeight > 0 ? maxHeight + "p" : "Auto", "mp4", bestSize, false));
        if (maxHeight == 0 || maxHeight >= 1080) {
            options.add(new VideoFormatOption("1080P", "Full HD 1080p", "1080p", "mp4", size1080, false));
        }
        if (maxHeight == 0 || maxHeight >= 720) {
            options.add(new VideoFormatOption("720P", "HD 720p", "720p", "mp4", size720, false));
        }
        if (maxHeight == 0 || maxHeight >= 480) {
            options.add(new VideoFormatOption("480P", "SD 480p", "480p", "mp4", size480, false));
        }
        options.add(new VideoFormatOption("360P", "Compact 360p", "360p", "mp4", size360, false));
        options.add(new VideoFormatOption("AUDIO_MP3", "Audio Only (MP3)", "Audio", "mp3", audioSize, true));
        return options;
    }

    private Path findDownloadedMedia(Path outputDir, boolean audioOnly) throws IOException {
        try (var stream = Files.list(outputDir)) {
            return stream
                    .filter(Files::isRegularFile)
                    .filter(p -> {
                        String name = p.getFileName().toString().toLowerCase(Locale.ROOT);
                        if (name.endsWith(".jpg") || name.endsWith(".jpeg") || name.endsWith(".png")
                                || name.endsWith(".webp") || name.endsWith(".part") || name.endsWith(".ytdl")) {
                            return false;
                        }
                        if (audioOnly) {
                            return name.endsWith(".mp3") || name.endsWith(".m4a") || name.endsWith(".opus");
                        }
                        return name.startsWith("source.");
                    })
                    .max(Comparator.comparingLong(p -> p.toFile().length()))
                    .orElse(null);
        }
    }

    private Path findDownloadedThumbnail(Path outputDir) throws IOException {
        try (var stream = Files.list(outputDir)) {
            return stream
                    .filter(Files::isRegularFile)
                    .filter(p -> {
                        String name = p.getFileName().toString().toLowerCase(Locale.ROOT);
                        return name.endsWith(".jpg") || name.endsWith(".jpeg") || name.endsWith(".png") || name.endsWith(".webp");
                    })
                    .findFirst()
                    .orElse(null);
        }
    }

    private ToolLocatorService.ToolResolution requireYtDlp() {
        ToolLocatorService.ToolResolution ytdlp = toolLocator.resolveYtDlp();
        if (!ytdlp.available()) {
            throw new IllegalStateException("yt-dlp is not available. Run tools/setup-tools.ps1 or install yt-dlp on PATH.");
        }
        return ytdlp;
    }

    private record ProcessResult(int exitCode, String output) {
    }

    private ProcessResult runAndCapture(List<String> cmd, int timeoutSeconds) {
        try {
            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.environment().put("PYTHONIOENCODING", "utf-8");
            pb.redirectErrorStream(true);
            Process process = pb.start();
            StringBuilder out = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    out.append(line).append('\n');
                }
            }
            boolean finished = process.waitFor(timeoutSeconds, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                return new ProcessResult(-1, "Command timed out after " + timeoutSeconds + "s");
            }
            return new ProcessResult(process.exitValue(), out.toString());
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            return new ProcessResult(-1, e.getMessage());
        }
    }

    private String extractJsonLine(String output) {
        if (output == null) return null;
        for (String line : output.split("\\R")) {
            String trimmed = line.trim();
            if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
                return trimmed;
            }
        }
        return null;
    }

    private String summarizeError(String output) {
        if (output == null || output.isBlank()) {
            return "Unknown error";
        }
        if (output.contains("Sign in to confirm") || output.contains("--cookies-from-browser")) {
            return "YouTube requires sign-in authentication from this IP. Open Settings (gear icon) and select a browser or paste YouTube cookies.txt.";
        }
        String[] lines = output.trim().split("\\R");
        for (int i = lines.length - 1; i >= 0; i--) {
            String l = lines[i].trim();
            if (l.startsWith("ERROR:")) {
                return l;
            }
        }
        return lines[lines.length - 1].trim();
    }

    private void appendTail(StringBuilder sb, String line) {
        sb.append(line).append('\n');
        if (sb.length() > 4000) {
            sb.delete(0, sb.length() - 4000);
        }
    }

    private DownloadProgress parseProgressTemplateLine(String line) {
        try {
            // BH_PROG:<downloaded_bytes>:<total_bytes>:<total_bytes_estimate>:<percent_str>
            String[] parts = line.split(":", 5);
            if (parts.length < 5) return null;
            long downloaded = parseLongSafe(parts[1]);
            long total = parseLongSafe(parts[2]);
            if (total <= 0) {
                total = parseLongSafe(parts[3]);
            }
            String pctRaw = parts[4].replace("%", "").trim();
            int pct = 0;
            if (!pctRaw.isEmpty() && !"NA".equalsIgnoreCase(pctRaw)) {
                pct = Math.max(0, Math.min(100, (int) Math.round(Double.parseDouble(pctRaw))));
            } else if (total > 0 && downloaded > 0) {
                pct = Math.max(0, Math.min(100, (int) Math.round((downloaded * 100.0) / total)));
            }
            return new DownloadProgress(pct, downloaded, total);
        } catch (Exception ignored) {
            return null;
        }
    }

    private long parseLongSafe(String raw) {
        if (raw == null || raw.isBlank() || "NA".equalsIgnoreCase(raw.trim()) || "None".equalsIgnoreCase(raw.trim())) {
            return 0L;
        }
        return (long) Double.parseDouble(raw.trim());
    }

    private String nonBlank(String value, String fallback) {
        return (value == null || value.isBlank()) ? fallback : value.trim();
    }
}

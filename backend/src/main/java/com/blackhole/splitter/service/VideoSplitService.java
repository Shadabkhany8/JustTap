package com.blackhole.splitter.service;

import com.blackhole.splitter.model.SplitClipInfo;
import com.blackhole.splitter.model.SplitPreset;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

@Service
public class VideoSplitService {

    private final ToolLocatorService toolLocator;
    private final ObjectMapper objectMapper;

    public VideoSplitService(ToolLocatorService toolLocator, ObjectMapper objectMapper) {
        this.toolLocator = toolLocator;
        this.objectMapper = objectMapper;
    }

    public record MediaProbe(
            double durationSeconds,
            int width,
            int height,
            boolean hasVideo,
            boolean hasAudio,
            String videoCodec,
            String audioCodec
    ) {
    }

    public record SegmentSpec(int index, double startSeconds, double endSeconds, double durationSeconds) {
    }

    public record SplitOptions(
            SplitPreset preset,
            Integer customSplitSeconds,
            Double trimStartSeconds,
            Double trimEndSeconds,
            boolean fastCopy,
            boolean muteAudio
    ) {
    }

    public MediaProbe probe(Path mediaFile) {
        ToolLocatorService.ToolResolution ffprobe = toolLocator.resolveFfprobe();
        if (!ffprobe.available()) {
            throw new IllegalStateException("ffprobe is not available. Run tools/setup-tools.ps1.");
        }

        List<String> cmd = List.of(
                ffprobe.command(),
                "-v", "quiet",
                "-print_format", "json",
                "-show_format",
                "-show_streams",
                mediaFile.toAbsolutePath().toString()
        );

        String output = runCommand(cmd, 30, "ffprobe failed");
        JsonNode root = objectMapper.readTree(output);
        double duration = root.path("format").path("duration").asDouble(0.0);

        int width = 0;
        int height = 0;
        boolean hasVideo = false;
        boolean hasAudio = false;
        String videoCodec = "";
        String audioCodec = "";
        JsonNode streams = root.path("streams");
        if (streams.isArray()) {
            for (JsonNode s : streams) {
                String codecType = s.path("codec_type").asString("");
                if ("video".equals(codecType) && !hasVideo) {
                    // Ignore attached cover art images in audio files
                    if (s.path("disposition").path("attached_pic").asInt(0) == 0) {
                        hasVideo = true;
                        width = s.path("width").asInt(0);
                        height = s.path("height").asInt(0);
                        videoCodec = s.path("codec_name").asString("").toLowerCase(Locale.ROOT);
                        if (duration <= 0) {
                            duration = s.path("duration").asDouble(0.0);
                        }
                    }
                } else if ("audio".equals(codecType) && !hasAudio) {
                    hasAudio = true;
                    audioCodec = s.path("codec_name").asString("").toLowerCase(Locale.ROOT);
                }
            }
        }
        return new MediaProbe(Math.max(0.0, duration), width, height, hasVideo, hasAudio, videoCodec, audioCodec);
    }

    public Path ensureIosCompatibleMp4(Path sourceFile, MediaProbe probe) throws IOException {
        if (!probe.hasVideo()) {
            return sourceFile;
        }
        boolean videoOk = "h264".equals(probe.videoCodec()) || "hevc".equals(probe.videoCodec());
        boolean audioOk = !probe.hasAudio() || "aac".equals(probe.audioCodec()) || "mp3".equals(probe.audioCodec());
        boolean extOk = sourceFile.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".mp4");
        if (videoOk && audioOk && extOk) {
            return sourceFile;
        }

        ToolLocatorService.ToolResolution ffmpeg = toolLocator.resolveFfmpeg();
        if (!ffmpeg.available()) {
            return sourceFile;
        }

        Path targetMp4 = sourceFile.getParent().resolve("source.mp4");
        Path tempOut = sourceFile.getParent().resolve("source_ios_tmp.mp4");

        List<String> cmd = new ArrayList<>();
        cmd.add(ffmpeg.command());
        cmd.add("-y");
        cmd.add("-nostdin");
        cmd.add("-i");
        cmd.add(sourceFile.toAbsolutePath().toString());
        cmd.add("-c:v");
        cmd.add(videoOk ? "copy" : "libx264");
        if (!videoOk) {
            cmd.add("-preset");
            cmd.add("veryfast");
            cmd.add("-crf");
            cmd.add("21");
            cmd.add("-pix_fmt");
            cmd.add("yuv420p");
        }
        if (probe.hasAudio()) {
            cmd.add("-c:a");
            cmd.add(audioOk ? "copy" : "aac");
            if (!audioOk) {
                cmd.add("-b:a");
                cmd.add("128k");
            }
        }
        cmd.add("-movflags");
        cmd.add("+faststart");
        cmd.add(tempOut.toAbsolutePath().toString());

        runCommand(cmd, 600, "ffmpeg iOS compatibility conversion failed");
        Files.deleteIfExists(sourceFile);
        Files.move(tempOut, targetMp4, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        return targetMp4;
    }

    public void generateThumbnail(Path sourceFile, Path thumbnailOut, double durationSeconds) {
        ToolLocatorService.ToolResolution ffmpeg = toolLocator.resolveFfmpeg();
        if (!ffmpeg.available()) {
            return;
        }
        double seekSeconds = durationSeconds > 4.0 ? Math.min(durationSeconds * 0.15, 10.0) : 0.5;
        List<String> cmd = List.of(
                ffmpeg.command(),
                "-y", "-nostdin",
                "-ss", formatSeconds(seekSeconds),
                "-i", sourceFile.toAbsolutePath().toString(),
                "-frames:v", "1",
                "-q:v", "3",
                thumbnailOut.toAbsolutePath().toString()
        );
        try {
            runCommand(cmd, 20, "thumbnail extraction failed");
        } catch (RuntimeException ignored) {
            // Audio-only or thumbnail unavailable is non-fatal
        }
    }

    public List<SegmentSpec> calculateSegments(
            double totalDuration,
            int segmentSeconds,
            Double trimStart,
            Double trimEnd
    ) {
        double safeTotal = Math.max(0.1, totalDuration);
        double start = trimStart != null ? Math.max(0.0, Math.min(trimStart, safeTotal - 0.1)) : 0.0;
        double end = (trimEnd != null && trimEnd > start + 0.1)
                ? Math.min(trimEnd, safeTotal)
                : safeTotal;

        double effectiveDuration = end - start;
        List<SegmentSpec> segments = new ArrayList<>();

        if (segmentSeconds <= 0 || effectiveDuration <= segmentSeconds + 0.35) {
            segments.add(new SegmentSpec(1, round2(start), round2(end), round2(effectiveDuration)));
            return segments;
        }

        double cursor = start;
        int idx = 1;
        while (cursor < end - 0.15) {
            double nextEnd = Math.min(end, cursor + segmentSeconds);
            double remainingAfter = end - nextEnd;
            // Avoid tiny < 0.6s trailing sliver by folding it into current clip
            if (remainingAfter > 0 && remainingAfter < 0.6) {
                nextEnd = end;
            }
            segments.add(new SegmentSpec(idx++, round2(cursor), round2(nextEnd), round2(nextEnd - cursor)));
            cursor = nextEnd;
        }
        return segments;
    }

    public List<SplitClipInfo> split(
            String jobId,
            Path sourceFile,
            Path clipsDir,
            MediaProbe probe,
            SplitOptions options,
            Consumer<Integer> progressCallback
    ) throws IOException {
        ToolLocatorService.ToolResolution ffmpeg = toolLocator.resolveFfmpeg();
        if (!ffmpeg.available()) {
            throw new IllegalStateException("ffmpeg is not available. Run tools/setup-tools.ps1.");
        }

        SplitPreset preset = options.preset() != null ? options.preset() : SplitPreset.FULL;
        int segmentSeconds = preset.resolveSegmentSeconds(options.customSplitSeconds());

        boolean hasTrim = (options.trimStartSeconds() != null && options.trimStartSeconds() > 0.05)
                || (options.trimEndSeconds() != null && options.trimEndSeconds() > 0 && options.trimEndSeconds() < probe.durationSeconds() - 0.1);

        if (segmentSeconds <= 0 && !hasTrim && !options.muteAudio()) {
            progressCallback.accept(100);
            return List.of();
        }

        Files.createDirectories(clipsDir);
        List<SegmentSpec> segments = calculateSegments(
                probe.durationSeconds(),
                segmentSeconds,
                options.trimStartSeconds(),
                options.trimEndSeconds()
        );

        String sourceName = sourceFile.getFileName().toString().toLowerCase(Locale.ROOT);
        boolean isAudioOnly = !probe.hasVideo() || sourceName.endsWith(".mp3") || sourceName.endsWith(".m4a");
        String ext = isAudioOnly ? "mp3" : "mp4";

        List<SplitClipInfo> clips = new ArrayList<>();
        int total = segments.size();

        for (int i = 0; i < total; i++) {
            SegmentSpec seg = segments.get(i);
            String filename = String.format("part_%02d_of_%02d.%s", seg.index(), total, ext);
            Path clipPath = clipsDir.resolve(filename);

            List<String> cmd = buildFfmpegSegmentCommand(
                    ffmpeg.command(),
                    sourceFile,
                    clipPath,
                    seg,
                    isAudioOnly,
                    options.fastCopy(),
                    options.muteAudio()
            );
            runCommand(cmd, 300, "ffmpeg split failed on clip " + seg.index());

            long sizeBytes = Files.exists(clipPath) ? Files.size(clipPath) : 0L;
            String streamUrl = "/api/jobs/" + jobId + "/clips/" + filename;
            String downloadUrl = streamUrl + "?download=true";
            clips.add(new SplitClipInfo(
                    seg.index(),
                    total,
                    filename,
                    seg.startSeconds(),
                    seg.endSeconds(),
                    seg.durationSeconds(),
                    sizeBytes,
                    streamUrl,
                    downloadUrl
            ));

            int pct = (int) Math.round(((i + 1) * 100.0) / total);
            progressCallback.accept(pct);
        }

        return clips;
    }

    private List<String> buildFfmpegSegmentCommand(
            String ffmpegCmd,
            Path sourceFile,
            Path clipOut,
            SegmentSpec seg,
            boolean isAudioOnly,
            boolean fastCopy,
            boolean muteAudio
    ) {
        List<String> cmd = new ArrayList<>();
        cmd.add(ffmpegCmd);
        cmd.add("-y");
        cmd.add("-nostdin");
        cmd.add("-ss");
        cmd.add(formatSeconds(seg.startSeconds()));
        cmd.add("-i");
        cmd.add(sourceFile.toAbsolutePath().toString());
        cmd.add("-t");
        cmd.add(formatSeconds(seg.durationSeconds()));

        if (isAudioOnly) {
            cmd.add("-vn");
            cmd.add("-c:a");
            cmd.add("libmp3lame");
            cmd.add("-q:a");
            cmd.add("2");
        } else if (fastCopy && !muteAudio) {
            cmd.add("-c");
            cmd.add("copy");
            cmd.add("-avoid_negative_ts");
            cmd.add("make_zero");
        } else {
            cmd.add("-c:v");
            cmd.add("libx264");
            cmd.add("-preset");
            cmd.add("veryfast");
            cmd.add("-crf");
            cmd.add("22");
            cmd.add("-pix_fmt");
            cmd.add("yuv420p");
            if (muteAudio) {
                cmd.add("-an");
            } else {
                cmd.add("-c:a");
                cmd.add("aac");
                cmd.add("-b:a");
                cmd.add("128k");
            }
            cmd.add("-movflags");
            cmd.add("+faststart");
        }

        cmd.add(clipOut.toAbsolutePath().toString());
        return cmd;
    }

    private String runCommand(List<String> cmd, int timeoutSeconds, String errorPrefix) {
        try {
            ProcessBuilder pb = new ProcessBuilder(cmd);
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
                throw new IllegalStateException(errorPrefix + ": timed out");
            }
            if (process.exitValue() != 0) {
                throw new IllegalStateException(errorPrefix + ": " + out);
            }
            return out.toString();
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            throw new IllegalStateException(errorPrefix + ": " + e.getMessage(), e);
        }
    }

    private String formatSeconds(double value) {
        return String.format(Locale.US, "%.3f", Math.max(0.0, value));
    }

    private double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }
}

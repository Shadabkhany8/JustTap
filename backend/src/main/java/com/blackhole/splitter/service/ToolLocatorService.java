package com.blackhole.splitter.service;

import com.blackhole.splitter.config.AppProperties;
import org.springframework.stereotype.Service;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

@Service
public class ToolLocatorService {

    private final AppProperties properties;

    public ToolLocatorService(AppProperties properties) {
        this.properties = properties;
    }

    public record ToolResolution(boolean available, String command, String version) {
    }

    public ToolResolution resolveYtDlp() {
        return resolveTool(properties.getYtdlpPath(), "yt-dlp", "--version");
    }

    public ToolResolution resolveFfmpeg() {
        return resolveTool(properties.getFfmpegPath(), "ffmpeg", "-version");
    }

    public ToolResolution resolveFfprobe() {
        return resolveTool(properties.getFfprobePath(), "ffprobe", "-version");
    }

    public Path getFfmpegParentDirIfLocal() {
        ToolResolution ffmpeg = resolveFfmpeg();
        if (!ffmpeg.available()) {
            return null;
        }
        Path p = Paths.get(ffmpeg.command());
        if (Files.isRegularFile(p)) {
            return p.toAbsolutePath().getParent();
        }
        return null;
    }

    private ToolResolution resolveTool(String configuredPath, String baseName, String versionArg) {
        boolean isWindows = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
        String exeName = isWindows ? baseName + ".exe" : baseName;

        List<String> candidates = new ArrayList<>();
        if (configuredPath != null && !configuredPath.isBlank()) {
            candidates.add(configuredPath.trim());
        }
        candidates.add(Paths.get("tools", exeName).toAbsolutePath().normalize().toString());
        candidates.add(Paths.get("..", "tools", exeName).toAbsolutePath().normalize().toString());
        candidates.add(exeName);
        if (isWindows) {
            candidates.add(baseName);
        }

        for (String candidate : candidates) {
            if (candidate.contains("/") || candidate.contains("\\")) {
                if (!Files.isRegularFile(Paths.get(candidate))) {
                    continue;
                }
            }
            String version = probeVersion(candidate, versionArg);
            if (version != null) {
                return new ToolResolution(true, candidate, version);
            }
        }
        return new ToolResolution(false, null, null);
    }

    private String probeVersion(String command, String versionArg) {
        try {
            ProcessBuilder pb = new ProcessBuilder(command, versionArg);
            pb.redirectErrorStream(true);
            Process process = pb.start();
            String firstLine = null;
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (firstLine == null && !line.isBlank()) {
                        firstLine = line.trim();
                    }
                }
            }
            boolean finished = process.waitFor(8, TimeUnit.SECONDS);
            if (!finished) {
                process.destroyForcibly();
                return null;
            }
            if (process.exitValue() == 0 && firstLine != null) {
                return firstLine;
            }
        } catch (IOException | InterruptedException ignored) {
            if (ignored instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
        }
        return null;
    }
}

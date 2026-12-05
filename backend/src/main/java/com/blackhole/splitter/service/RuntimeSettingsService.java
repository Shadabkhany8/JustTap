package com.blackhole.splitter.service;

import com.blackhole.splitter.config.AppProperties;
import jakarta.annotation.PostConstruct;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
public class RuntimeSettingsService {

    private static final Set<String> ALLOWED_BROWSERS = Set.of(
            "chrome", "edge", "firefox", "brave", "opera", "vivaldi", "safari", "chromium"
    );

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private Path settingsFile;
    private Path managedCookiesFile;
    private volatile String cookiesFromBrowser = "";
    private volatile String configuredCookiesFile = "";

    public RuntimeSettingsService(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    public record PersistedSettings(String cookiesFromBrowser) {
    }

    @PostConstruct
    public void init() throws IOException {
        Path storageRoot = Paths.get(properties.getStorageDir()).toAbsolutePath().normalize();
        Files.createDirectories(storageRoot);
        this.settingsFile = storageRoot.resolve("settings.json");
        this.managedCookiesFile = storageRoot.resolve("cookies.txt");

        this.cookiesFromBrowser = normalizeBrowser(properties.getYtdlpCookiesFromBrowser());
        this.configuredCookiesFile = properties.getYtdlpCookiesFile() != null
                ? properties.getYtdlpCookiesFile().trim()
                : "";
        if (!Files.isRegularFile(managedCookiesFile)
                && properties.getYtdlpCookiesTxt() != null
                && !properties.getYtdlpCookiesTxt().isBlank()) {
            Files.writeString(managedCookiesFile, properties.getYtdlpCookiesTxt().trim() + "\n", StandardCharsets.UTF_8);
        }

        if (Files.isRegularFile(settingsFile)) {
            try {
                PersistedSettings loaded = objectMapper.readValue(settingsFile.toFile(), PersistedSettings.class);
                if (loaded != null && loaded.cookiesFromBrowser() != null) {
                    this.cookiesFromBrowser = normalizeBrowser(loaded.cookiesFromBrowser());
                }
            } catch (Exception ignored) {
                // ignore malformed settings file
            }
        }
    }

    public synchronized void updateSettings(String browser, String cookiesTxtContent) throws IOException {
        if (browser != null) {
            this.cookiesFromBrowser = normalizeBrowser(browser);
            objectMapper.writerWithDefaultPrettyPrinter()
                    .writeValue(settingsFile.toFile(), new PersistedSettings(this.cookiesFromBrowser));
        }
        if (cookiesTxtContent != null) {
            String trimmed = cookiesTxtContent.trim();
            if (trimmed.isEmpty()) {
                Files.deleteIfExists(managedCookiesFile);
            } else {
                Files.writeString(managedCookiesFile, trimmed + "\n", StandardCharsets.UTF_8);
            }
        }
    }

    public synchronized void clearAllCookies() throws IOException {
        this.cookiesFromBrowser = "";
        this.configuredCookiesFile = "";
        Files.deleteIfExists(managedCookiesFile);
        objectMapper.writerWithDefaultPrettyPrinter()
                .writeValue(settingsFile.toFile(), new PersistedSettings(""));
    }

    public String getCookiesFromBrowser() {
        return cookiesFromBrowser;
    }

    public boolean isCookiesFileConfigured() {
        return resolveCookiesFilePath() != null;
    }

    public Path resolveCookiesFilePath() {
        if (Files.isRegularFile(managedCookiesFile)) {
            return managedCookiesFile;
        }
        if (configuredCookiesFile != null && !configuredCookiesFile.isBlank()) {
            Path p = Paths.get(configuredCookiesFile).toAbsolutePath().normalize();
            if (Files.isRegularFile(p)) {
                return p;
            }
        }
        return null;
    }

    public List<String> getYtDlpAuthArgs() {
        java.util.ArrayList<String> args = new java.util.ArrayList<>();
        if (properties.getYtdlpProxy() != null && !properties.getYtdlpProxy().isBlank()) {
            args.add("--proxy");
            args.add(properties.getYtdlpProxy().trim());
        }
        Path cookiesFile = resolveCookiesFilePath();
        if (cookiesFile != null) {
            args.add("--cookies");
            args.add(cookiesFile.toString());
            return args;
        }
        if (cookiesFromBrowser != null && !cookiesFromBrowser.isBlank()) {
            args.add("--cookies-from-browser");
            args.add(cookiesFromBrowser);
        }
        return args;
    }

    private String normalizeBrowser(String raw) {
        if (raw == null || raw.isBlank()) {
            return "";
        }
        String lower = raw.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_BROWSERS.contains(lower)) {
            throw new IllegalArgumentException("Unsupported browser for yt-dlp cookies: " + raw);
        }
        return lower;
    }
}

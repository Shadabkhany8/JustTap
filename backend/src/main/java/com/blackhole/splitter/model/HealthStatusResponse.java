package com.blackhole.splitter.model;

public record HealthStatusResponse(
        String status,
        boolean ytDlpAvailable,
        String ytDlpPath,
        String ytDlpVersion,
        String ytDlpSourceUrl,
        boolean ffmpegAvailable,
        String ffmpegPath,
        String ffmpegVersion,
        boolean ffprobeAvailable,
        String storageDir,
        int activeJobs,
        int totalJobs,
        String cookiesFromBrowser,
        boolean cookiesFileConfigured
) {
}

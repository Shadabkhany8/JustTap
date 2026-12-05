package com.blackhole.splitter.model;

public record SourceMediaInfo(
        String filename,
        double durationSeconds,
        long sizeBytes,
        int width,
        int height,
        boolean audioOnly,
        String streamUrl,
        String downloadUrl,
        String thumbnailUrl
) {
}

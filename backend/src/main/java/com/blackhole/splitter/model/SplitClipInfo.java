package com.blackhole.splitter.model;

public record SplitClipInfo(
        int index,
        int totalClips,
        String filename,
        double startSeconds,
        double endSeconds,
        double durationSeconds,
        long sizeBytes,
        String streamUrl,
        String downloadUrl
) {
}

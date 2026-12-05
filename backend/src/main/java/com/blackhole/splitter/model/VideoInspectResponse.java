package com.blackhole.splitter.model;

import java.util.List;

public record VideoInspectResponse(
        String url,
        String title,
        String uploader,
        String extractor,
        double durationSeconds,
        String thumbnailUrl,
        Long viewCount,
        List<VideoFormatOption> formats
) {
}

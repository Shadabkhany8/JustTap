package com.blackhole.splitter.model;

import jakarta.validation.constraints.NotBlank;

public record CreateJobRequest(
        @NotBlank(message = "Video URL is required")
        String url,
        String quality,
        SplitPreset preset,
        Integer customSplitSeconds,
        Double trimStartSeconds,
        Double trimEndSeconds,
        Boolean fastCopy,
        Boolean muteAudio
) {
}

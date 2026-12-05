package com.blackhole.splitter.model;

public record ResplitRequest(
        SplitPreset preset,
        Integer customSplitSeconds,
        Double trimStartSeconds,
        Double trimEndSeconds,
        Boolean fastCopy,
        Boolean muteAudio
) {
}

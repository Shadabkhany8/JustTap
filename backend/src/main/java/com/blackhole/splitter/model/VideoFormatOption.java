package com.blackhole.splitter.model;

public record VideoFormatOption(
        String id,
        String label,
        String resolution,
        String ext,
        Long filesizeBytes,
        boolean audioOnly
) {
}

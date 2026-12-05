package com.blackhole.splitter.model;

import jakarta.validation.constraints.NotBlank;

public record VideoInspectRequest(
        @NotBlank(message = "Video URL is required")
        String url
) {
}

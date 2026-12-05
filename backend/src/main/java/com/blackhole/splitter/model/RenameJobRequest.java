package com.blackhole.splitter.model;

import jakarta.validation.constraints.NotBlank;

public record RenameJobRequest(
        @NotBlank(message = "Title is required")
        String title
) {
}

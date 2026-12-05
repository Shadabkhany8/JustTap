package com.blackhole.splitter.model;

public enum SplitPreset {
    FULL(0, "Full Video"),
    IG_STORY_15S(15, "IG Story (15s)"),
    WHATSAPP_30S(30, "WhatsApp Status (30s)"),
    REELS_60S(60, "Reels / Shorts (60s)"),
    CUSTOM(0, "Custom Interval");

    private final int defaultSeconds;
    private final String label;

    SplitPreset(int defaultSeconds, String label) {
        this.defaultSeconds = defaultSeconds;
        this.label = label;
    }

    public int getDefaultSeconds() {
        return defaultSeconds;
    }

    public String getLabel() {
        return label;
    }

    public int resolveSegmentSeconds(Integer customSeconds) {
        if (this == FULL) {
            return 0;
        }
        if (this == CUSTOM) {
            if (customSeconds == null || customSeconds < 2) {
                return 30;
            }
            return Math.min(customSeconds, 3600);
        }
        return defaultSeconds;
    }
}

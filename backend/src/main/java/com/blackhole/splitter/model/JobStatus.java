package com.blackhole.splitter.model;

public enum JobStatus {
    QUEUED,
    FETCHING_INFO,
    DOWNLOADING,
    SPLITTING,
    COMPLETED,
    FAILED
}

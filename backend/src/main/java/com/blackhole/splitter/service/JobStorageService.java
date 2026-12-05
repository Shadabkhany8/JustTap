package com.blackhole.splitter.service;

import com.blackhole.splitter.config.AppProperties;
import com.blackhole.splitter.model.JobStatus;
import com.blackhole.splitter.model.MediaJob;
import jakarta.annotation.PostConstruct;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@Service
public class JobStorageService {

    private final AppProperties properties;
    private final ObjectMapper objectMapper;
    private final Map<String, MediaJob> jobs = new ConcurrentHashMap<>();
    private Path jobsRoot;

    public JobStorageService(AppProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
    }

    @PostConstruct
    public void init() throws IOException {
        Path storageRoot = Paths.get(properties.getStorageDir()).toAbsolutePath().normalize();
        this.jobsRoot = storageRoot.resolve("jobs");
        Files.createDirectories(jobsRoot);

        try (var stream = Files.list(jobsRoot)) {
            stream.filter(Files::isDirectory).forEach(dir -> {
                Path metaFile = dir.resolve("job.json");
                if (Files.isRegularFile(metaFile)) {
                    try {
                        MediaJob job = objectMapper.readValue(metaFile.toFile(), MediaJob.class);
                        if (job.getStatus() == JobStatus.QUEUED
                                || job.getStatus() == JobStatus.FETCHING_INFO
                                || job.getStatus() == JobStatus.DOWNLOADING
                                || job.getStatus() == JobStatus.SPLITTING) {
                            job.setStatus(JobStatus.FAILED);
                            job.setError("Interrupted by server restart.");
                            job.setStageMessage("Interrupted by server restart");
                            job.setUpdatedAt(Instant.now());
                            save(job);
                        }
                        jobs.put(job.getJobId(), job);
                    } catch (Exception ignored) {
                        // Skip malformed metadata directory
                    }
                }
            });
        }
    }

    public Path getJobsRoot() {
        return jobsRoot;
    }

    public Path getJobDir(String jobId) {
        return jobsRoot.resolve(sanitizePathSegment(jobId));
    }

    public Path getSourceDir(String jobId) {
        return getJobDir(jobId).resolve("source");
    }

    public Path getClipsDir(String jobId) {
        return getJobDir(jobId).resolve("clips");
    }

    public Path getThumbnailPath(String jobId) {
        return getJobDir(jobId).resolve("thumbnail.jpg");
    }

    public void save(MediaJob job) {
        jobs.put(job.getJobId(), job);
        Path dir = getJobDir(job.getJobId());
        try {
            Files.createDirectories(dir);
            Path target = dir.resolve("job.json");
            Path tmp = dir.resolve("job.json.tmp");
            objectMapper.writerWithDefaultPrettyPrinter().writeValue(tmp.toFile(), job);
            try {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            throw new IllegalStateException("Failed to persist job metadata: " + e.getMessage(), e);
        }
    }

    public Optional<MediaJob> findById(String jobId) {
        return Optional.ofNullable(jobs.get(jobId));
    }

    public List<MediaJob> findAllSorted() {
        return jobs.values().stream()
                .sorted(Comparator.comparing(MediaJob::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }

    public int countActiveJobs() {
        return (int) jobs.values().stream()
                .filter(j -> j.getStatus() == JobStatus.QUEUED
                        || j.getStatus() == JobStatus.FETCHING_INFO
                        || j.getStatus() == JobStatus.DOWNLOADING
                        || j.getStatus() == JobStatus.SPLITTING)
                .count();
    }

    public int countTotalJobs() {
        return jobs.size();
    }

    public boolean deleteJob(String jobId) throws IOException {
        MediaJob removed = jobs.remove(jobId);
        Path dir = getJobDir(jobId);
        if (Files.exists(dir)) {
            deleteRecursively(dir);
            return true;
        }
        return removed != null;
    }

    @Scheduled(fixedDelay = 900_000L)
    public void purgeExpiredJobs() {
        int retentionMinutes = properties.getJobRetentionMinutes();
        if (retentionMinutes <= 0) {
            return;
        }
        Instant cutoff = Instant.now().minusSeconds(retentionMinutes * 60L);
        for (MediaJob job : List.copyOf(jobs.values())) {
            boolean active = job.getStatus() == JobStatus.QUEUED
                    || job.getStatus() == JobStatus.FETCHING_INFO
                    || job.getStatus() == JobStatus.DOWNLOADING
                    || job.getStatus() == JobStatus.SPLITTING;
            Instant stamp = job.getUpdatedAt() != null ? job.getUpdatedAt() : job.getCreatedAt();
            if (!active && stamp != null && stamp.isBefore(cutoff)) {
                try {
                    deleteJob(job.getJobId());
                } catch (IOException ignored) {
                }
            }
        }
    }

    public void clearClips(String jobId) throws IOException {
        Path clipsDir = getClipsDir(jobId);
        if (Files.exists(clipsDir)) {
            deleteRecursively(clipsDir);
        }
        Files.createDirectories(clipsDir);
    }

    public Path resolveSourceFile(String jobId) {
        MediaJob job = jobs.get(jobId);
        if (job == null || job.getSourceMedia() == null) {
            return null;
        }
        Path candidate = getSourceDir(jobId).resolve(sanitizePathSegment(job.getSourceMedia().filename()));
        return Files.isRegularFile(candidate) ? candidate : null;
    }

    public Path resolveClipFile(String jobId, String filename) {
        Path candidate = getClipsDir(jobId).resolve(sanitizePathSegment(filename));
        return Files.isRegularFile(candidate) ? candidate : null;
    }

    public void writeClipsZip(String jobId, OutputStream outputStream) throws IOException {
        Path clipsDir = getClipsDir(jobId);
        if (!Files.isDirectory(clipsDir)) {
            throw new IllegalArgumentException("No clips directory found for job " + jobId);
        }
        try (ZipOutputStream zos = new ZipOutputStream(outputStream);
             var files = Files.list(clipsDir)) {
            List<Path> clipFiles = files.filter(Files::isRegularFile).sorted().toList();
            if (clipFiles.isEmpty()) {
                throw new IllegalArgumentException("No split clips found for job " + jobId);
            }
            for (Path clip : clipFiles) {
                ZipEntry entry = new ZipEntry(clip.getFileName().toString());
                zos.putNextEntry(entry);
                Files.copy(clip, zos);
                zos.closeEntry();
            }
            zos.finish();
        }
    }

    private void deleteRecursively(Path dir) throws IOException {
        if (!Files.exists(dir)) {
            return;
        }
        try (var walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(p -> {
                try {
                    Files.deleteIfExists(p);
                } catch (IOException ignored) {
                }
            });
        }
    }

    private String sanitizePathSegment(String segment) {
        if (segment == null || segment.isBlank() || segment.contains("..") || segment.contains("/") || segment.contains("\\")) {
            throw new IllegalArgumentException("Invalid path segment");
        }
        return segment;
    }
}

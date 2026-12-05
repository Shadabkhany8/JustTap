package com.blackhole.splitter.service;

import com.blackhole.splitter.config.AppProperties;
import com.blackhole.splitter.model.SplitClipInfo;
import com.blackhole.splitter.model.SplitPreset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

class VideoSplitServiceTest {

    @Test
    void calculateSegmentsSplitsWhatsApp30sAndFoldsTinyTrailingSliver() {
        VideoSplitService service = new VideoSplitService(new ToolLocatorService(new AppProperties()), new ObjectMapper());

        List<VideoSplitService.SegmentSpec> segments = service.calculateSegments(60.4, 30, null, null);
        assertEquals(2, segments.size());
        assertEquals(0.0, segments.get(0).startSeconds());
        assertEquals(30.0, segments.get(0).endSeconds());
        assertEquals(30.0, segments.get(1).startSeconds());
        assertEquals(60.4, segments.get(1).endSeconds());
    }

    @Test
    void calculateSegmentsRespectsTrimRange() {
        VideoSplitService service = new VideoSplitService(new ToolLocatorService(new AppProperties()), new ObjectMapper());

        List<VideoSplitService.SegmentSpec> segments = service.calculateSegments(120.0, 15, 10.0, 42.0);
        assertEquals(3, segments.size());
        assertEquals(10.0, segments.get(0).startSeconds());
        assertEquals(25.0, segments.get(0).endSeconds());
        assertEquals(25.0, segments.get(1).startSeconds());
        assertEquals(40.0, segments.get(1).endSeconds());
        assertEquals(40.0, segments.get(2).startSeconds());
        assertEquals(42.0, segments.get(2).endSeconds());
    }

    @Test
    void probeAndSplitRealGeneratedVideoWithFfmpeg(@TempDir Path tempDir) throws Exception {
        ToolLocatorService locator = new ToolLocatorService(new AppProperties());
        ToolLocatorService.ToolResolution ffmpeg = locator.resolveFfmpeg();
        ToolLocatorService.ToolResolution ffprobe = locator.resolveFfprobe();
        assertTrue(ffmpeg.available(), "ffmpeg should be available in tools/ or PATH");
        assertTrue(ffprobe.available(), "ffprobe should be available in tools/ or PATH");

        Path sample = tempDir.resolve("sample.mp4");
        ProcessBuilder pb = new ProcessBuilder(
                ffmpeg.command(), "-y", "-nostdin", "-loglevel", "error",
                "-f", "lavfi", "-i", "testsrc=duration=5:size=320x240:rate=15",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=5",
                "-c:v", "libx264", "-preset", "ultrafast",
                "-c:a", "aac", "-shortest",
                sample.toString()
        );
        pb.redirectErrorStream(true);
        Process p = pb.start();
        String ffmpegOut = new String(p.getInputStream().readAllBytes());
        assertTrue(p.waitFor(30, TimeUnit.SECONDS), "ffmpeg timed out: " + ffmpegOut);
        assertEquals(0, p.exitValue(), "ffmpeg failed: " + ffmpegOut);

        VideoSplitService splitService = new VideoSplitService(locator, new ObjectMapper());
        VideoSplitService.MediaProbe probe = splitService.probe(sample);
        assertTrue(probe.hasVideo());
        assertTrue(probe.hasAudio());
        assertEquals(320, probe.width());
        assertEquals(240, probe.height());
        assertTrue(probe.durationSeconds() >= 4.5);

        Path clipsDir = tempDir.resolve("clips");
        List<SplitClipInfo> clips = splitService.split(
                "testjob",
                sample,
                clipsDir,
                probe,
                new VideoSplitService.SplitOptions(SplitPreset.CUSTOM, 2, null, null, false, false),
                pct -> {}
        );

        assertEquals(3, clips.size());
        for (SplitClipInfo clip : clips) {
            assertTrue(Files.isRegularFile(clipsDir.resolve(clip.filename())));
            assertTrue(clip.sizeBytes() > 0);
        }
    }
}

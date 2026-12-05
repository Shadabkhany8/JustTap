package com.blackhole.splitter.service;

import com.blackhole.splitter.config.AppProperties;
import com.blackhole.splitter.model.VideoInspectResponse;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;

class YtDlpServiceTest {

    private final YtDlpService service = new YtDlpService(
            new ToolLocatorService(new AppProperties()),
            new RuntimeSettingsService(new AppProperties(), new ObjectMapper()),
            new ObjectMapper()
    );

    @Test
    void validatesHttpAndHttpsUrlsOnly() {
        assertDoesNotThrow(() -> service.validateHttpUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
        assertDoesNotThrow(() -> service.validateHttpUrl("http://example.com/video.mp4"));

        assertThrows(IllegalArgumentException.class, () -> service.validateHttpUrl(""));
        assertThrows(IllegalArgumentException.class, () -> service.validateHttpUrl("file:///etc/passwd"));
        assertThrows(IllegalArgumentException.class, () -> service.validateHttpUrl("ftp://example.com/a.mp4"));
    }

    @Test
    void parsesYtDlpMetadataJsonIntoQualityOptions() {
        String sampleJson = """
                {
                  "title": "Space Blackhole Simulation",
                  "uploader": "AstroLab",
                  "extractor_key": "Youtube",
                  "duration": 95.5,
                  "thumbnail": "https://img.example.com/thumb.jpg",
                  "view_count": 42000,
                  "formats": [
                    {"height": 1080, "vcodec": "avc1", "acodec": "none", "filesize": 15000000},
                    {"height": 720, "vcodec": "avc1", "acodec": "none", "filesize": 8000000},
                    {"height": 360, "vcodec": "avc1", "acodec": "mp4a", "filesize": 4000000},
                    {"vcodec": "none", "acodec": "mp4a", "filesize": 1500000}
                  ]
                }
                """;

        VideoInspectResponse res = service.parseInspectJson("https://youtube.com/watch?v=test", sampleJson);
        assertEquals("Space Blackhole Simulation", res.title());
        assertEquals("AstroLab", res.uploader());
        assertEquals("Youtube", res.extractor());
        assertEquals(95.5, res.durationSeconds());
        assertEquals(42000L, res.viewCount());
        assertTrue(res.formats().stream().anyMatch(f -> "BEST".equals(f.id())));
        assertTrue(res.formats().stream().anyMatch(f -> "1080P".equals(f.id())));
        assertTrue(res.formats().stream().anyMatch(f -> "AUDIO_MP3".equals(f.id()) && f.audioOnly()));
    }

    @Test
    void parsesYtDlpMetadataWhenFilesizesAreMissing() {
        String sampleJson = """
                {
                  "title": "No Filesize Stream",
                  "uploader": "Channel",
                  "extractor_key": "Youtube",
                  "duration": 45.0,
                  "formats": [
                    {"height": 1080, "vcodec": "avc1", "acodec": "none"},
                    {"height": 720, "vcodec": "avc1", "acodec": "none", "filesize": null},
                    {"height": 360, "vcodec": "avc1", "acodec": "mp4a", "filesize_approx": 0}
                  ]
                }
                """;

        VideoInspectResponse res = assertDoesNotThrow(() ->
                service.parseInspectJson("https://youtu.be/test", sampleJson));
        assertEquals("Best (1080p)", res.formats().get(0).label());
        assertNull(res.formats().get(0).filesizeBytes());
    }

    @Test
    void detectsVerticalVideoResolutionAndMapsFormatSort() {
        String shortsJson = """
                {
                  "title": "Vertical Short",
                  "formats": [
                    {"width": 1080, "height": 1920, "vcodec": "avc1", "acodec": "none", "filesize": 12000000},
                    {"width": 720, "height": 1280, "vcodec": "avc1", "acodec": "none", "filesize": 6000000},
                    {"width": 360, "height": 640, "vcodec": "avc1", "acodec": "mp4a", "filesize": 2000000}
                  ]
                }
                """;
        VideoInspectResponse res = service.parseInspectJson("https://youtube.com/shorts/abc", shortsJson);
        assertEquals("Best (1080p)", res.formats().get(0).label());
        assertTrue(service.resolveFormatSort("360P").startsWith("res:360,"));
        assertTrue(service.resolveFormatSort("720P").startsWith("res:720,"));
        assertTrue(service.resolveFormatSort("1080P").startsWith("res:1080,"));
    }

    @Test
    void extractsCleanUrlFromShareText() {
        String extracted = service.extractCleanHttpUrl("Watch this on Snapchat! https://snapchat.com/t/AbCdEf123");
        assertEquals("https://snapchat.com/t/AbCdEf123", extracted);
    }

    @Test
    void parsesInstagramGraphQlAndSnapchatNextDataPayloads() {
        String igGraphQl = """
                {
                  "data": {
                    "xdt_shortcode_media": {
                      "is_video": true,
                      "video_url": "https://scontent.cdninstagram.com/v/reel.mp4",
                      "display_url": "https://scontent.cdninstagram.com/v/thumb.jpg",
                      "owner": {"username": "creator_one"},
                      "edge_media_to_caption": {"edges": [{"node": {"text": "Cool Reel"}}]}
                    }
                  }
                }
                """;
        YtDlpService.ResolvedFallbackMedia ig = service.parseInstagramGraphQlJson(igGraphQl);
        assertNotNull(ig);
        assertEquals("https://scontent.cdninstagram.com/v/reel.mp4", ig.videoUrl());
        assertEquals("creator_one", ig.uploader());
        assertEquals("Cool Reel", ig.title());

        String snapHtml = """
                <html><head>
                  <meta property="og:title" content="Snap Highlight" />
                  <meta property="og:image" content="https://cf-st.sc-cdn.net/d/thumb.jpg" />
                </head><body>
                  <script id="__NEXT_DATA__" type="application/json">
                    {"props":{"pageProps":{"story":{"snapList":[{"snapUrls":{"mediaUrl":"https://cf-st.sc-cdn.net/d/video.mp4"}}]}}}}
                  </script>
                </body></html>
                """;
        YtDlpService.ResolvedFallbackMedia snap = service.parseSnapchatHtml(snapHtml);
        assertNotNull(snap);
        assertEquals("https://cf-st.sc-cdn.net/d/video.mp4", snap.videoUrl());
        assertEquals("Snap Highlight", snap.title());

        assertTrue(service.isYouTubeUrl("https://youtube.com/shorts/abc"));
        assertFalse(service.isYouTubeUrl("https://www.instagram.com/reel/abc"));
    }
}

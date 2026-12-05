package com.blackhole.splitter.controller;

import com.blackhole.splitter.service.ToolLocatorService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
class MediaControllerIntegrationTest {

    @TempDir
    static Path tempStorage;

    @DynamicPropertySource
    static void overrideProperties(DynamicPropertyRegistry registry) {
        registry.add("app.storage-dir", () -> tempStorage.toAbsolutePath().toString());
    }

    @Autowired
    private WebApplicationContext wac;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ToolLocatorService toolLocator;

    private MockMvc mockMvc;

    @BeforeEach
    void setup() {
        this.mockMvc = MockMvcBuilders.webAppContextSetup(wac).build();
    }

    @Test
    void healthEndpointReportsYtDlpAndFfmpegReady() throws Exception {
        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("READY"))
                .andExpect(jsonPath("$.ytDlpAvailable").value(true))
                .andExpect(jsonPath("$.ffmpegAvailable").value(true))
                .andExpect(jsonPath("$.ytDlpSourceUrl").value("https://github.com/yt-dlp/yt-dlp"));
    }

    @Test
    void rejectInvalidUrlOnCreateJob() throws Exception {
        mockMvc.perform(post("/api/jobs")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"url\":\"file:///bad/path\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("BAD_REQUEST"));
    }

    @Test
    void uploadSplitStreamZipResplitAndDeleteLifecycle(@TempDir Path tmp) throws Exception {
        Path sample = tmp.resolve("input.mp4");
        ProcessBuilder pb = new ProcessBuilder(
                toolLocator.resolveFfmpeg().command(), "-y", "-nostdin", "-loglevel", "error",
                "-f", "lavfi", "-i", "testsrc=duration=4:size=320x240:rate=15",
                "-f", "lavfi", "-i", "sine=frequency=440:duration=4",
                "-c:v", "libx264", "-preset", "ultrafast",
                "-c:a", "aac", "-shortest",
                sample.toString()
        );
        pb.redirectErrorStream(true);
        Process p = pb.start();
        String ffmpegOut = new String(p.getInputStream().readAllBytes());
        assertTrue(p.waitFor(30, TimeUnit.SECONDS), "ffmpeg timed out: " + ffmpegOut);
        assertEquals(0, p.exitValue(), "ffmpeg failed: " + ffmpegOut);

        MockMultipartFile multipartFile = new MockMultipartFile(
                "file",
                "my-demo-clip.mp4",
                "video/mp4",
                Files.readAllBytes(sample)
        );

        MvcResult uploadResult = mockMvc.perform(multipart("/api/jobs/upload")
                        .file(multipartFile)
                        .param("preset", "CUSTOM")
                        .param("customSplitSeconds", "2"))
                .andExpect(status().isAccepted())
                .andReturn();

        JsonNode created = objectMapper.readTree(uploadResult.getResponse().getContentAsString());
        String jobId = created.path("jobId").asString();
        assertFalse(jobId.isBlank());

        JsonNode completed = null;
        for (int i = 0; i < 40; i++) {
            MvcResult poll = mockMvc.perform(get("/api/jobs/" + jobId))
                    .andExpect(status().isOk())
                    .andReturn();
            completed = objectMapper.readTree(poll.getResponse().getContentAsString());
            String status = completed.path("status").asString();
            if ("COMPLETED".equals(status) || "FAILED".equals(status)) {
                break;
            }
            Thread.sleep(250);
        }

        assertNotNull(completed);
        assertEquals("COMPLETED", completed.path("status").asString(), completed.toPrettyString());
        assertEquals(2, completed.path("clips").size());
        String firstClipUrl = completed.path("clips").get(0).path("streamUrl").asString();

        MvcResult rangeRes = mockMvc.perform(get(firstClipUrl).header("Range", "bytes=0-1023"))
                .andReturn();
        assertEquals(206, rangeRes.getResponse().getStatus(), "Body: " + rangeRes.getResponse().getContentAsString());
        assertEquals("bytes", rangeRes.getResponse().getHeader("Accept-Ranges"));

        mockMvc.perform(get("/api/jobs/" + jobId + "/zip"))
                .andExpect(status().isOk())
                .andExpect(content().contentType("application/zip"));

        mockMvc.perform(get("/api/jobs/" + jobId + "/thumbnail"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG));

        mockMvc.perform(delete("/api/jobs/" + jobId))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/jobs/" + jobId))
                .andExpect(status().isNotFound());
    }
}

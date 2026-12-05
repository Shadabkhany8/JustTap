# Blackhole Splitter

A full-stack **Blackhole Video Downloader & Splitter** application powered by a **Java Spring Boot** backend (`yt-dlp` + `ffmpeg`) and a **React Native Expo** frontend.

## Architecture

- **`backend/`** — Java 17 + Spring Boot 4 (`Maven Wrapper` included)
  - Uses [`yt-dlp`](https://github.com/yt-dlp/yt-dlp.git) (`tools/yt-dlp.exe`) to inspect video metadata, extract quality options, and download videos/audio with live progress reporting.
  - Uses `ffmpeg` & `ffprobe` (`tools/ffmpeg.exe`, `tools/ffprobe.exe`) for frame-accurate or fast lossless splitting into presets (`15s` IG Story, `30s` WhatsApp Status, `60s` Reels/Shorts, `Custom` duration), optional trim ranges, audio muting, thumbnail extraction, and ZIP archive export.
  - Persists vault items & clips under `backend/storage/jobs/` and streams media with HTTP `206 Partial Content` byte-range support.
- **`frontend/`** — React Native Expo (TypeScript)
  - **Blackhole** tab: OLED dark UI with animated gravitational orb, clipboard URL detection, `yt-dlp` link inspection, quality picker, and download+split pipeline.
  - **Splitter** tab: Pick a local video from device/computer and split into status-ready segments.
  - **Vault** tab: Private in-app media library with embedded video playback, clip-by-clip download/save/share, `.zip` export, re-splitting, and deletion.
  - **Settings**: Configurable backend URL (`localhost:8080`, Android emulator `10.0.2.2:8080`, or LAN IP) and live `yt-dlp`/`ffmpeg` diagnostics.
- **`tools/`** — Portable `yt-dlp.exe`, `ffmpeg.exe`, `ffprobe.exe`, and `setup-tools.ps1`.

## Running Locally

### 1. Ensure Media Tools Are Installed
Tools are already downloaded in `tools/`. To re-download on a fresh machine:
```powershell
.\tools\setup-tools.ps1
```

### 2. Start the Java Spring Boot Backend
```powershell
cd backend
.\mvnw.cmd spring-boot:run
```
Backend listens on `http://localhost:8080`.

### 3. Start the React Native Expo Frontend
```powershell
cd frontend
npm run web      # Web browser
# or
npm start        # Expo Dev Server for Android / iOS Expo Go
```

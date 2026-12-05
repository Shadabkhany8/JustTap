# Downloads yt-dlp (https://github.com/yt-dlp/yt-dlp) and ffmpeg/ffprobe into ./tools
$ErrorActionPreference = "Stop"
$ToolsDir = Split-Path -Parent $MyInvocation.MyCommand.Path

$ytDlpPath = Join-Path $ToolsDir "yt-dlp.exe"
if (-not (Test-Path $ytDlpPath)) {
    Write-Host "Downloading yt-dlp.exe from https://github.com/yt-dlp/yt-dlp ..."
    curl.exe -fSL "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe" -o $ytDlpPath
}
Write-Host "yt-dlp version:" (& $ytDlpPath --version)

$ffmpegPath = Join-Path $ToolsDir "ffmpeg.exe"
$ffprobePath = Join-Path $ToolsDir "ffprobe.exe"
if (-not (Test-Path $ffmpegPath) -or -not (Test-Path $ffprobePath)) {
    Write-Host "Downloading portable ffmpeg & ffprobe ..."
    $zipPath = Join-Path $ToolsDir "ffmpeg.zip"
    $extractDir = Join-Path $ToolsDir "ffmpeg-extract"
    curl.exe -fSL "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip" -o $zipPath
    Expand-Archive -Path $zipPath -DestinationPath $extractDir -Force
    $binDir = Get-ChildItem $extractDir -Directory | Select-Object -First 1 | ForEach-Object { Join-Path $_.FullName "bin" }
    Copy-Item (Join-Path $binDir "ffmpeg.exe") $ffmpegPath -Force
    Copy-Item (Join-Path $binDir "ffprobe.exe") $ffprobePath -Force
    Remove-Item $zipPath, $extractDir -Recurse -Force
}
Write-Host "ffmpeg ready:" (& $ffmpegPath -version | Select-Object -First 1)

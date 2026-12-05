package com.blackhole.splitter.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public class AppProperties {

    private String storageDir = "./storage";
    private int maxConcurrentJobs = 3;
    private int jobRetentionMinutes = 0;
    private String ytdlpPath = "";
    private String ytdlpCookiesFromBrowser = "";
    private String ytdlpCookiesFile = "";
    private String ytdlpCookiesTxt = "";
    private String ytdlpProxy = "";
    private String ffmpegPath = "";
    private String ffprobePath = "";

    public String getStorageDir() {
        return storageDir;
    }

    public void setStorageDir(String storageDir) {
        this.storageDir = storageDir;
    }

    public int getMaxConcurrentJobs() {
        return maxConcurrentJobs;
    }

    public void setMaxConcurrentJobs(int maxConcurrentJobs) {
        this.maxConcurrentJobs = maxConcurrentJobs;
    }

    public int getJobRetentionMinutes() {
        return jobRetentionMinutes;
    }

    public void setJobRetentionMinutes(int jobRetentionMinutes) {
        this.jobRetentionMinutes = jobRetentionMinutes;
    }

    public String getYtdlpPath() {
        return ytdlpPath;
    }

    public void setYtdlpPath(String ytdlpPath) {
        this.ytdlpPath = ytdlpPath;
    }

    public String getYtdlpCookiesFromBrowser() {
        return ytdlpCookiesFromBrowser;
    }

    public void setYtdlpCookiesFromBrowser(String ytdlpCookiesFromBrowser) {
        this.ytdlpCookiesFromBrowser = ytdlpCookiesFromBrowser;
    }

    public String getYtdlpCookiesFile() {
        return ytdlpCookiesFile;
    }

    public void setYtdlpCookiesFile(String ytdlpCookiesFile) {
        this.ytdlpCookiesFile = ytdlpCookiesFile;
    }

    public String getYtdlpCookiesTxt() {
        return ytdlpCookiesTxt;
    }

    public void setYtdlpCookiesTxt(String ytdlpCookiesTxt) {
        this.ytdlpCookiesTxt = ytdlpCookiesTxt;
    }

    public String getYtdlpProxy() {
        return ytdlpProxy;
    }

    public void setYtdlpProxy(String ytdlpProxy) {
        this.ytdlpProxy = ytdlpProxy;
    }

    public String getFfmpegPath() {
        return ffmpegPath;
    }

    public void setFfmpegPath(String ffmpegPath) {
        this.ffmpegPath = ffmpegPath;
    }

    public String getFfprobePath() {
        return ffprobePath;
    }

    public void setFfprobePath(String ffprobePath) {
        this.ffprobePath = ffprobePath;
    }
}

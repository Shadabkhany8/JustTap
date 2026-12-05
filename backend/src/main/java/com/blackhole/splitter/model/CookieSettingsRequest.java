package com.blackhole.splitter.model;

public record CookieSettingsRequest(
        String cookiesFromBrowser,
        String cookiesTxt
) {
}

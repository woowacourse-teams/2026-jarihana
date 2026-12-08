package com.project.jarihana.realtime.room.domain;

import java.util.Map;
import java.util.UUID;

/** The preparation lease is private; snapshots contain only the four public fields. */
public record ScreenShare(String assetId, String shareId, String presenterMemberId, long prepareUntil) {
    public static ScreenShare reserve(String assetId, String presenter, long now) {
        return new ScreenShare(assetId, UUID.randomUUID().toString(), presenter, now + 60_000);
    }

    public ScreenShare published() {
        return new ScreenShare(assetId, shareId, presenterMemberId, 0);
    }

    public boolean live() {
        return prepareUntil == 0;
    }

    public Map<String, String> snapshot() {
        return Map.of("assetId", assetId, "shareId", shareId, "presenterMemberId", presenterMemberId,
                "status", live() ? "LIVE" : "PREPARING");
    }
}

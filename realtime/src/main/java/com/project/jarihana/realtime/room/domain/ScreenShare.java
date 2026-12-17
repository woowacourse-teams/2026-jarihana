package com.project.jarihana.realtime.room.domain;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

public record ScreenShare(String assetId, Integer seatSlot, String shareId, String presenterMemberId, long prepareUntil,
                          YoutubePlayback youtube) {
    public record YoutubePlayback(String videoId, boolean playing, double positionSeconds, long anchorTime) {}

    public static ScreenShare reserve(String assetId, Integer seatSlot, String presenter, long now) {
        return new ScreenShare(assetId, seatSlot, UUID.randomUUID().toString(), presenter, now + 60_000, null);
    }

    public static ScreenShare youtube(String assetId, String presenter, String videoId, long now) {
        return new ScreenShare(assetId, null, UUID.randomUUID().toString(), presenter, 0,
                new YoutubePlayback(videoId, true, 0, now));
    }

    public ScreenShare withYoutubePlayback(boolean playing, double positionSeconds, long now) {
        return new ScreenShare(assetId, seatSlot, shareId, presenterMemberId, prepareUntil,
                new YoutubePlayback(youtube.videoId(), playing, positionSeconds, now));
    }

    public ScreenShare published() {
        return new ScreenShare(assetId, seatSlot, shareId, presenterMemberId, 0, youtube);
    }

    public boolean live() {
        return prepareUntil == 0;
    }

    public Map<String, Object> snapshot() {
        Map<String, Object> result = new HashMap<>(Map.of("assetId", assetId, "shareId", shareId,
                "presenterMemberId", presenterMemberId, "status", live() ? "LIVE" : "PREPARING"));
        if (seatSlot != null) result.put("seatSlot", seatSlot);
        if (youtube != null) result.put("youtube", youtube);
        return Map.copyOf(result);
    }
}

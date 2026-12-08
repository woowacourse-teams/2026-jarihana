package com.project.jarihana.realtime.room.domain;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

public record ScreenShare(String assetId, Integer seatSlot, String shareId, String presenterMemberId, long prepareUntil) {
    public static ScreenShare reserve(String assetId, Integer seatSlot, String presenter, long now) {
        return new ScreenShare(assetId, seatSlot, UUID.randomUUID().toString(), presenter, now + 60_000);
    }

    public ScreenShare published() {
        return new ScreenShare(assetId, seatSlot, shareId, presenterMemberId, 0);
    }

    public boolean live() {
        return prepareUntil == 0;
    }

    public Map<String, Object> snapshot() {
        Map<String, Object> result = new HashMap<>(Map.of("assetId", assetId, "shareId", shareId,
                "presenterMemberId", presenterMemberId, "status", live() ? "LIVE" : "PREPARING"));
        if (seatSlot != null) result.put("seatSlot", seatSlot);
        return Map.copyOf(result);
    }
}

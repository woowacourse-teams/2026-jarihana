package com.project.jarihana.realtime.layout;

import com.project.jarihana.realtime.room.domain.Vec3;
import tools.jackson.databind.JsonNode;

/** Walking surface and screen frame of the freestanding presentation display. */
final class ScreenPlinth {
    static final double HEIGHT = 0.22;
    private static final double FRAME_HALF_WIDTH = 8.6 / 2;
    private static final double FRAME_HALF_DEPTH = 0.14 / 2;
    private static final double ACTOR_RADIUS = 0.3;

    private ScreenPlinth() {}

    static boolean isFreestanding(JsonNode area) {
        return "screen-plinth".equals(area.path("id").asString()) && halfSpan(area) >= FRAME_HALF_WIDTH;
    }

    static boolean supports(JsonNode area, Vec3 point) {
        double x = (point.x() - centerX(area)) / halfSpan(area);
        double z = point.z() - originZ(area);
        if (Math.abs(x) > 1 || z < 0.02) return false;
        if (z <= 0.47) return true;
        double nose = area.path("maxZ").asDouble() - area.path("minZ").asDouble() - 0.56;
        double front = (z - 0.47) / nose;
        return x * x + front * front <= 1;
    }

    static boolean hitsFrame(JsonNode area, Vec3 point) {
        return Math.abs(point.x() - centerX(area)) < FRAME_HALF_WIDTH + ACTOR_RADIUS &&
                Math.abs(point.z() - (originZ(area) + 0.45)) < FRAME_HALF_DEPTH + ACTOR_RADIUS;
    }

    private static double halfSpan(JsonNode area) {
        return (area.path("maxX").asDouble() - area.path("minX").asDouble()) / 2 - 0.12;
    }

    private static double centerX(JsonNode area) {
        return (area.path("minX").asDouble() + area.path("maxX").asDouble()) / 2;
    }

    private static double originZ(JsonNode area) {
        return area.path("minZ").asDouble() + 0.025;
    }
}

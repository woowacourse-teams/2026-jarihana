package com.project.jarihana.realtime.layout;

import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.domain.Vec3;
import tools.jackson.databind.JsonNode;

final class FacilityWalkSurface {
    private FacilityWalkSurface() {}

    static void validate(JsonNode area) {
        if (area.has("topHeight") && (area.has("walkSurface") || number(area, "topHeight") <= 0
                || number(area, "maxX") <= number(area, "minX") || number(area, "maxZ") <= number(area, "minZ"))) {
            throw new RuleViolation("INVALID_LAYOUT");
        }
        if (area.has("radial")) {
            JsonNode radial = area.path("radial");
            number(radial, "x");
            number(radial, "z");
            double outer = number(radial, "outerRadius");
            double inner = radial.has("innerRadius") ? number(radial, "innerRadius") : 0;
            if (!area.has("topHeight") || inner < 0 || outer <= inner) throw new RuleViolation("INVALID_LAYOUT");
        }
        if (!area.has("walkSurface")) return;
        JsonNode surface = area.path("walkSurface");
        if (number(surface, "height") <= 0) throw new RuleViolation("INVALID_LAYOUT");
        switch (surface.path("shape").asString("")) {
            case "rect" -> {
                if (number(surface, "maxX") <= number(surface, "minX")
                        || number(surface, "maxZ") <= number(surface, "minZ")
                        || surface.has("maxStepHeight") && number(surface, "maxStepHeight") <= 0) {
                    throw new RuleViolation("INVALID_LAYOUT");
                }
            }
            case "roundFront" -> {
                number(surface, "x");
                if (number(surface, "arcStartZ") < number(surface, "minZ")
                        || number(surface, "halfWidth") <= 0 || number(surface, "radiusZ") <= 0) {
                    throw new RuleViolation("INVALID_LAYOUT");
                }
            }
            case "mound" -> {
                number(surface, "x");
                number(surface, "z");
                if (number(surface, "radiusX") <= 0 || number(surface, "radiusZ") <= 0) {
                    throw new RuleViolation("INVALID_LAYOUT");
                }
            }
            default -> throw new RuleViolation("INVALID_LAYOUT");
        }
        if (area.has("obstacle")) {
            JsonNode box = area.path("obstacle");
            number(box, "x");
            number(box, "z");
            if (number(box, "width") <= 0 || number(box, "depth") <= 0) throw new RuleViolation("INVALID_LAYOUT");
        }
    }

    static boolean overlapsTop(JsonNode area, Vec3 point, double margin) {
        double minX = Math.max(area.path("minX").asDouble(), point.x() - margin);
        double maxX = Math.min(area.path("maxX").asDouble(), point.x() + margin);
        double minZ = Math.max(area.path("minZ").asDouble(), point.z() - margin);
        double maxZ = Math.min(area.path("maxZ").asDouble(), point.z() + margin);
        if (minX > maxX || minZ > maxZ) return false;
        JsonNode radial = area.path("radial");
        if (radial.isMissingNode()) return true;
        double x = radial.path("x").asDouble(), z = radial.path("z").asDouble();
        double nearX = Math.max(0, Math.max(minX - x, x - maxX)), nearZ = Math.max(0, Math.max(minZ - z, z - maxZ));
        double farX = Math.max(Math.abs(minX - x), Math.abs(maxX - x)), farZ = Math.max(Math.abs(minZ - z), Math.abs(maxZ - z));
        double outer = radial.path("outerRadius").asDouble(), inner = radial.path("innerRadius").asDouble(0);
        return nearX * nearX + nearZ * nearZ <= outer * outer && farX * farX + farZ * farZ >= inner * inner;
    }

    static double heightAt(JsonNode surface, Vec3 point) {
        if (surface.isMissingNode()) return 0;
        if ("mound".equals(surface.path("shape").asString())) {
            double dx = (point.x() - surface.path("x").asDouble()) / surface.path("radiusX").asDouble();
            double dz = (point.z() - surface.path("z").asDouble()) / surface.path("radiusZ").asDouble();
            double rise = Math.max(0, 1 - dx * dx - dz * dz);
            return surface.path("height").asDouble() * rise * rise;
        }
        if (point.z() < surface.path("minZ").asDouble()) return 0;
        if ("rect".equals(surface.path("shape").asString())) {
            return point.z() <= surface.path("maxZ").asDouble()
                    && point.x() >= surface.path("minX").asDouble() && point.x() <= surface.path("maxX").asDouble()
                    ? surface.path("height").asDouble() : 0;
        }
        double dx = (point.x() - surface.path("x").asDouble()) / surface.path("halfWidth").asDouble();
        double dz = Math.max(0, point.z() - surface.path("arcStartZ").asDouble()) / surface.path("radiusZ").asDouble();
        return dx * dx + dz * dz <= 1 ? surface.path("height").asDouble() : 0;
    }

    private static double number(JsonNode object, String key) {
        JsonNode value = object.path(key);
        if (!value.isNumber() || !Double.isFinite(value.asDouble())) throw new RuleViolation("INVALID_LAYOUT");
        return value.asDouble();
    }
}

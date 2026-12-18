package com.project.jarihana.realtime.layout;

import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.domain.Vec3;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;

@Component
public final class LayoutCatalog {
    private static final String STARTRACK_STAGE_SCREEN_ID = "startrack-stage-screen";

    public RoomLayout read(long revision, long catalogGeneration, JsonNode room, BlueprintRuntime blueprint,
            JsonNode furniture, JsonNode portableItems) {
        JsonNode geometry = blueprint.geometry();
        if (room.path("version").asInt() < 11) throw new RuleViolation("LAYOUT_UPGRADE_REQUIRED");
        Map<String, JsonNode> instances = new LinkedHashMap<>();
        for (JsonNode item : room.path("items")) {
            if (instances.putIfAbsent(item.path("id").asString(), item) != null) throw new RuleViolation("INVALID_LAYOUT");
        }
        for (JsonNode item : geometry.path("fixedItems")) {
            if ("startrackFloorSeat".equals(item.path("kind").asString())) {
                instances.put(item.path("id").asString(), item);
            }
        }
        Map<String, RoomAsset> assets = new LinkedHashMap<>();
        for (JsonNode item : instances.values()) {
            RoomAsset asset = asset(item, geometry, instances, furniture);
            assets.put(asset.id(), asset);
        }
        JsonNode building = geometry.path("building");
        String switchKind = "room-general-light-switch";
        RoomAsset light = asset(switchKind, switchKind, furniture.path(switchKind),
                new Vec3(-0.38, 0, building.path("maxZ").asDouble() - 0.2), 0, 1, 1, 1,
                false, 0, false, false);
        assets.put(light.id(), light);
        RoomAsset stageScreen = stageScreen(geometry);
        if (stageScreen != null) assets.put(stageScreen.id(), stageScreen);
        return new RoomLayout(revision, catalogGeneration, assets, geometry, blueprint.spawn(), portableItems);
    }

    private static RoomAsset stageScreen(JsonNode geometry) {
        if (!"startrack".equals(geometry.path("architectureStyle").asString())) return null;
        JsonNode camera = geometry.path("grandstandCamera");
        double floor = geometry.path("mezzanine").path("height").asDouble(Double.NaN);
        if (!Double.isFinite(floor)) return null;

        // The 13th-floor blueprint records the screen frame as a walk obstacle.
        // The grandstand camera is 0.55 m in front of the frame center on the X axis.
        double screenX = camera.path("x").asDouble(Double.NaN) + 0.55;
        double screenZ = camera.path("z").asDouble(Double.NaN);
        for (JsonNode area : geometry.path("facilityWalk")) {
            if (area.path("level").asInt() != 1) continue;
            double minX = area.path("minX").asDouble(Double.NaN), maxX = area.path("maxX").asDouble(Double.NaN);
            double minZ = area.path("minZ").asDouble(Double.NaN), maxZ = area.path("maxZ").asDouble(Double.NaN);
            double x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
            if (!(Math.abs(x - screenX) < 0.001 && Math.abs(z - screenZ) < 0.001 && maxX > minX && maxZ > minZ)) continue;
            double width = maxX - minX, depth = maxZ - minZ;
            return new RoomAsset(STARTRACK_STAGE_SCREEN_ID, STARTRACK_STAGE_SCREEN_ID, new Vec3(x, floor, z), 0,
                    1, 1, 1, width, depth, 0, Set.of("screenShare"), 0, List.of(), List.of(), List.of(), 0,
                    false, 0, 0, 0, 0, floor, false, 0, 0, new AssetFootprint(x, z, 0, width, depth, 0));
        }
        return null;
    }

    private RoomAsset asset(JsonNode item, JsonNode geometry, Map<String, JsonNode> instances, JsonNode furniture) {
        String kind = item.path("kind").asString();
        JsonNode definition = furniture.path(kind);
        if (definition.isMissingNode()) throw new RuleViolation("UNSUPPORTED_ASSET");
        JsonNode rules = definition.path("interaction");
        List<String> features = strings(rules.path("capabilities"));
        double elevation = elevation(item, geometry, instances, furniture, new HashSet<>());
        boolean useFloor = features.contains("surface") || features.contains("seatable");
        double interactionFloor = useFloor
                ? floorElevation(item, geometry, instances, furniture) : 0;
        if (features.contains("seatable") && definition.hasNonNull("walkableHeight")) {
            interactionFloor = elevation
                    + definition.path("walkableHeight").asDouble() * scale(item, "scaleY");
        }
        boolean seatOnWalkSurface = false;
        if (kind.equals("startrackFloorSeat")) {
            JsonNode anchor = geometry.path("seatAnchors").path(item.path("id").asString());
            interactionFloor = finiteSeatField(anchor, "floor");
            double surfaceY = finiteSeatField(anchor, "surfaceY");
            finiteSeatField(anchor, "yaw");
            if (surfaceY < interactionFloor || surfaceY - interactionFloor > 1.5) {
                throw new RuleViolation("INVALID_LAYOUT");
            }
            elevation = interactionFloor;
            seatOnWalkSurface = surfaceY == interactionFloor;
        }
        return asset(item.path("id").asString(), kind, definition,
                new Vec3(item.path("x").asDouble(), elevation, item.path("z").asDouble()),
                item.path("rotation").asDouble(), scale(item, "scaleX"), scale(item, "scaleY"), scale(item, "scaleZ"),
                !definition.hasNonNull("mount") && !underlay(definition), interactionFloor, seatOnWalkSurface, item.hasNonNull("parentId"));
    }

    private static double finiteSeatField(JsonNode anchor, String field) {
        JsonNode value = anchor.path(field);
        if (!value.isNumber() || !Double.isFinite(value.asDouble())) throw new RuleViolation("INVALID_LAYOUT");
        return value.asDouble();
    }

    private RoomAsset asset(String id, String kind, JsonNode definition, Vec3 position, double rotation,
            double scaleX, double scaleY, double scaleZ, boolean obstacle, double interactionFloor,
            boolean seatOnWalkSurface, boolean hasParent) {
        JsonNode surfaces = definition.path("surfaces");
        JsonNode rules = definition.path("interaction");
        double tabletopHeight = obstacle && !hasParent && "furniture".equals(definition.path("category").asString())
                ? rules.path("topHeight").asDouble(surfaces.size() == 1 ? surfaces.get(0).asDouble() : 0) : 0;
        int seatCount = rules.path("seatCount").asInt(0);
        List<Vec3> seatPositions = seatPositions(rules.path("seatPositions"), seatCount);
        return new RoomAsset(id, kind, position, rotation, scaleX, scaleY, scaleZ,
                definition.path("width").asDouble(), definition.path("depth").asDouble(), definition.path("height").asDouble(),
                Set.copyOf(strings(rules.path("capabilities"))), seatCount, seatPositions, strings(rules.path("storage").path("kinds")),
                strings(rules.path("producer").path("kinds")), rules.path("storage").path("capacity").asInt(0),
                obstacle, definition.path("walkableHeight").asDouble(0), maxStepHeight(definition), tabletopHeight,
                rules.path("surface").path("slots").asInt(0), interactionFloor, seatOnWalkSurface,
                rules.path("producer").path("durationMs").asLong(0), rules.path("cooldownMs").asLong(0),
                footprint(position.x(), position.z(), (int) rotation, scaleX, scaleZ, definition));
    }

    private static double maxStepHeight(JsonNode definition) {
        JsonNode field = definition.path("interaction").path("maxStepHeight");
        if (field.isMissingNode()) return 0;
        if (!field.isNumber() || !Double.isFinite(field.asDouble()) || field.asDouble() < 0 ||
                definition.path("walkableHeight").asDouble(0) <= 0) throw new RuleViolation("INVALID_LAYOUT");
        return field.asDouble();
    }

    private static List<Vec3> seatPositions(JsonNode positions, int seatCount) {
        if (positions.isMissingNode()) return List.of();
        if (!positions.isArray() || seatCount < 1 || positions.size() < seatCount || positions.size() > 64) {
            throw new RuleViolation("INVALID_LAYOUT");
        }
        List<Vec3> result = new ArrayList<>();
        for (JsonNode seat : positions) {
            if (!seat.isArray() || seat.size() != 2 || !seat.get(0).isNumber() || !seat.get(1).isNumber()) {
                throw new RuleViolation("INVALID_LAYOUT");
            }
            double x = seat.get(0).asDouble(), z = seat.get(1).asDouble();
            if (!Double.isFinite(x) || !Double.isFinite(z)) throw new RuleViolation("INVALID_LAYOUT");
            result.add(new Vec3(x, 0, z));
        }
        return result;
    }

    private double elevation(JsonNode item, JsonNode geometry, Map<String, JsonNode> instances, JsonNode furniture, Set<String> visited) {
        if (!visited.add(item.path("id").asString())) throw new RuleViolation("INVALID_LAYOUT");
        JsonNode parent = instances.get(item.path("parentId").asString(""));
        if (parent != null) {
            JsonNode surfaces = furniture.path(parent.path("kind").asString()).path("surfaces");
            int index = item.path("surfaceIndex").asInt(0);
            if (index < 0 || index >= surfaces.size()) throw new RuleViolation("INVALID_LAYOUT");
            return elevation(parent, geometry, instances, furniture, visited) + surfaces.get(index).asDouble() * scale(parent, "scaleY");
        }
        return floorElevation(item, geometry, instances, furniture) + item.path("elevation").asDouble(0);
    }

    private double floorElevation(JsonNode item, JsonNode geometry, Map<String, JsonNode> instances, JsonNode furniture) {
        double base = item.path("level").asInt(0) == 1 ? geometry.path("mezzanine").path("height").asDouble()
                : geometry.path("groundElevation").asDouble(0);
        return base + supportHeight(item, instances, furniture);
    }

    private double supportHeight(JsonNode item, Map<String, JsonNode> instances, JsonNode furniture) {
        JsonNode ownDefinition = furniture.path(item.path("kind").asString());
        if (underlay(ownDefinition) || ownDefinition.hasNonNull("mount") ||
                ownDefinition.path("connectedSurface").asBoolean()) return 0;
        AssetFootprint own = footprint(item, ownDefinition);
        double support = 0;
        for (JsonNode platform : instances.values()) {
            if (platform == item || item.path("level").asInt() != platform.path("level").asInt()) continue;
            JsonNode definition = furniture.path(platform.path("kind").asString());
            double height = definition.path("walkableHeight").asDouble(0);
            if (height <= 0) continue;
            if (footprint(platform, definition).contains(own)) {
                support = Math.max(support, height * scale(platform, "scaleY"));
            }
        }
        return support;
    }

    private static AssetFootprint footprint(JsonNode item, JsonNode definition) {
        return footprint(item.path("x").asDouble(), item.path("z").asDouble(), item.path("rotation").asInt(),
                scale(item, "scaleX"), scale(item, "scaleZ"), definition);
    }

    private static AssetFootprint footprint(double x, double z, int rotation, double scaleX, double scaleZ, JsonNode definition) {
        double depth = definition.path("depth").asDouble();
        double rise = definition.path("curveRise").asDouble(0);
        if (definition.has("curveRise") && (!definition.get("curveRise").isNumber() || !Double.isFinite(rise) || Math.abs(rise) >= depth)) {
            throw new RuleViolation("INVALID_LAYOUT");
        }
        double centerX = definition.path("curveCenterX").asDouble(0);
        if (definition.has("curveCenterX") && (!definition.get("curveCenterX").isNumber() || !Double.isFinite(centerX) || (rise == 0 && centerX != 0))) {
            throw new RuleViolation("INVALID_LAYOUT");
        }
        var shape = new AssetFootprint(x, z, rotation, definition.path("width").asDouble() * scaleX,
                depth * scaleZ, rise * scaleZ, centerX * scaleX, definition.path("interaction").path("roundTop").asBoolean(false));
        if (rise != 0 && !(shape.halfStrip() > 0)) throw new RuleViolation("INVALID_LAYOUT");
        return shape;
    }

    private static boolean underlay(JsonNode definition) {
        return definition.path("underlay").asBoolean(false) || definition.hasNonNull("walkableHeight");
    }

    private static double scale(JsonNode item, String field) {
        double value = item.path(field).asDouble(1);
        if (!Double.isFinite(value) || value <= 0 || value > 10) throw new RuleViolation("INVALID_LAYOUT");
        return value;
    }

    private static List<String> strings(JsonNode values) {
        List<String> result = new ArrayList<>();
        for (JsonNode value : values) result.add(value.asString());
        return result;
    }
}

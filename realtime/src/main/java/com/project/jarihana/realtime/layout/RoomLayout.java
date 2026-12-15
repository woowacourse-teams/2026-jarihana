package com.project.jarihana.realtime.layout;

import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.domain.Vec3;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.JsonNode;

public final class RoomLayout {
    private final long revision;
    private final long catalogGeneration;
    private final Map<String, RoomAsset> assets;
    private final JsonNode geometry;
    private final Vec3 arrival;
    private final JsonNode itemRules;
    private final FacilityCollisionGrid facilityGrid;

    public RoomLayout(long revision, long catalogGeneration, Map<String, RoomAsset> assets, JsonNode geometry, Vec3 arrival,
            JsonNode itemRules) {
        this.revision = revision;
        this.catalogGeneration = catalogGeneration;
        this.assets = Map.copyOf(assets);
        this.geometry = geometry;
        this.arrival = arrival;
        this.itemRules = itemRules;
        this.facilityGrid = new FacilityCollisionGrid(geometry.path("facilityWalk"));
    }

    public long revision() { return revision; }
    public long catalogGeneration() { return catalogGeneration; }
    public Map<String, RoomAsset> assets() { return assets; }
    public JsonNode geometry() { return geometry; }
    public Vec3 arrival() { return arrival; }
    public JsonNode itemRules() { return itemRules; }

    public boolean itemCapability(String kind, String capability) { return itemRules.path(kind).path(capability).asBoolean(false); }
    public String emptyKind(String kind) {
        String empty = itemRules.path(kind).path("emptyKind").asString(null);
        return empty != null && itemCapability(empty, "portable") ? empty : null;
    }

    public boolean canDrink(String kind) {
        return kind.equals("cup") || itemCapability(kind, "consumable") && itemRules.path(kind).hasNonNull("emptyKind");
    }

    public RoomAsset asset(String id, String capability) {
        RoomAsset asset = assets.get(id);
        if (asset == null) throw new RuleViolation("ASSET_NOT_FOUND");
        if (!asset.has(capability)) throw new RuleViolation("UNSUPPORTED_ACTION");
        return asset;
    }

    public double floorAt(Vec3 point) {
        double ground = geometry.path("groundElevation").asDouble(0);
        JsonNode stairs = geometry.path("stairs"), mezzanine = geometry.path("mezzanine");
        if (inside(stairs, point.x(), point.z())) {
            double progress = (point.z() - stairs.path("minZ").asDouble()) /
                    (stairs.path("maxZ").asDouble() - stairs.path("minZ").asDouble());
            return ground + ("maxZ".equals(stairs.path("ascendingToward").asString()) ? progress : 1 - progress)
                    * stairs.path("height").asDouble();
        }
        boolean upper = inside(mezzanine, point.x(), point.z()) && point.y() >= mezzanine.path("height").asDouble() - 0.2;
        double base = upper ? mezzanine.path("height").asDouble() : ground;
        double platform = 0;
        for (JsonNode area : facilityGrid.surfaces()) {
            if (area.path("level").asInt(0) != (upper ? 1 : 0)) continue;
            double topHeight = area.path("topHeight").asDouble(0);
            if (topHeight > 0) {
                double top = base + topHeight;
                if (point.y() >= top - 0.000001 && FacilityWalkSurface.overlapsTop(area, point, tabletopMargin(point, top))) {
                    platform = Math.max(platform, topHeight);
                }
            } else {
                platform = Math.max(platform, FacilityWalkSurface.heightAt(area.path("walkSurface"), point));
            }
        }
        for (RoomAsset asset : assets.values()) {
            double height = 0;
            double margin = 0;
            if (asset.platformHeight() > 0 && Math.abs(asset.position().y() - base) <= 0.1) {
                height = asset.platformHeight() * asset.scaleY();
            } else if (asset.tabletopHeight() > 0 && point.y() >= asset.tabletopY() - 0.000001) {
                height = asset.tabletopY() - base;
                margin = tabletopMargin(point, asset.tabletopY());
            }
            if (height > platform && asset.footprint().intersects(point, margin)) platform = height;
        }
        return base + platform;
    }

    private static double tabletopMargin(Vec3 point, double top) {
        return Math.abs(point.y() - top) <= 0.000001 ? FacilityCollisionGrid.COLLISION_MARGIN : 0;
    }

    public boolean valid(Vec3 point, boolean jumping) {
        double floor = floorAt(point);
        if (point.y() < floor - 0.05 || point.y() > floor + (jumping ? 1.2 : 0.05)) return false;
        Vec3 ground = new Vec3(point.x(), floor, point.z());
        return insideStructure(ground, floor, point.y()) &&
                assets.values().stream().noneMatch(asset -> asset.blocks(asset.tabletopHeight() > 0 ? point : ground));
    }

    public boolean permitsSnowball(Vec3 point, double floor, double radius) {
        if (!insideStructure(point, floor, point.y())) return false;
        for (RoomAsset asset : assets.values()) {
            if (asset.obstacle() && point.y() + radius >= asset.position().y() &&
                    point.y() - radius <= asset.position().y() + asset.height() * asset.scaleY() &&
                    asset.footprint().intersects(point, radius)) return false;
        }
        return true;
    }

    private boolean insideStructure(Vec3 point, double floor, double feet) {
        JsonNode mezzanine = geometry.path("mezzanine");
        boolean elevated = !mezzanine.isMissingNode() && (floor >= mezzanine.path("height").asDouble() - 0.2 ||
                inside(geometry.path("stairs"), point.x(), point.z()));
        List<JsonNode> areas = new ArrayList<>();
        if (elevated) {
            areas.add(mezzanine);
        } else if (geometry.has("groundWalkAreas")) {
            geometry.path("groundWalkAreas").forEach(areas::add);
        } else {
            areas.add(geometry.path("building"));
            for (JsonNode area : geometry.path("exterior")) areas.add(area);
            if (areas.size() == 1) areas.add(geometry.hasNonNull("terrace") ? geometry.path("terrace") : geometry.path("entrance"));
        }
        if (elevated || geometry.has("groundWalkAreas")) {
            var stairs = geometry.path("stairs").deepCopy();
            if (stairs instanceof tools.jackson.databind.node.ObjectNode bounds) {
                if ("maxZ".equals(bounds.path("ascendingToward").asString())) {
                    bounds.put("minZ", bounds.path("minZ").asDouble() - 0.3);
                } else {
                    bounds.put("maxZ", bounds.path("maxZ").asDouble() + 0.3);
                }
            }
            areas.add(stairs);
        }
        for (double dx : new double[]{-0.3, 0.3}) {
            for (double dz : new double[]{-0.3, 0.3}) {
                if (areas.stream().noneMatch(area -> inside(area, point.x() + dx, point.z() + dz))) return false;
            }
        }
        for (String kind : List.of("walls", "pillars", "stairRails")) {
            for (JsonNode wall : geometry.path(kind)) if (overlaps(wall, point)) return false;
        }
        if (floor >= mezzanine.path("height").asDouble(Double.MAX_VALUE) - 0.2) {
            for (JsonNode rail : geometry.path("railings")) if (overlaps(rail, point)) return false;
        }
        if (!elevated) {
            for (JsonNode obstacle : geometry.path("groundObstacles")) if (overlapsArea(obstacle, point)) return false;
            for (JsonNode fixture : geometry.path("terrace").path("fixtures")) if (overlaps(fixture, point)) return false;
        }
        boolean upperFloor = floor >= mezzanine.path("height").asDouble(Double.MAX_VALUE) - 0.2;
        double ground = geometry.path("groundElevation").asDouble(0);
        double base = upperFloor ? mezzanine.path("height").asDouble() : ground;
        boolean aboveGround = elevated && floor - ground >= 2.5;
        if (blockedByFacility(facilityGrid.near(point), point, upperFloor, aboveGround, base, feet)
                || blockedByFacility(facilityGrid.unindexed(), point, upperFloor, aboveGround, base, feet)) return false;
        for (JsonNode rail : geometry.path("handrails")) {
            var points = rail.path("points");
            for (int index = 1; index < points.size(); index++) {
                if (intersectsHandrail(point, points.get(index - 1), points.get(index))) return false;
            }
        }
        return true;
    }

    private static boolean blockedByFacility(List<JsonNode> candidates, Vec3 point, boolean upperFloor, boolean aboveGround, double base, double feet) {
        for (JsonNode area : candidates) {
            if (area.path("level").asInt(0) == 1 ? !upperFloor : aboveGround) continue;
            if (area.has("topHeight")) {
                if (feet < base + area.path("topHeight").asDouble() - 0.000001 &&
                        FacilityWalkSurface.overlapsTop(area, point, FacilityCollisionGrid.COLLISION_MARGIN)) return true;
                continue;
            }
            if (area.has("walkSurface") ? overlaps(area.path("obstacle"), point) : overlapsArea(area, point)) return true;
        }
        return false;
    }

    public Vec3 safe(Vec3 preferred) {
        Vec3 ground = new Vec3(preferred.x(), floorAt(preferred), preferred.z());
        if (valid(ground, false)) return ground;
        for (double radius = 0.5; radius <= 4; radius += 0.5) {
            for (int direction = 0; direction < 16; direction++) {
                double angle = direction * Math.PI / 8;
                Vec3 candidate = new Vec3(preferred.x() + Math.cos(angle) * radius, preferred.y(), preferred.z() + Math.sin(angle) * radius);
                candidate = new Vec3(candidate.x(), floorAt(candidate), candidate.z());
                if (valid(candidate, false)) return candidate;
            }
        }
        for (int z = 0; z <= 30; z++) {
            for (int x = -10; x <= 10; x++) {
                Vec3 candidate = new Vec3(arrival.x() + x, arrival.y(), geometry.path("building").path("maxZ").asDouble() + z * 0.5);
                candidate = new Vec3(candidate.x(), floorAt(candidate), candidate.z());
                if (valid(candidate, false)) return candidate;
            }
        }
        throw new RuleViolation("NO_SAFE_POSITION");
    }

    public Vec3 spawn() { return safe(arrival); }

    public Vec3 spawn(List<Vec3> occupied) {
        Vec3 origin = spawn();
        if (occupied.stream().noneMatch(point -> point.distance(origin) < 0.85)) return origin;
        for (double radius = 0.9; radius <= 6; radius += 0.9) {
            for (int direction = 0; direction < 16; direction++) {
                double angle = direction * Math.PI / 8;
                Vec3 candidate = new Vec3(origin.x() + Math.cos(angle) * radius, origin.y(), origin.z() + Math.sin(angle) * radius);
                Vec3 ground = new Vec3(candidate.x(), floorAt(candidate), candidate.z());
                if (valid(ground, false) && occupied.stream().noneMatch(point -> point.distance(ground) < 0.85)) return ground;
            }
        }
        return origin;
    }

    public boolean pathAllowed(Vec3 from, Vec3 to, boolean jumping) {
        return pathAllowed(from, to, jumping, floorAt(from));
    }

    public boolean pathAllowed(Vec3 from, Vec3 to, boolean jumping, double lowestFloor) {
        int steps = Math.max(1, (int) Math.ceil(Math.hypot(to.x() - from.x(), to.z() - from.z()) / 0.15));
        Vec3 previous = new Vec3(from.x(), floorAt(from), from.z());
        for (int step = 1; step <= steps; step++) {
            double ratio = (double) step / steps;
            Vec3 sample = new Vec3(from.x() + (to.x() - from.x()) * ratio, previous.y(), from.z() + (to.z() - from.z()) * ratio);
            double ground = floorAt(sample);
            Vec3 point = new Vec3(sample.x(), ground, sample.z());
            double rise = ground - previous.y();
            if (Math.abs(rise) > 0.4) {
                if (rise > 0 && !jumping) return false;
                double requiredStep = rise > 0 ? Math.max(rise, ground - lowestFloor) : -rise;
                if (!supportsStep(rise > 0 ? point : previous, requiredStep)) return false;
            }
            if (!valid(point, false)) return false;
            lowestFloor = Math.min(lowestFloor, ground);
            previous = point;
        }
        return valid(to, jumping) && Math.abs(floorAt(to) - floorAt(previous)) < 0.4;
    }

    private boolean supportsStep(Vec3 ground, double requiredStep) {
        JsonNode mezzanine = geometry.path("mezzanine");
        double upperHeight = mezzanine.path("height").asDouble();
        boolean upper = inside(mezzanine, ground.x(), ground.z()) && ground.y() >= upperHeight - 0.2;
        double base = upper ? upperHeight : geometry.path("groundElevation").asDouble(0);
        for (JsonNode area : facilityGrid.surfaces()) {
            JsonNode surface = area.path("walkSurface");
            if (area.path("level").asInt(0) != (upper ? 1 : 0)
                    || surface.path("maxStepHeight").asDouble(0) + 0.000001 < requiredStep) continue;
            double height = FacilityWalkSurface.heightAt(surface, ground);
            if (height > 0 && Math.abs(base + height - ground.y()) <= 0.000001) return true;
        }
        for (RoomAsset asset : assets.values()) {
            if (asset.maxStepHeight() + 0.000001 < requiredStep) continue;
            double top = asset.position().y() + asset.platformHeight() * asset.scaleY();
            if (Math.abs(top - ground.y()) <= 0.000001 && asset.footprint().intersects(ground, 0)) return true;
        }
        return false;
    }

    private static boolean intersectsHandrail(Vec3 actor, JsonNode start, JsonNode end) {
        double x = start.get(0).asDouble(), y = start.get(1).asDouble(), z = start.get(2).asDouble();
        double dx = end.get(0).asDouble() - x, dz = end.get(2).asDouble() - z;
        double lengthSquared = dx * dx + dz * dz;
        double t = lengthSquared == 0 ? 0 : Math.clamp(((actor.x() - x) * dx + (actor.z() - z) * dz) / lengthSquared, 0, 1);
        double base = y + t * (end.get(1).asDouble() - y);
        double offsetX = actor.x() - x - t * dx, offsetZ = actor.z() - z - t * dz;
        return actor.y() + 1.7 > base + 0.05 && actor.y() < base + 1.02
                && offsetX * offsetX + offsetZ * offsetZ < 0.335 * 0.335;
    }

    private static boolean inside(JsonNode bounds, double x, double z) {
        return bounds.has("minX") && x >= bounds.path("minX").asDouble() && x <= bounds.path("maxX").asDouble() &&
                z >= bounds.path("minZ").asDouble() && z <= bounds.path("maxZ").asDouble();
    }

    private static boolean overlaps(JsonNode box, Vec3 point) {
        return Math.abs(point.x() - box.path("x").asDouble()) < box.path("width").asDouble() / 2 + FacilityCollisionGrid.COLLISION_MARGIN &&
                Math.abs(point.z() - box.path("z").asDouble()) < box.path("depth").asDouble() / 2 + FacilityCollisionGrid.COLLISION_MARGIN;
    }

    private static boolean overlapsArea(JsonNode area, Vec3 point) {
        return point.x() + FacilityCollisionGrid.COLLISION_MARGIN > area.path("minX").asDouble() && point.x() - FacilityCollisionGrid.COLLISION_MARGIN < area.path("maxX").asDouble() &&
                point.z() + FacilityCollisionGrid.COLLISION_MARGIN > area.path("minZ").asDouble() && point.z() - FacilityCollisionGrid.COLLISION_MARGIN < area.path("maxZ").asDouble();
    }
}

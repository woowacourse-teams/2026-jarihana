package com.project.jarihana.realtime.layout;

import com.project.jarihana.realtime.room.domain.Vec3;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.JsonNode;

final class FacilityCollisionGrid {
    static final double COLLISION_MARGIN = 0.3;
    private static final int CELL_SIZE = 4;
    private static final int MAX_CELLS_PER_AXIS = 16;

    private final List<JsonNode> surfaces;
    private final List<JsonNode> unindexed;
    private final Map<Cell, List<JsonNode>> cells;

    private record Cell(long x, long z) {}

    FacilityCollisionGrid(JsonNode facilities) {
        var floorSurfaces = new ArrayList<JsonNode>();
        var overflow = new ArrayList<JsonNode>();
        var buckets = new HashMap<Cell, List<JsonNode>>();
        for (JsonNode area : facilities) {
            FacilityWalkSurface.validate(area);
            boolean surface = area.has("walkSurface");
            if (surface || area.has("topHeight")) floorSurfaces.add(area);
            if (surface && !area.has("obstacle")) continue;

            JsonNode box = surface ? area.path("obstacle") : area;
            double x = box.path("x").asDouble();
            double z = box.path("z").asDouble();
            double halfWidth = box.path("width").asDouble() / 2 + COLLISION_MARGIN;
            double halfDepth = box.path("depth").asDouble() / 2 + COLLISION_MARGIN;
            double minX = surface ? x - halfWidth : box.path("minX").asDouble(Double.NaN) - COLLISION_MARGIN;
            double maxX = surface ? x + halfWidth : box.path("maxX").asDouble(Double.NaN) + COLLISION_MARGIN;
            double minZ = surface ? z - halfDepth : box.path("minZ").asDouble(Double.NaN) - COLLISION_MARGIN;
            double maxZ = surface ? z + halfDepth : box.path("maxZ").asDouble(Double.NaN) + COLLISION_MARGIN;
            if (!canIndex(minX, maxX) || !canIndex(minZ, maxZ)) {
                overflow.add(area);
                continue;
            }
            // Include cells touching the margin. The original predicate decides exact edge contact.
            for (long i = cell(Math.nextDown(minX)); i <= cell(Math.nextUp(maxX)); i++) {
                for (long j = cell(Math.nextDown(minZ)); j <= cell(Math.nextUp(maxZ)); j++) {
                    buckets.computeIfAbsent(new Cell(i, j), ignored -> new ArrayList<>()).add(area);
                }
            }
        }
        buckets.replaceAll((cell, candidates) -> List.copyOf(candidates));
        surfaces = List.copyOf(floorSurfaces);
        unindexed = List.copyOf(overflow);
        cells = Map.copyOf(buckets);
    }

    List<JsonNode> surfaces() { return surfaces; }

    List<JsonNode> near(Vec3 point) {
        return cells.getOrDefault(new Cell(cell(point.x()), cell(point.z())), List.of());
    }

    List<JsonNode> unindexed() { return unindexed; }

    private static long cell(double value) { return (long) Math.floor(value / CELL_SIZE); }

    private static boolean canIndex(double min, double max) {
        return min <= max && Math.abs(min) < 0x1p53 && Math.abs(max) < 0x1p53
                && cell(max) - cell(min) < MAX_CELLS_PER_AXIS;
    }
}

package com.project.jarihana.realtime.layout;

import com.project.jarihana.realtime.room.domain.Vec3;
import java.util.List;
import java.util.Set;

public record RoomAsset(String id, String kind, Vec3 position, double rotation, double scaleX, double scaleY,
        double scaleZ, double width, double depth, double height, Set<String> capabilities,
        int seatCount, List<Vec3> seatPositions, List<String> supplies, List<String> products, int storageCapacity,
        boolean obstacle, double platformHeight, double maxStepHeight, double tabletopHeight, int surfaceSlots,
        double interactionFloor, boolean seatOnWalkSurface,
        long productionMs, long cooldownMs, AssetFootprint footprint) {
    // The Startrack grandstand rises 0.84 per row. Allow sitting from the row below.
    private static final double WALK_SURFACE_SEAT_REACH_BELOW = 0.85;

    public RoomAsset {
        capabilities = Set.copyOf(capabilities);
        seatPositions = List.copyOf(seatPositions);
        supplies = List.copyOf(supplies);
        products = List.copyOf(products);
    }

    public boolean has(String capability) { return capabilities.contains(capability); }

    public boolean samePlacement(RoomAsset other) {
        return kind.equals(other.kind) && position.equals(other.position) && rotation == other.rotation &&
                scaleX == other.scaleX && scaleY == other.scaleY && scaleZ == other.scaleZ;
    }

    public Vec3 world(Vec3 local) {
        double angle = rotation * Math.PI / 2;
        return new Vec3(position.x() + local.x() * scaleX * Math.cos(angle) + local.z() * scaleZ * Math.sin(angle),
                position.y() + local.y() * scaleY,
                position.z() - local.x() * scaleX * Math.sin(angle) + local.z() * scaleZ * Math.cos(angle));
    }

    public Vec3 local(Vec3 point) {
        double angle = rotation * Math.PI / 2;
        double x = point.x() - position.x(), z = point.z() - position.z();
        return new Vec3((x * Math.cos(angle) - z * Math.sin(angle)) / scaleX,
                (point.y() - position.y()) / scaleY,
                (x * Math.sin(angle) + z * Math.cos(angle)) / scaleZ);
    }

    public boolean seatReachable(Vec3 point, int slot) {
        boolean atLowPlatform = platformHeight > 0 && platformHeight * scaleY <= 0.5
                && Math.abs(point.y() - position.y()) <= 0.01;
        double heightDifference = interactionFloor - point.y();
        boolean belowWalkSurfaceSeat = seatOnWalkSurface && heightDifference > 0
                && heightDifference <= WALK_SURFACE_SEAT_REACH_BELOW;
        if (slot < 0 || slot >= seatCount || (!atLowPlatform && !belowWalkSurfaceSeat && Math.abs(heightDifference) > 0.4)) return false;
        if (seatPositions.isEmpty()) return withinReach(point);
        Vec3 seat = world(seatPositions.get(slot));
        return Math.hypot(seat.x() - point.x(), seat.z() - point.z()) <= 2.2;
    }

    public boolean reachable(Vec3 point) {
        return withinReach(point) && Math.abs(point.y() - position.y()) <= 2;
    }

    public boolean surfaceReachable(Vec3 point) {
        return withinReach(point) && Math.abs(point.y() - interactionFloor) <= 1.2;
    }

    private boolean withinReach(Vec3 point) {
        Vec3 local = local(point);
        double dx = Math.max(0, Math.abs(local.x()) * scaleX - width * scaleX / 2);
        double dz = Math.max(0, Math.abs(local.z()) * scaleZ - depth * scaleZ / 2);
        return Math.hypot(dx, dz) <= 2.3;
    }

    public double tabletopY() { return position.y() + tabletopHeight * scaleY; }

    public boolean blocks(Vec3 point) {
        if (!obstacle || platformHeight > 0) return false;
        double top = tabletopHeight > 0 ? tabletopY() - 0.000001 : position.y() + height * scaleY - 0.05;
        if (footprint.round() || footprint.rise() != 0) {
            return point.y() + 1.7 > position.y() + 0.05 && point.y() < top
                    && footprint.intersects(point, 0.3);
        }
        Vec3 local = local(point);
        return point.y() + 1.7 > position.y() + 0.05 && point.y() < top &&
                Math.abs(local.x()) < width / 2 + 0.3 / scaleX &&
                Math.abs(local.z()) < depth / 2 + 0.3 / scaleZ;
    }
}

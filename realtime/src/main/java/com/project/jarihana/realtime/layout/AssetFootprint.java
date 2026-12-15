package com.project.jarihana.realtime.layout;

import com.project.jarihana.realtime.room.domain.Vec3;

/** A rectangle, ellipse, or parabolic strip, expressed in metres after scaling. */
public record AssetFootprint(double x, double z, int turns, double width, double depth, double rise, double centerX,
                             boolean round) {
    private static final double EPSILON = 1e-9;

    public AssetFootprint(double x, double z, int turns, double width, double depth, double rise) {
        this(x, z, turns, width, depth, rise, 0);
    }

    public AssetFootprint(double x, double z, int turns, double width, double depth, double rise, double centerX) {
        this(x, z, turns, width, depth, rise, centerX, false);
    }

    boolean intersects(Vec3 point, double radius) {
        double px = localX(point.x() - x, point.z() - z);
        double pz = localZ(point.x() - x, point.z() - z);
        if (round) {
            double dx = 2 * Math.max(0, Math.abs(px) - radius) / width;
            double dz = 2 * Math.max(0, Math.abs(pz) - radius) / depth;
            return dx * dx + dz * dz <= 1;
        }
        if (Math.abs(px) > width / 2 + radius + EPSILON || (radius > 0 && Math.abs(px) >= width / 2 + radius)) return false;
        if (radius == 0) return Math.abs(pz - center(px)) <= halfStrip() + EPSILON;
        if (rise == 0) return Math.abs(pz) < depth / 2 + radius - EPSILON;
        double left = Math.clamp(px - radius, -width / 2, width / 2);
        double right = Math.clamp(px + radius, -width / 2, width / 2);
        double low = lowCenter(left, right) - halfStrip() - radius, high = highCenter(left, right) + halfStrip() + radius;
        return pz > low + EPSILON && pz < high - EPSILON;
    }

    boolean contains(AssetFootprint inner) {
        double cx = localX(inner.x - x, inner.z - z), cz = localZ(inner.x - x, inner.z - z);
        int relative = Math.floorMod(inner.turns - turns, 4);
        if (relative % 2 == 0) {
            int sign = relative == 0 ? 1 : -1;
            return containsParallel(cx, inner.width, inner.halfStrip(), cx + sign * inner.centerX,
                    cz + sign * inner.center(inner.centerX), sign * inner.coefficient());
        }
        if (inner.rise == 0) return containsParallel(cx, inner.depth, inner.width / 2, cx, cz, 0);
        if (rise == 0) return Math.abs(cx) + inner.depth / 2 <= width / 2 + EPSILON
                && Math.abs(cz) + inner.width / 2 <= depth / 2 + EPSILON;
        int sign = relative == 1 ? 1 : -1;
        for (int i = 0; i < 32; i++) {
            double from = inner.width * (i / 32.0 - 0.5), to = inner.width * ((i + 1) / 32.0 - 0.5);
            double low = inner.lowCenter(from, to), high = inner.highCenter(from, to);
            double midX = cx + sign * (low + high) / 2, midZ = cz - sign * (from + to) / 2;
            if (!containsParallel(midX, high - low + inner.halfStrip() * 2, (to - from) / 2, midX, midZ, 0)) return false;
        }
        return true;
    }

    // The furthest separation of two quadratic centerlines is at an endpoint or their difference's vertex.
    private boolean containsParallel(double mid, double span, double half, double vertex, double base, double innerCoefficient) {
        if (Math.abs(mid) + span / 2 > width / 2 + EPSILON) return false;
        double a = innerCoefficient - coefficient();
        double b = -2 * (innerCoefficient * vertex - coefficient() * centerX);
        double c = innerCoefficient * vertex * vertex + base - center(0);
        double left = mid - span / 2, right = mid + span / 2;
        double max = Math.max(Math.abs((a * left + b) * left + c), Math.abs((a * right + b) * right + c));
        if (a != 0) {
            double extremum = -b / (2 * a);
            if (extremum > left && extremum < right) max = Math.max(max, Math.abs((a * extremum + b) * extremum + c));
        }
        return max + half <= halfStrip() + EPSILON;
    }

    private double coefficient() { return rise == 0 ? 0 : 4 * rise / (width * width); }

    double halfStrip() {
        if (rise == 0) return depth / 2;
        double offset = Math.abs(centerX) / (width / 2);
        double range = Math.abs(rise) * (offset >= 1 ? 4 * offset : (1 + offset) * (1 + offset));
        return (depth - range) / 2;
    }

    private double center(double px) {
        if (rise == 0) return 0;
        double half = width / 2;
        // A cropped piece can have both ends on one side of its parent parabola.
        if (Math.abs(centerX) >= half) return coefficient() * (px * (px - 2 * centerX) - half * half);
        double far = Math.abs(centerX) + half, dx = px - centerX;
        return coefficient() * (dx * dx - far * far / 2);
    }

    private double lowCenter(double left, double right) {
        return Math.min(Math.min(center(left), center(right)), center(Math.clamp(centerX, left, right)));
    }

    private double highCenter(double left, double right) {
        return Math.max(Math.max(center(left), center(right)), center(Math.clamp(centerX, left, right)));
    }

    private double localX(double dx, double dz) {
        return switch (Math.floorMod(turns, 4)) { case 1 -> -dz; case 2 -> -dx; case 3 -> dz; default -> dx; };
    }
    private double localZ(double dx, double dz) {
        return switch (Math.floorMod(turns, 4)) { case 1 -> dx; case 2 -> -dz; case 3 -> -dx; default -> dz; };
    }
}

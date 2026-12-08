package com.project.jarihana.realtime.room.domain;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.project.jarihana.realtime.layout.RoomLayout;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Predicate;

public final class RoomPlay {
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Event(String id, String kind, String actorId, long at, Vec3 position, Vec3 velocity, String targetId) {}

    private record Snowball(Event launch, double floor) {
        Vec3 position(long at) {
            return launch.position().thrownAt(launch.velocity(), (at - launch.at()) / 1000.0);
        }

        Event end(long at, Vec3 point, String targetId) {
            return new Event(launch.id(), "SNOWBALL_END", launch.actorId(), at, point, null, targetId);
        }
    }

    private static final long PUNCH_DURATION_MS = 450;
    private static final long THROW_DURATION_MS = 480;
    private static final long LIFETIME_MS = 1600;
    private static final long MAX_FLIGHTS_PER_MEMBER = Math.ceilDiv(LIFETIME_MS, THROW_DURATION_MS);
    private static final double THROW_SPEED = 14.5;
    private static final double SNOWBALL_RADIUS = 0.12;
    // At maximum horizontal speed each section covers less than the layout's 15 cm path resolution.
    private static final long SWEEP_STEP_MS = 10;
    private static final double PUNCH_REACH = 1.5;
    private static final double TORSO_HEIGHT = 1.0;
    private static final double FLOOR_TOLERANCE = 0.55;
    private static final double AVATAR_RADIUS = 0.47;
    private static final double AVATAR_HALF_HEIGHT = 1.0;
    private final Map<String, Long> nextActionAt = new HashMap<>();
    private final List<Snowball> flying = new ArrayList<>();
    private long lastTick;

    public static boolean supports(String action) {
        return action.equals("PUNCH") || action.equals("THROW_SNOWBALL");
    }

    Event start(String action, double aimPitch, ParticipantState actor, Collection<ParticipantState> people, RoomLayout layout,
            Predicate<String> connected, long now) {
        if (actor.seat() != null) throw new RuleViolation("SEATED");
        if (actor.heldItemId() != null) throw new RuleViolation("HANDS_FULL");
        if (now < nextActionAt.getOrDefault(actor.memberId(), Long.MIN_VALUE)) throw new RuleViolation("COOLDOWN");

        String id = UUID.randomUUID().toString();
        Vec3 forward = new Vec3(Math.sin(actor.yaw()), 0, -Math.cos(actor.yaw()));
        Event event;
        boolean punch = action.equals("PUNCH");
        if (punch) {
            ParticipantState target = punchTarget(actor, forward, people, layout, connected);
            Vec3 end = target == null ? actor.position().add(forward.scale(PUNCH_REACH)) : target.position();
            event = new Event(id, "PUNCH", actor.memberId(), now, end.add(new Vec3(0, TORSO_HEIGHT, 0)), null,
                    target == null ? null : target.memberId());
        } else {
            if (flying.size() >= MAX_FLIGHTS_PER_MEMBER * people.size()) throw new RuleViolation("BUSY");
            double elevation = Math.clamp(Math.toRadians(22) + 0.65 * aimPitch, Math.toRadians(-12), Math.toRadians(42));
            double horizontal = THROW_SPEED * Math.cos(elevation);
            Vec3 velocity = new Vec3(forward.x() * horizontal, THROW_SPEED * Math.sin(elevation), forward.z() * horizontal);
            event = new Event(id, "SNOWBALL_THROW", actor.memberId(), now, actor.position().add(new Vec3(0, 1.05, 0)), velocity, null);
            flying.add(new Snowball(event, layout.floorAt(actor.position())));
        }
        nextActionAt.put(actor.memberId(), now + (punch ? PUNCH_DURATION_MS : THROW_DURATION_MS));
        return event;
    }

    private ParticipantState punchTarget(ParticipantState actor, Vec3 forward, Collection<ParticipantState> people,
            RoomLayout layout, Predicate<String> connected) {
        Vec3 from = actor.position();
        double floor = layout.floorAt(from);
        double nearest = Double.POSITIVE_INFINITY;
        ParticipantState hit = null;
        for (var other : people) {
            if (!targetable(actor.memberId(), other, connected)) continue;
            Vec3 to = other.position();
            double dx = to.x() - from.x(), dz = to.z() - from.z();
            double distance = Math.hypot(dx, dz);
            if (distance > PUNCH_REACH || distance >= nearest || dx * forward.x() + dz * forward.z() < distance * Math.cos(Math.PI / 4)) continue;
            double otherFloor = layout.floorAt(to);
            if (Math.abs(floor - otherFloor) > FLOOR_TOLERANCE || Math.abs(from.y() - to.y()) > TORSO_HEIGHT ||
                    !layout.pathAllowed(new Vec3(from.x(), floor, from.z()), new Vec3(to.x(), otherFloor, to.z()), false)) continue;
            nearest = distance;
            hit = other;
        }
        return hit;
    }

    List<Event> tick(long now, Collection<ParticipantState> people, RoomLayout layout, Predicate<String> connected) {
        long since = lastTick;
        lastTick = Math.max(lastTick, now);
        if (flying.isEmpty()) return List.of();
        List<Event> ends = new ArrayList<>();
        flying.removeIf(ball -> {
            Event end = advance(ball, Math.max(since, ball.launch().at()), now, people, layout, connected);
            if (end == null) return false;
            ends.add(end);
            return true;
        });
        return List.copyOf(ends);
    }

    private Event advance(Snowball ball, long since, long now, Collection<ParticipantState> people,
            RoomLayout layout, Predicate<String> connected) {
        long until = Math.min(now, ball.launch().at() + LIFETIME_MS);
        Vec3 from = ball.position(since);
        while (since < until) {
            long at = Math.min(since + SWEEP_STEP_MS, until);
            Vec3 to = ball.position(at);
            Vec3 step = new Vec3(to.x() - from.x(), to.y() - from.y(), to.z() - from.z());
            ParticipantState hit = null;
            double nearest = Double.POSITIVE_INFINITY;
            for (var other : people) {
                if (!targetable(ball.launch().actorId(), other, connected)) continue;
                double t = avatarIntersection(from, step, other.position());
                if (t < nearest && Math.abs(layout.floorAt(other.position()) - ball.floor()) <= FLOOR_TOLERANCE) {
                    nearest = t;
                    hit = other;
                }
            }
            Vec3 point = hit == null ? to : from.add(step.scale(nearest));
            long contactAt = hit == null ? at : since + Math.round((at - since) * nearest);
            double floor = layout.floorAt(new Vec3(point.x(), ball.floor(), point.z()));
            if (point.y() <= floor || ball.floor() - floor > FLOOR_TOLERANCE ||
                    !layout.permitsSnowball(point, floor, SNOWBALL_RADIUS)) {
                return ball.end(contactAt, new Vec3(point.x(), Math.max(floor, point.y()), point.z()), null);
            }
            if (hit != null) return ball.end(contactAt, point, hit.memberId());
            from = to;
            since = at;
        }
        return until == ball.launch().at() + LIFETIME_MS ? ball.end(until, from, null) : null;
    }

    // Scale the full-height avatar ellipsoid to a sphere, then intersect the swept segment.
    private static double avatarIntersection(Vec3 from, Vec3 step, Vec3 feet) {
        double yScale = AVATAR_RADIUS / AVATAR_HALF_HEIGHT;
        double x = from.x() - feet.x(), y = (from.y() - feet.y() - AVATAR_HALF_HEIGHT) * yScale, z = from.z() - feet.z();
        double dy = step.y() * yScale;
        double c = x * x + y * y + z * z - AVATAR_RADIUS * AVATAR_RADIUS;
        if (c <= 0) return 0;
        double b = x * step.x() + y * dy + z * step.z();
        if (b >= 0) return Double.POSITIVE_INFINITY;
        double a = step.x() * step.x() + dy * dy + step.z() * step.z();
        double discriminant = b * b - a * c;
        if (discriminant < 0) return Double.POSITIVE_INFINITY;
        double t = (-b - Math.sqrt(discriminant)) / a;
        return t <= 1 ? t : Double.POSITIVE_INFINITY;
    }

    private static boolean targetable(String actorId, ParticipantState other, Predicate<String> connected) {
        return !other.memberId().equals(actorId) && other.seat() == null && connected.test(other.memberId());
    }

    void leave(String memberId) {
        nextActionAt.remove(memberId);
        flying.removeIf(ball -> ball.launch().actorId().equals(memberId));
    }

    void clearFlights() { flying.clear(); }
}

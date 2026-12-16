package com.project.jarihana.realtime.layout;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.domain.Vec3;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

class StartrackFloorSeatTest {
    private final JsonMapper mapper = new JsonMapper();

    @Test
    void publishedStairsAndYardAreWalkableInBothDirections() {
        var blueprint = TestBlueprints.runtime("19:startrack");
        var layout = new LayoutCatalog().read(1, 1, blueprint.defaultRoom(), blueprint,
                TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        var geometry = blueprint.geometry();
        var stairs = geometry.path("stairs");
        double stairX = (stairs.path("minX").asDouble() + stairs.path("maxX").asDouble()) / 2;
        double top = stairs.path("maxZ").asDouble();
        var upper = new Vec3(stairX, 0, top + 0.7);
        var lower = new Vec3(stairX, -3.8, stairs.path("minZ").asDouble() - 0.75);
        assertThat(layout.spawn().y()).isEqualTo(0);
        assertThat(layout.valid(layout.spawn(), false)).isTrue();
        assertThat(layout.pathAllowed(upper, lower, false)).isTrue();
        assertThat(layout.pathAllowed(lower, upper, false)).isTrue();
        assertThat(layout.valid(new Vec3(stairX - 3.4, 0, top - 1), false)).isFalse();
        assertThat(layout.valid(new Vec3(stairX - 3.4, -3.8, top - 1), false)).isTrue();

        double facade = geometry.path("building").path("maxZ").asDouble();
        var frontWalls = geometry.path("walls").valueStream()
                .filter(wall -> wall.path("z").asDouble() == facade).toList();
        var left = frontWalls.getFirst();
        var right = frontWalls.getLast();
        double doorX = (left.path("x").asDouble() + left.path("width").asDouble() / 2
                + right.path("x").asDouble() - right.path("width").asDouble() / 2) / 2;
        var indoor = new Vec3(doorX, 0, facade - 1);
        var yard = new Vec3(doorX, 0, facade + 3);
        assertThat(layout.pathAllowed(indoor, yard, false)).isTrue();
        assertThat(layout.pathAllowed(yard, indoor, false)).isTrue();
        assertThat(layout.valid(new Vec3(doorX, -3.8, facade + 3), false)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(ints = {156, 166, 176})
    void grandstandSeatIsReachableFromItsRowAndOneRowBelow(int number) {
        var blueprint = TestBlueprints.runtime("19:startrack");
        var layout = new LayoutCatalog().read(1, 1, blueprint.defaultRoom(), blueprint,
                TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        var seat = layout.asset("floor-seat-" + number, "seatable");
        var front = new Vec3(seat.position().x() + 1.3, 0, seat.position().z());
        var approach = new Vec3(front.x(), layout.floorAt(front), front.z());
        assertThat(seat.position().y() - approach.y()).isCloseTo(0.84, org.assertj.core.data.Offset.offset(0.00001));
        assertThat(layout.valid(approach, false)).isTrue();
        assertThat(seat.seatReachable(approach, 0)).isTrue();
        assertThat(seat.seatReachable(seat.position(), 0)).isTrue();
        assertThat(seat.seatReachable(new Vec3(front.x(), approach.y() - 0.84, front.z()), 0)).isFalse();
        assertThat(seat.seatReachable(new Vec3(front.x(), seat.position().y() + 0.84, front.z()), 0)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {"missing", "stale", "wrongKind"})
    void blueprintSeatsOverrideOldCopiesAndFillDocumentsWithoutSeats(String storedCopies) {
        var blueprint = TestBlueprints.runtime("19:startrack");
        var room = (ObjectNode) blueprint.defaultRoom().deepCopy();
        var originalItems = room.path("items");
        var items = room.putArray("items");
        for (var item : originalItems) {
            if (!"startrackFloorSeat".equals(item.path("kind").asString())) items.add(item);
            else if (!storedCopies.equals("missing")) {
                var stale = ((ObjectNode) item.deepCopy()).put("x", 40).put("z", 40);
                if (storedCopies.equals("wrongKind")) stale.put("kind", "bench");
                items.add(stale);
            }
        }
        var originalDocument = room.deepCopy();
        var layout = new LayoutCatalog().read(1, 1, room, blueprint,
                TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        for (var fixed : blueprint.geometry().path("fixedItems")) {
            var id = fixed.path("id").asString();
            var seat = layout.asset(id, "seatable");
            var anchor = blueprint.geometry().path("seatAnchors").path(id);
            var expected = new Vec3(fixed.path("x").asDouble(), anchor.path("floor").asDouble(), fixed.path("z").asDouble());
            assertThat(seat.position()).isEqualTo(expected);
            assertThat(seat.seatReachable(expected, 0)).isTrue();
            assertThat(seat.seatReachable(new Vec3(40, expected.y(), 40), 0)).isFalse();
        }
        var console = originalItems.valueStream().filter(item -> "music-console".equals(item.path("id").asString()))
                .findFirst().orElseThrow();
        assertThat(layout.assets().get("music-console").position().x()).isEqualTo(console.path("x").asDouble());
        assertThat(layout.assets().get("music-console").position().z()).isEqualTo(console.path("z").asDouble());
        assertThat(room).isEqualTo(originalDocument);
    }

    @Test
    void lowerLibrarySeatIsReachableOnlyFromItsOwnFloor() {
        var layout = layout("""
                {"library-chair":{"floor":-3.2,"surfaceY":-2.75,"yaw":0.73}}
                """);
        var seat = layout.asset("library-chair", "seatable");
        assertThat(seat.position()).isEqualTo(new Vec3(2, -3.2, 1));
        assertThat(seat.seatReachable(new Vec3(2, -3.2, 2), 0)).isTrue();
        assertThat(seat.seatReachable(new Vec3(2, 0, 2), 0)).isFalse();
        assertThat(seat.seatReachable(new Vec3(2, -3.2, 5), 0)).isFalse();
        assertThat(seat.blocks(new Vec3(2, -3.2, 1))).isFalse();
    }

    @Test
    void proceduralSeatRequiresACompleteBlueprintAnchor() {
        assertThatThrownBy(() -> layout("""
                {"library-chair":{"floor":-3.2,"surfaceY":-2.75}}
                """)).isInstanceOf(RuleViolation.class).hasMessage("INVALID_LAYOUT");
    }

    private RoomLayout layout(String anchors) {
        var room = mapper.readTree("""
                {"version":11,"items":[{"id":"library-chair","kind":"startrackFloorSeat","x":2,"z":1,"rotation":0}]}
                """);
        var geometry = mapper.createObjectNode();
        geometry.set("seatAnchors", mapper.readTree(anchors));
        var blueprint = new BlueprintRuntime(geometry, new Vec3(0, 0, 0), room);
        var furniture = mapper.readTree("""
                {"startrackFloorSeat":{"width":0.72,"depth":0.72,"height":0.50,"underlay":true,
                    "interaction":{"capabilities":["seatable"],"seatCount":1,"seatPositions":[[0,0]]}}}
                """);
        return new LayoutCatalog().read(1, 1, room, blueprint, furniture, mapper.createObjectNode());
    }
}

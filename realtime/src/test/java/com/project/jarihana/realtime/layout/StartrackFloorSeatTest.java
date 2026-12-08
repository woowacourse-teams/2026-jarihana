package com.project.jarihana.realtime.layout;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.domain.Vec3;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class StartrackFloorSeatTest {
    private final JsonMapper mapper = new JsonMapper();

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

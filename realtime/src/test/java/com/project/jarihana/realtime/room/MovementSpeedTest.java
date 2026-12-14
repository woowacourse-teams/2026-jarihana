package com.project.jarihana.realtime.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.jarihana.realtime.layout.RoomLayout;
import com.project.jarihana.realtime.room.domain.RoomState;
import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.domain.Vec3;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.json.JsonMapper;

class MovementSpeedTest {
    private RoomState room() {
        var mapper = JsonMapper.builder().build();
        var geometry = mapper.readTree("""
                {"building":{"minX":-20,"maxX":20,"minZ":-20,"maxZ":20},
                 "walls":[{"x":0,"z":0,"width":1,"depth":1}]}
                """);
        var layout = new RoomLayout(1, 1, Map.of(), geometry, new Vec3(-1, 0, 0), mapper.readTree("{}"));
        var room = new RoomState("7", layout, 10, 100);
        room.join(TestRooms.admission("1"), "a", 1000);
        return room;
    }

    private Map<String, Object> payload(double x, double y, double z) {
        return Map.of("x", x, "y", y, "z", z, "yaw", 0, "locomotion", "running");
    }

    @Test
    void movementUsesTheEndpointEvenIfTheStraightLineCrossesAnObstacle() {
        var room = room();
        var start = new Vec3(-1, 0, 0);
        var end = new Vec3(.85, 0, 0);
        assertThat(room.layout().pathAllowed(start, end, false)).isFalse();
        assertThat(room.move("1", "a", 1, payload(end.x(), end.y(), end.z()), 1500)).isTrue();
        assertThat(room.participants().getFirst().position()).isEqualTo(end);
    }

    @Test
    void acceptsLegacyPacketsWithoutReadingTheirPath() {
        var room = room();
        var move = new LinkedHashMap<>(payload(-1, .6, .3));
        move.put("path", List.of(Map.of("x", 20, "y", 0, "z", 20)));
        assertThat(room.move("1", "a", 1, move, 1000)).isTrue();
        assertThat(room.participants().getFirst().position()).isEqualTo(new Vec3(-1, .6, .3));
    }

    @Test
    void diagonalRunningChargesTheHorizontalDistance() {
        var room = room();
        assertThat(room.move("1", "a", 1, payload(-3, 0, 2), 1500)).isTrue();
        assertThat(room.participants().getFirst().position()).isEqualTo(new Vec3(-3, 0, 2));
    }

    @Test
    void sprintCanUseTheInitialMarginAndCatchUpAfterDelayedDelivery() {
        var room = room();
        assertThat(room.move("1", "a", 1, payload(-1, 0, .6), 1000)).isTrue();
        assertThat(room.move("1", "a", 2, payload(-1, 0, 4.068), 1600)).isTrue();
        assertThat(room.move("1", "a", 3, payload(-1, 0, 4.646), 1700)).isTrue();
    }

    @ParameterizedTest
    @CsvSource({"8,true", "14.25,false"})
    void waitingCannotAuthorizeOneLargeMove(double distance, boolean withPath) {
        var room = room();
        var move = new LinkedHashMap<>(payload(-1, 0, distance));
        if (withPath) move.put("path", List.of());
        assertThatThrownBy(() -> room.move("1", "a", 1, move, 2500))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("SPEED_LIMIT"));
        assertThat(room.participants().getFirst().position()).isEqualTo(new Vec3(-1, 0, 0));
    }

    @Test
    void waitingCannotBankEnoughForSeveralMovesAtOnce() {
        var room = room();
        assertThat(room.move("1", "a", 1, payload(-1, 0, 3.5), 2500)).isTrue();
        var next = payload(-1, 0, 4.078);
        assertThatThrownBy(() -> room.move("1", "a", 2, next, 2500))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("SPEED_LIMIT"));
        assertThat(room.move("1", "a", 3, next, 2600)).isTrue();
    }
}

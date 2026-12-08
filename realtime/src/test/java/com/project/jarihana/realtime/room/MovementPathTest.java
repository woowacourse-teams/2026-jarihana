package com.project.jarihana.realtime.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.jarihana.realtime.layout.BlueprintRuntime;
import com.project.jarihana.realtime.layout.LayoutCatalog;
import com.project.jarihana.realtime.layout.RoomLayout;
import com.project.jarihana.realtime.layout.TestBlueprints;
import com.project.jarihana.realtime.room.domain.RoomState;
import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.domain.Vec3;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.json.JsonMapper;

class MovementPathTest {
    private RoomState room() throws Exception {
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

    private List<Map<String, Object>> path(Vec3... corners) {
        List<Map<String, Object>> result = new ArrayList<>();
        result.add(point(corners[0]));
        for (int i = 1; i < corners.length; i++) {
            Vec3 from = corners[i - 1], to = corners[i];
            int count = (int) Math.ceil(from.distance(to) / .14);
            for (int step = 1; step <= count; step++) {
                double ratio = (double) step / count;
                result.add(point(new Vec3(from.x() + (to.x() - from.x()) * ratio, 0, from.z() + (to.z() - from.z()) * ratio)));
            }
        }
        return result;
    }
    private Map<String, Object> point(Vec3 value) { return Map.of("x", value.x(), "y", value.y(), "z", value.z()); }
    private Map<String, Object> payload(List<Map<String, Object>> path) {
        var value = new java.util.LinkedHashMap<String, Object>(path.getLast());
        value.put("yaw", 0); value.put("locomotion", "running"); value.put("path", path);
        return value;
    }

    @Test
    void delayedRouteAroundCornerPassesWhileStraightShortcutFails() throws Exception {
        var room = room();
        Vec3 start = new Vec3(-1, 0, 0), end = new Vec3(.85, 0, 0);
        assertThatThrownBy(() -> room.move("1", "a", 1, payload(path(start, end)), 2000))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("BLOCKED_PATH"));
        var around = path(start, new Vec3(-1, 0, .82), new Vec3(.85, 0, .82), end);
        assertThat(room.move("1", "a", 2, payload(around), 2000)).isTrue();
        assertThat(room.participants().getFirst().position()).isEqualTo(end);
    }

    @Test
    void groundedWaypointsRequireAJumpUpOneBenchAndAllowWalkingDown() {
        var blueprint = TestBlueprints.runtime("16:startrack");
        var layout = new LayoutCatalog().read(1, 1, blueprint.defaultRoom(), blueprint,
                TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        var front = new Vec3(0, 0.42, 1.32);
        var middle = new Vec3(0, 1.47, 1.42);
        var room = new RoomState("7", new RoomLayout(1, 1, layout.assets(), layout.geometry(), front, layout.itemRules()), 10, 100);
        room.join(TestRooms.admission("1"), "a", 1000);

        var ascent = payload(List.of(point(front), point(middle)));
        assertThatThrownBy(() -> room.move("1", "a", 1, ascent, 2000))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("BLOCKED_PATH"));
        var twoRows = new ArrayList<>(List.of(point(front), point(middle)));
        for (int i = 1; i <= 19; i++) {
            double z = middle.z() + i * .1;
            twoRows.add(point(new Vec3(0, layout.floorAt(new Vec3(0, 0, z)), z)));
        }
        var skipped = payload(twoRows);
        skipped.put("locomotion", "jumping");
        assertThatThrownBy(() -> room.move("1", "a", 2, skipped, 2000))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("BLOCKED_PATH"));

        ascent.put("locomotion", "jumping");
        assertThat(room.move("1", "a", 3, ascent, 2000)).isTrue();
        twoRows.addFirst(point(middle));
        var downThenUpTwoRows = payload(twoRows);
        downThenUpTwoRows.put("locomotion", "jumping");
        assertThatThrownBy(() -> room.move("1", "a", 4, downThenUpTwoRows, 2500))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("BLOCKED_PATH"));
        var descent = payload(List.of(point(middle), point(front)));
        descent.put("locomotion", "walking");
        assertThat(room.move("1", "a", 5, descent, 2600)).isTrue();
        assertThat(room.participants().getFirst().position()).isEqualTo(front);
    }

    @Test
    void walkingPacketsCanCrossThePresentationPlinthLipInBothDirections() {
        var blueprint = TestBlueprints.runtime("17:startrack");
        var layout = new LayoutCatalog().read(1, 1, blueprint.defaultRoom(), blueprint,
                TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        var plaza = new Vec3(0, 0, -8.17);
        var deck = new Vec3(0, 0.22, -8.27);
        var room = new RoomState("7", new RoomLayout(1, 1, layout.assets(), layout.geometry(), plaza, layout.itemRules()), 10, 100);
        room.join(TestRooms.admission("1"), "a", 1000);
        var ascent = payload(List.of(point(plaza), point(deck)));
        ascent.put("locomotion", "walking");
        assertThat(room.move("1", "a", 1, ascent, 1500)).isTrue();
        assertThat(room.participants().getFirst().position()).isEqualTo(deck);
        var descent = payload(List.of(point(deck), point(plaza)));
        descent.put("locomotion", "walking");
        assertThat(room.move("1", "a", 2, descent, 2000)).isTrue();
        assertThat(room.participants().getFirst().position()).isEqualTo(plaza);
    }

    @ParameterizedTest
    @CsvSource({"0.8,true", "0.7,false", ",false"})
    void newPlatformKindsUseTheirCatalogStepHeight(Double maxStepHeight, boolean canCross) {
        var mapper = JsonMapper.builder().build();
        var geometry = mapper.readTree("""
                {"building":{"minX":-4,"maxX":4,"minZ":-4,"maxZ":4}}
                """);
        var room = mapper.readTree("""
                {"version":11,"items":[{"id":"ledge","kind":"gardenLedge","x":0,"z":0}]}
                """);
        var catalog = mapper.createObjectNode();
        var ledge = catalog.putObject("gardenLedge");
        ledge.put("width", 2).put("depth", 2).put("walkableHeight", 0.8);
        var interaction = ledge.putObject("interaction");
        interaction.putArray("capabilities");
        if (maxStepHeight != null) interaction.put("maxStepHeight", maxStepHeight.doubleValue());
        var below = new Vec3(0, 0, 1.1);
        var above = new Vec3(0, 0.8, 0.9);
        var layout = new LayoutCatalog().read(1, 1, room, new BlueprintRuntime(geometry, below, room),
                catalog, mapper.createObjectNode());

        assertThat(layout.pathAllowed(below, above, false)).isFalse();
        assertThat(layout.pathAllowed(below, above, true)).isEqualTo(canCross);
        assertThat(layout.pathAllowed(above, below, false)).isEqualTo(canCross);
    }

    @Test
    void halfSecondOfNormalWalkingCanExceedOldOnePointFiveMeterCap() throws Exception {
        var room = room();
        assertThat(room.move("1", "a", 1, payload(path(new Vec3(-1, 0, 0), new Vec3(-1, 0, 1.7))), 1500)).isTrue();
    }

    @Test
    void diagonalRunningUsesDisplacementOfEachAxisPair() throws Exception {
        var room = room();
        var route = path(new Vec3(-1, 0, 0), new Vec3(-3, 0, 2));
        assertThat(room.move("1", "a", 1, payload(route), 1500)).isTrue();
    }

    @Test
    void sprintCanUseTheInitialMarginAndCatchUpAfterDelayedDelivery() throws Exception {
        var room = room();
        Vec3 spawn = new Vec3(-1, 0, 0), firstStep = new Vec3(-1, 0, .6);
        assertThat(room.move("1", "a", 1, payload(path(spawn, firstStep)), 1000)).isTrue();
        Vec3 caughtUp = new Vec3(-1, 0, 4.068);
        var catchUp = path(firstStep, caughtUp);
        assertThat(room.move("1", "a", 2, payload(catchUp), 1600)).isTrue();
        var next = path(caughtUp, new Vec3(-1, 0, 4.646));
        assertThat(room.move("1", "a", 3, payload(next), 1700)).isTrue();
    }

    @ParameterizedTest
    @CsvSource({"8,true", "14.25,false"})
    void waitingCannotAuthorizeOneLargeMove(double distance, boolean withPath) throws Exception {
        var room = room();
        Vec3 start = new Vec3(-1, 0, 0), end = new Vec3(-1, 0, distance);
        var move = withPath ? payload(path(start, end))
                : Map.<String, Object>of("x", end.x(), "y", end.y(), "z", end.z(), "yaw", 0, "locomotion", "running");

        assertThatThrownBy(() -> room.move("1", "a", 1, move, 2500))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("SPEED_LIMIT"));
        assertThat(room.participants().getFirst().position()).isEqualTo(start);
    }

    @Test
    void waitingCannotBankEnoughForSeveralMovesAtOnce() throws Exception {
        var room = room();
        Vec3 start = new Vec3(-1, 0, 0), limit = new Vec3(-1, 0, 3.5);
        assertThat(room.move("1", "a", 1, payload(path(start, limit)), 2500)).isTrue();
        var next = path(limit, new Vec3(-1, 0, 4.078));

        assertThatThrownBy(() -> room.move("1", "a", 2, payload(next), 2500))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("SPEED_LIMIT"));
        assertThat(room.move("1", "a", 3, payload(next), 2600)).isTrue();
    }

    @Test
    void totalRouteLengthAndSameTimestampPacketsCannotMintSpeed() throws Exception {
        var room = room();
        Vec3 start = new Vec3(-1, 0, 0), far = new Vec3(-1, 0, 2);
        assertThatThrownBy(() -> room.move("1", "a", 1, payload(path(start, far, start)), 1100))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("SPEED_LIMIT"));
        room.move("1", "a", 2, payload(path(start, new Vec3(-1, 0, .5))), 1000);
        assertThatThrownBy(() -> room.move("1", "a", 3, payload(path(new Vec3(-1, 0, .5), new Vec3(-1, 0, 1))), 1000))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("SPEED_LIMIT"));
    }

    @Test
    void pathCannotStartElsewhereOrGrowWithoutLimit() throws Exception {
        var room = room();
        var disconnected = path(new Vec3(-5, 0, 0), new Vec3(-5, 0, .1));
        assertThatThrownBy(() -> room.move("1", "a", 1, payload(disconnected), 2000))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("PATH_START"));
        var oversized = java.util.Collections.nCopies(65, point(new Vec3(-1, 0, 0)));
        assertThatThrownBy(() -> room.move("1", "a", 2, payload(oversized), 2000))
                .isInstanceOfSatisfying(RuleViolation.class, error -> assertThat(error.reason()).isEqualTo("PATH_LIMIT"));
    }
}

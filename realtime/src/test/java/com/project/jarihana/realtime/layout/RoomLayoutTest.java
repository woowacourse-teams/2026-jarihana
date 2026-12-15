package com.project.jarihana.realtime.layout;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.jarihana.realtime.room.domain.Vec3;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

class RoomLayoutTest {
    private final JsonMapper mapper = JsonMapper.builder().build();
    private final LayoutCatalog catalog = new LayoutCatalog();

    @ParameterizedTest
    @ValueSource(strings = {"lounge", "climbing", "boardgame", "dining", "band", "study", "photo"})
    void everyTemplateHasAValidSpawnAndEntrancePath(String template) {
        RoomLayout layout = empty(template);
        assertThat(layout.spawn()).isEqualTo(new Vec3(-2, 0, 6.8));
        assertThat(layout.pathAllowed(layout.spawn(), new Vec3(-2, 0, 10), false)).isTrue();
        assertThat(layout.valid(new Vec3(10000, 0, 10000), false)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {"climbing", "boardgame", "dining", "band", "study", "photo"})
    void stairsConnectGroundAndMezzanineWithoutTeleportation(String template) {
        RoomLayout layout = empty(template);
        var stairs = layout.geometry().path("stairs");
        double x = (stairs.path("minX").asDouble() + stairs.path("maxX").asDouble()) / 2;
        double fromZ = stairs.path("maxZ").asDouble() + .3;
        double endZ = stairs.path("minZ").asDouble() - .3;
        Vec3 from = new Vec3(x, 0, fromZ);
        for (double z = fromZ - .1; z >= endZ; z -= .1) {
            Vec3 candidate = new Vec3(x, from.y(), z);
            Vec3 next = new Vec3(x, layout.floorAt(candidate), z);
            assertThat(layout.pathAllowed(from, next, false)).as("%s staircase z=%s", template, z).isTrue();
            from = next;
        }
        assertThat(from.y()).isCloseTo(stairs.path("height").asDouble(), org.assertj.core.data.Offset.offset(.001));
        var mezzanine = layout.geometry().path("mezzanine");
        double centerX = (mezzanine.path("minX").asDouble() + mezzanine.path("maxX").asDouble()) / 2;
        double centerZ = (mezzanine.path("minZ").asDouble() + mezzanine.path("maxZ").asDouble()) / 2;
        assertThat(layout.pathAllowed(new Vec3(centerX, 0, centerZ), new Vec3(centerX, from.y(), centerZ), false)).isFalse();
        assertThat(layout.pathAllowed(new Vec3(centerX, from.y(), centerZ), new Vec3(centerX, 0, centerZ), false)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {"11:lounge", "17:startrack"})
    void blueprintsWithoutTheThirteenthFloorScreenDoNotRegisterAStageProjector(String blueprintKey) {
        var blueprint = TestBlueprints.runtime(blueprintKey);
        var layout = catalog.read(1, 1, blueprint.defaultRoom(), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        assertThat(layout.assets()).doesNotContainKey("startrack-stage-screen");
    }

    @Test
    void stageScreenUsesThePublishedFrameEvenIfAnItemReusesItsId() {
        var blueprint = TestBlueprints.runtime("19:startrack");
        var document = (ObjectNode) blueprint.defaultRoom().deepCopy();
        document.withArray("items").addObject().put("id", "startrack-stage-screen").put("kind", "table").put("x", -8).put("z", 8);
        var layout = catalog.read(1, 1, document, blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        var stageScreen = layout.asset("startrack-stage-screen", "screenShare");
        assertThat(stageScreen.position().x()).isBetween(-27.335, -27.334);
        assertThat(stageScreen.position().y()).isZero();
        assertThat(stageScreen.position().z()).isBetween(-3.602, -3.601);
        assertThat(stageScreen.width()).isBetween(0.14, 0.15);
        assertThat(stageScreen.depth()).isBetween(8.39, 8.41);
        assertThat(stageScreen.obstacle()).isFalse();
        assertThat(stageScreen.reachable(new Vec3(-28.9, -3.8, -3.6))).isFalse();
    }

    @Test
    void loungeWallsCannotBeCrossedEvenWhenEndpointsAreWalkable() {
        RoomLayout layout = empty("lounge");
        assertThat(layout.pathAllowed(new Vec3(-6, 0, 7), new Vec3(-6, 0, 4), false)).isFalse();
        assertThat(layout.pathAllowed(layout.spawn(), new Vec3(-2, 0, 2), false)).isTrue();
    }

    @Test
    void startrackOpensBothSideAislesAndAllowsWalkingToEverySeat() {
        var blueprint = TestBlueprints.runtime("11:startrack");
        var layout = catalog.read(1, 1, blueprint.defaultRoom(), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);

        assertThat(layout.spawn()).isEqualTo(new Vec3(-12, 0, 8.8));
        for (double sign : List.of(-1.0, 1.0)) {
            var entrance = new Vec3(sign * 12, 0, 8.8);
            var turn = new Vec3(sign * 12, 0, -0.60);
            var stairs = new Vec3(sign * 10.4, 0, -0.60);
            assertThat(layout.pathAllowed(layout.spawn(), entrance, false)).isTrue();
            assertThat(layout.pathAllowed(entrance, turn, false)).isTrue();
            assertThat(layout.pathAllowed(turn, stairs, false)).isTrue();

            int level = 0;
            for (String row : List.of("bench-front", "bench-middle", "bench-back")) {
                var bench = layout.asset(row, "seatable");
                double floor = 0.6 * level++;
                assertThat(bench.interactionFloor()).isEqualTo(floor);
                assertThat(bench.seatCount()).isEqualTo(10);
                assertThat(layout.valid(bench.position(), false)).isFalse();

                double approachZ = bench.position().z() - 0.955;
                // Enter the first row before the side rails start.
                var landing = new Vec3(stairs.x(), floor, floor == 0 ? stairs.z() : approachZ);
                assertThat(layout.pathAllowed(stairs, landing, false)).as("side %s to %s", sign, row).isTrue();
                for (int slot = 0; slot < bench.seatCount(); slot++) {
                    Vec3 anchor = bench.world(bench.seatPositions().get(slot));
                    var approach = new Vec3(anchor.x(), floor, approachZ);
                    assertThat(layout.pathAllowed(landing, approach, false)).as("%s slot %s", row, slot).isTrue();
                    assertThat(bench.seatReachable(approach, slot)).isTrue();
                    assertThat(bench.seatReachable(approach, (slot + 5) % 10)).isFalse();
                    assertThat(bench.seatReachable(new Vec3(approach.x(), floor + 0.6, approach.z()), slot)).isFalse();
                }
            }
        }
        assertThat(layout.valid(new Vec3(0, 0, -5.5), false)).isFalse();
        assertThat(layout.valid(new Vec3(0, 0, 5.2), false)).isFalse();
        var ring = layout.asset("planter-bench", "seatable");
        assertThat(ring.seatCount()).isEqualTo(6);
        for (int slot = 0; slot < ring.seatCount(); slot++) {
            Vec3 direction = ring.seatPositions().get(slot);
            var approach = ring.world(direction.scale(1.75));
            assertThat(layout.valid(approach, false)).as("planter seat %s", slot).isTrue();
            assertThat(ring.seatReachable(approach, slot)).isTrue();
            assertThat(ring.seatReachable(approach, (slot + 3) % 6)).isFalse();
        }
    }

    @Test
    void bothStairsJoinEverySeatOnTheCurvedTiersAndTheUpperSideDeck() {
        var blueprint = TestBlueprints.runtime("12:startrack");
        var layout = catalog.read(1, 1, blueprint.defaultRoom(), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        for (int side : List.of(-1, 1)) {
            var outside = new Vec3(side * 15, 0, 8.8);
            var entry = new Vec3(side * 15, 0, -3.05);
            var stairs = new Vec3(side * 10.4, 0, -3.05);
            assertThat(layout.pathAllowed(layout.spawn(), outside, false)).isTrue();
            assertThat(layout.pathAllowed(outside, entry, false)).isTrue();
            assertThat(layout.pathAllowed(entry, stairs, false)).isTrue();
            int level = 0;
            for (String row : List.of("bench-front", "bench-middle", "bench-back")) {
                var bench = layout.asset(row, "seatable");
                double floor = 0.84 * level++;
                double centerZ = bench.position().z() + 1.2 - 0.97;
                var from = new Vec3(stairs.x(), floor, centerZ - 2.4);
                assertThat(layout.pathAllowed(stairs, from, false)).as("%s stairs to %s", side, row).isTrue();
                assertThat(bench.interactionFloor()).isCloseTo(floor, org.assertj.core.data.Offset.offset(0.000001));
                for (int step = 0; step <= 64; step++) {
                    double x = side * (9.6 - 19.2 * step / 64.0);
                    var next = new Vec3(x, floor, centerZ - 2.4 * Math.pow(x / 9.6, 2));
                    assertThat(layout.pathAllowed(from, next, false)).as("%s %s at %s", side, row, x).isTrue();
                    from = next;
                }
                for (int slot = 0; slot < bench.seatCount(); slot++) {
                    double x = bench.world(bench.seatPositions().get(slot)).x();
                    var approach = new Vec3(x, floor, centerZ - 2.4 * Math.pow(x / 9.6, 2));
                    assertThat(bench.seatReachable(approach, slot)).isTrue();
                    assertThat(layout.valid(approach, false)).isTrue();
                }
            }
            var upper = new Vec3(10.4, 1.68, 1.6);
            var deck = new Vec3(10.4, 1.68, 3.63);
            assertThat(layout.pathAllowed(upper, deck, false)).isTrue();
            assertThat(layout.pathAllowed(deck, new Vec3(13.8, 1.68, 3.63), false)).isTrue();
        }
    }

    @Test
    void eachOpenPlankIsAccessibleFromTheSideStairsAndConnectsToItsWholeRow() {
        var blueprint = TestBlueprints.runtime("15:startrack");
        var layout = catalog.read(1, 1, blueprint.defaultRoom(), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        for (var id : List.of("bench-front", "bench-middle", "bench-back")) {
            var plank = layout.asset(id, "seatable");
            var floor = plank.platformHeight() * plank.scaleY();
            assertThat(plank.interactionFloor()).isEqualTo(floor);
            assertThat(plank.seatReachable(plank.world(plank.seatPositions().getFirst()), 0)).isEqualTo(id.equals("bench-front"));
            // Cross the seam from the tread that is level with this board.
            double aisleOffset = id.equals("bench-middle") ? -0.18 : 0;
            double edgeZ = plank.position().z() - 1.2 + aisleOffset;
            var stairs = new Vec3(-10.4, 0, edgeZ);
            var landing = new Vec3(stairs.x(), layout.floorAt(stairs), stairs.z());
            assertThat(layout.pathAllowed(new Vec3(-10.4, 0, -3.1), landing, false)).as("left stairs to %s", id).isTrue();
            Vec3 previous = landing;
            for (int step = 0; step <= 96; step++) {
                double x = -9.6 + step * 0.2;
                double offset = aisleOffset;
                if (id.equals("bench-middle") && x > 0) offset -= 0.605 * x / 9.6;
                Vec3 point = new Vec3(x, floor, plank.position().z() + 1.2 + offset - 2.4 * Math.pow(x / 9.6, 2));
                assertThat(layout.pathAllowed(previous, point, false)).as("%s at x=%.2f", id, x).isTrue();
                previous = point;
            }
        }
        Vec3 previous = new Vec3(10.4, 0, -3.1);
        for (int step = 0; step <= 40; step++) {
            double x = 10.4 + 0.08 * step;
            Vec3 point = new Vec3(x, 1.68, 4.15 - 2.4 * Math.pow(x / 9.6, 2));
            assertThat(layout.pathAllowed(previous, point, false)).as("right stairs to rack-side extension at %.2f", x).isTrue();
            previous = point;
        }
    }

    @Test
    void freestandingScreenHasAWalkableCurvedPlinthAndASolidFrame() {
        var blueprint = TestBlueprints.runtime("17:startrack");
        var layout = catalog.read(1, 1, blueprint.defaultRoom(), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        var plaza = new Vec3(0, 0, -7.5);
        var presenter = new Vec3(0, 0.22, -9.45);
        assertThat(layout.pathAllowed(plaza, presenter, false)).isTrue();
        assertThat(layout.pathAllowed(presenter, plaza, false)).isTrue();
        for (int side : List.of(-1, 1)) {
            var corner = new Vec3(side * 4.4, 0, -8.5);
            assertThat(layout.floorAt(corner)).isZero();
            assertThat(layout.pathAllowed(corner, presenter, false)).isTrue();
            assertThat(layout.pathAllowed(presenter, corner, false)).isTrue();
        }
        var behind = new Vec3(0, 0, -10.7);
        assertThat(layout.valid(behind, false)).isTrue();
        assertThat(layout.pathAllowed(presenter, behind, false)).isFalse();
        assertThat(layout.valid(new Vec3(0, 1, -10.08), true)).isFalse();
        assertThat(layout.valid(new Vec3(4.55, 0.22, -10.08), false)).isFalse();
        assertThat(layout.valid(new Vec3(4.65, 0.22, -10.08), false)).isTrue();
        assertThat(layout.valid(new Vec3(12, 0, -2), false)).as("presenter counter").isFalse();

        var previous = TestBlueprints.runtime("16:startrack");
        var oldLayout = catalog.read(1, 1, previous.defaultRoom(), previous, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        assertThat(oldLayout.floorAt(presenter)).isZero();
        assertThat(oldLayout.valid(new Vec3(0, 0, presenter.z()), false)).isFalse();
    }

    @Test
    void bothCurvedStairsReachAllThreeRowsAndEachRowFaceAllowsAJumpUpOrAWalkDown() {
        var blueprint = TestBlueprints.runtime("16:startrack");
        var layout = catalog.read(1, 1, blueprint.defaultRoom(), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        for (int side : List.of(-1, 1)) {
            for (var id : List.of("bench-front", "bench-middle", "bench-back")) {
                var row = layout.asset(id, "seatable");
                var start = new Vec3(side * 10.4, 0, -4.5);
                double height = row.interactionFloor();
                double center = row.position().z() + 1.2;
                Vec3 landing = new Vec3(start.x(), height, center - 2.4 * Math.pow(start.x() / 9.6, 2) - 0.72);
                assertThat(layout.pathAllowed(start, landing, false)).as("ascend %s to %s", side, id).isTrue();
                assertThat(layout.pathAllowed(landing, start, false)).as("descend %s from %s", side, id).isTrue();
                Vec3 from = landing;
                for (int step = 1; step <= 52; step++) {
                    double x = side * (10.4 - step * 0.2);
                    Vec3 to = new Vec3(x, height, center - 2.4 * Math.pow(x / 9.6, 2) - 0.72);
                    assertThat(layout.pathAllowed(from, to, false)).as("%s entrance to %s at %.2f", side, id, x).isTrue();
                    assertThat(layout.pathAllowed(to, from, false)).as("%s exit from %s at %.2f", side, id, x).isTrue();
                    from = to;
                }
            }
        }
        double lower = 0;
        for (String id : List.of("bench-front", "bench-middle", "bench-back")) {
            var row = layout.asset(id, "seatable");
            double lip = row.position().z() + 1.2 - 0.925;
            double upper = row.interactionFloor();
            var below = new Vec3(0, lower, lip - 0.15);
            var above = new Vec3(0, upper, lip + 0.15);
            assertThat(layout.pathAllowed(below, above, false)).as("walk up %s", id).isFalse();
            assertThat(layout.pathAllowed(below, above, true)).as("jump onto %s", id).isTrue();
            assertThat(layout.pathAllowed(above, below, false)).as("walk off %s", id).isTrue();
            lower = upper;
        }
        assertThat(layout.valid(new Vec3(14.2, 2.52, -1.0), false)).as("wing end handrail").isFalse();
    }

    @Test
    void blueprintDefinesWalkSurfaceAndObstacleIndependentlyOfFacilityName() {
        JsonNode geometry = mapper.readTree("""
                {"building":{"minX":-10,"maxX":10,"minZ":-10,"maxZ":10},"facilityWalk":[
                  {"id":"reading-deck","minX":1,"maxX":5,"minZ":1,"maxZ":5,
                   "walkSurface":{"shape":"roundFront","x":3,"minZ":1,"arcStartZ":2,"halfWidth":2,"radiusZ":3,"height":0.35},
                   "obstacle":{"x":2,"z":1.5,"width":0.4,"depth":0.2}},
                  {"id":"cabinet","minX":-4,"maxX":-3,"minZ":1,"maxZ":5}]}
                """);
        RoomLayout layout = new RoomLayout(1, 1, Map.of(), geometry, new Vec3(0, 0, 0), mapper.createObjectNode());

        assertThat(layout.pathAllowed(new Vec3(3, 0, 5.3), new Vec3(3, 0.35, 4.7), false)).isTrue();
        assertThat(layout.floorAt(new Vec3(4.9, 0, 4.7))).as("outside rounded corner").isZero();
        assertThat(layout.valid(new Vec3(2, 0.35, 1.5), false)).as("declared obstacle").isFalse();
        assertThat(layout.valid(new Vec3(3, 0.35, 1.5), false)).as("beside obstacle").isTrue();
        assertThat(layout.valid(new Vec3(-3.5, 0, 2), false)).as("legacy solid facility").isFalse();
    }

    @Test
    void furnitureAndFixedTabletopsKeepTheirFloorCollisionAndSupportStandingAboveIt() {
        var blueprint = TestBlueprints.runtime("11:lounge");
        var geometry = (ObjectNode) blueprint.geometry().deepCopy();
        geometry.withArray("facilityWalk").add(mapper.readTree("""
                {"minX":1,"maxX":2,"minZ":1,"maxZ":2,"topHeight":0.767}
                """));
        var room = (ObjectNode) blueprint.defaultRoom().deepCopy();
        room.putArray("items").addObject().put("id", "table").put("kind", "table").put("x", -2).put("z", 2);
        var layout = catalog.read(1, 1, room, new BlueprintRuntime(geometry, blueprint.spawn(), room),
                TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        assertThat(layout.valid(new Vec3(-2, 0, 2), false)).isFalse();
        assertThat(layout.valid(new Vec3(-2, .9, 2), false)).isTrue();
        assertThat(layout.floorAt(new Vec3(-2, 1, 2))).isEqualTo(.9);
        assertThat(layout.valid(new Vec3(1.5, 0, 1.5), false)).isFalse();
        assertThat(layout.valid(new Vec3(1.5, .767, 1.5), false)).isTrue();
        assertThat(layout.floorAt(new Vec3(1.5, .9, 1.5))).isEqualTo(.767);
    }

    @Test
    void catalogTopsAndHalfRingFurnitureUseTheirPublishedFootprints() {
        var blueprint = TestBlueprints.runtime("11:lounge");
        var geometry = (ObjectNode) blueprint.geometry().deepCopy();
        geometry.withArray("facilityWalk").add(mapper.readTree("""
                {"minX":0,"maxX":3,"minZ":0,"maxZ":6,"topHeight":0.53,
                 "radial":{"x":0,"z":3,"outerRadius":3,"innerRadius":2}}
                """));
        var room = (ObjectNode) blueprint.defaultRoom().deepCopy();
        var items = room.putArray("items");
        items.addObject().put("id", "record-player").put("kind", "musicConsole").put("x", -3).put("z", 2);
        items.addObject().put("id", "planter").put("kind", "startrackPlanterBench").put("x", -4).put("z", -2);
        var furniture = (ObjectNode) TestBlueprints.FURNITURE.deepCopy();
        ((ObjectNode) furniture.path("musicConsole").path("interaction")).put("topHeight", .925);
        ((ObjectNode) furniture.path("startrackPlanterBench").path("interaction")).put("topHeight", .49).put("roundTop", true);
        var layout = catalog.read(1, 1, room, new BlueprintRuntime(geometry, blueprint.spawn(), room),
                furniture, TestBlueprints.PORTABLE_ITEMS);

        assertThat(layout.valid(new Vec3(-3, 0, 2), false)).isFalse();
        assertThat(layout.valid(new Vec3(-3, .925, 2), false)).isTrue();
        assertThat(layout.valid(new Vec3(-4, 0, -.65), false)).isFalse();
        assertThat(layout.floorAt(new Vec3(-4, .6, -.65))).isEqualTo(.49);
        assertThat(layout.floorAt(new Vec3(-4, .49, -.2))).isEqualTo(.49);
        assertThat(layout.floorAt(new Vec3(-4, .49, 0))).isZero();
        assertThat(layout.valid(new Vec3(-2.3, 0, -.3), false)).isTrue();
        assertThat(layout.valid(new Vec3(1, 0, 3), false)).isTrue();
        assertThat(layout.valid(new Vec3(2.5, 0, 3), false)).isFalse();
        assertThat(layout.valid(new Vec3(2.5, .53, 3), false)).isTrue();
        assertThat(layout.valid(new Vec3(3.2, .6, 3), true)).isTrue();
        assertThat(layout.floorAt(new Vec3(3.2, .53, 3))).isEqualTo(.53);
        assertThat(layout.floorAt(new Vec3(3.35, .53, 3))).isZero();
    }

    @Test
    void lowerLibraryIsConnectedOnlyByItsStaircase() {
        JsonNode geometry = mapper.readTree("""
                {"building":{"minX":-10,"maxX":10,"minZ":-10,"maxZ":10},
                 "mezzanine":{"minX":-10,"maxX":10,"minZ":-10,"maxZ":10,"height":3.8},
                 "stairs":{"minX":2,"maxX":4,"minZ":-5,"maxZ":0,"height":3.8,"ascendingToward":"maxZ"},
                 "groundWalkAreas":[{"minX":-5,"maxX":5,"minZ":-8,"maxZ":-5}],
                 "stairRails":[{"x":2,"z":-2.5,"width":0.08,"depth":5},
                               {"x":4,"z":-2.5,"width":0.08,"depth":5}],
                 "groundObstacles":[{"minX":-3,"maxX":-1,"minZ":-7,"maxZ":-6}],
                 "railings":[{"x":-1.5,"z":-4,"width":7,"depth":8},
                             {"x":4.5,"z":-4,"width":1,"depth":8},
                             {"x":3,"z":-6.5,"width":2,"depth":3}],
                 "facilityWalk":[{"level":1,"minX":6,"maxX":7,"minZ":-6.5,"maxZ":-5.5}]}
                """);
        Vec3 landing = new Vec3(3, 3.8, 1), library = new Vec3(3, 0, -6);
        RoomLayout layout = new RoomLayout(1, 1, Map.of(), geometry, landing, mapper.createObjectNode());

        assertThat(layout.pathAllowed(landing, library, false)).isTrue();
        assertThat(layout.pathAllowed(library, landing, false)).isTrue();
        assertThat(layout.pathAllowed(new Vec3(0, 3.8, 1), new Vec3(0, 0, -6), true)).isFalse();
        assertThat(layout.valid(new Vec3(0, 3.8, -6), false)).isFalse();
        assertThat(layout.valid(new Vec3(0, 0, -6), false)).isTrue();
        assertThat(layout.valid(new Vec3(-2, 0, -6.5), false)).isFalse();
        assertThat(layout.valid(new Vec3(2.1, 1.9, -2.5), false)).isFalse();
        assertThat(layout.valid(new Vec3(8, 0, -6), false)).as("no lower floor outside library").isFalse();
        assertThat(layout.valid(new Vec3(8, 3.8, -6), false)).as("upper yard remains walkable").isTrue();
        assertThat(layout.pathAllowed(new Vec3(8, 0, -6), new Vec3(8, 3.8, -6), false)).isFalse();
    }

    @Test
    void facilitiesApplyTheirRelativePlatformAndObstaclesOnlyOnTheirOwnLevel() {
        JsonNode geometry = mapper.readTree("""
                {"building":{"minX":-10,"maxX":10,"minZ":-10,"maxZ":10},
                 "mezzanine":{"minX":-10,"maxX":10,"minZ":-10,"maxZ":10,"height":3.8},
                 "groundObstacles":[{"minX":-5,"maxX":-4,"minZ":0,"maxZ":2}],
                 "facilityWalk":[
                   {"level":1,"walkSurface":{"shape":"rect","minX":0,"maxX":3,"minZ":0,"maxZ":3,"height":0.25},
                    "obstacle":{"x":1,"z":1,"width":0.4,"depth":0.4}},
                   {"level":1,"minX":4,"maxX":5,"minZ":0,"maxZ":2},
                   {"minX":6,"maxX":7,"minZ":0,"maxZ":2}]}
                """);
        RoomLayout layout = new RoomLayout(1, 1, Map.of(), geometry, new Vec3(-2, 3.8, 0), mapper.createObjectNode());

        assertThat(layout.floorAt(new Vec3(2, 3.8, 2))).isEqualTo(4.05);
        assertThat(layout.floorAt(new Vec3(2, 0, 2))).isZero();
        assertThat(layout.pathAllowed(new Vec3(2, 3.8, 3.5), new Vec3(2, 4.05, 2), false)).isTrue();
        assertThat(layout.valid(new Vec3(1, 4.05, 1), false)).isFalse();
        assertThat(layout.valid(new Vec3(1, 0, 1), false)).isTrue();
        assertThat(layout.valid(new Vec3(4.5, 3.8, 1), false)).isFalse();
        assertThat(layout.valid(new Vec3(3.8, 3.8, 1), false)).isFalse();
        assertThat(layout.valid(new Vec3(3.6, 3.8, 1), false)).isTrue();
        assertThat(layout.valid(new Vec3(4.5, 0, 1), false)).isTrue();
        assertThat(layout.valid(new Vec3(6.5, 3.8, 1), false)).isTrue();
        assertThat(layout.valid(new Vec3(6.5, 0, 1), false)).isFalse();
        assertThat(layout.valid(new Vec3(-4.5, 0, 1), false)).isFalse();
        assertThat(layout.valid(new Vec3(-4.5, 3.8, 1), false)).isTrue();
    }

    @Test
    void blockedUpperSpawnFallsBackToTheSameElevatedYard() {
        JsonNode geometry = mapper.readTree("""
                {"building":{"minX":-20,"maxX":20,"minZ":-10,"maxZ":5},
                 "mezzanine":{"minX":-20,"maxX":20,"minZ":-10,"maxZ":10,"height":3.8},
                 "groundWalkAreas":[],
                 "facilityWalk":[{"level":1,"minX":-5,"maxX":5,"minZ":-5,"maxZ":5}]}
                """);
        RoomLayout layout = new RoomLayout(1, 1, Map.of(), geometry, new Vec3(0, 3.8, 0), mapper.createObjectNode());

        assertThat(layout.spawn()).isEqualTo(new Vec3(-10, 3.8, 5));
        assertThat(layout.valid(layout.spawn(), false)).isTrue();
    }

    @Test
    void rectangularDeckSegmentsUseTheHighestOverlappingSurface() {
        JsonNode geometry = mapper.readTree("""
                {"building":{"minX":-10,"maxX":10,"minZ":-10,"maxZ":10},"facilityWalk":[
                  {"walkSurface":{"shape":"rect","minX":-2,"maxX":2,"minZ":0,"maxZ":4,"height":0.25}},
                  {"walkSurface":{"shape":"rect","minX":-2,"maxX":2,"minZ":2,"maxZ":3,"height":0.5}}]}
                """);
        RoomLayout layout = new RoomLayout(1, 1, Map.of(), geometry, new Vec3(0, 0, 0), mapper.createObjectNode());

        assertThat(layout.floorAt(new Vec3(0, 0, 1))).isEqualTo(0.25);
        assertThat(layout.floorAt(new Vec3(0, 0.25, 2))).isEqualTo(0.5);
        assertThat(layout.floorAt(new Vec3(2.1, 0.5, 2))).isZero();
    }

    @Test
    void aHillIsAWalkableSlopeWithTheSameHeightOnBothSides() {
        JsonNode geometry = mapper.readTree("""
                {"building":{"minX":-20,"maxX":20,"minZ":-20,"maxZ":20},
                 "mezzanine":{"minX":-20,"maxX":20,"minZ":-20,"maxZ":20,"height":0},
                 "facilityWalk":[{"level":1,"walkSurface":{"shape":"mound","x":0,"z":0,
                     "radiusX":12,"radiusZ":12,"height":6}}]}
                """);
        Vec3 start = new Vec3(0, 0, -13), summit = new Vec3(0, 6, 0), end = new Vec3(0, 0, 13);
        RoomLayout layout = new RoomLayout(1, 1, Map.of(), geometry, start, mapper.createObjectNode());

        assertThat(layout.floorAt(new Vec3(0, 0, -6))).isEqualTo(3.375);
        assertThat(layout.floorAt(new Vec3(0, 0, 6))).isEqualTo(3.375);
        assertThat(layout.pathAllowed(start, summit, false)).isTrue();
        assertThat(layout.pathAllowed(summit, end, false)).isTrue();
        assertThat(layout.valid(new Vec3(0, 0, 0), false)).isFalse();
    }

    @Test
    void invalidWalkSurfaceDimensionsAreRejectedWhenLoadingTheLayout() {
        JsonNode geometry = mapper.readTree("""
                {"facilityWalk":[{"walkSurface":{"shape":"roundFront","x":3,"minZ":1,"arcStartZ":2,
                  "halfWidth":0,"radiusZ":3,"height":0.35}}]}
                """);
        assertThatThrownBy(() -> new RoomLayout(1, 1, Map.of(), geometry, new Vec3(0, 0, 0), mapper.createObjectNode()))
                .hasMessage("INVALID_LAYOUT");
    }

    @Test
    void rotatedScaledPlatformsSupportOnlyFurnitureWithinTheirCurvedStrip() {
        var surface = new AssetFootprint(3, -2, 1, 12, 5, 3);
        var supported = new AssetFootprint(3, -2, 3, 12, 4, -3);
        assertThat(surface.contains(supported)).isTrue();
        assertThat(surface.contains(new AssetFootprint(4, -2, 3, 12, 4, -3))).isFalse();
        assertThat(surface.contains(new AssetFootprint(1.5, -2, 0, 0.6, 0.8, 0))).isTrue();
        assertThat(surface.contains(new AssetFootprint(4.6, -2, 0, 0.6, 0.8, 0))).isFalse();
        assertThat(surface.contains(new AssetFootprint(1.5, -2, 0, 0.6, 0.8, 0.4))).isTrue();
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1, 2, 3})
    void offsetDeckFollowsTheSameCurveAfterRotationAndNonuniformScaling(int turn) {
        double sx = 0.75, sz = 1.25;
        var deck = new AssetFootprint(4, -2, turn, 3.2 * sx, (1.85 + 32.0 / 15) * sz, -sz / 15, -12.8 * sx);
        var origin = new Vec3(4, 0, -2);
        var benchCenter = world(origin, turn, 0, 0.345 * sz);
        var bench = new AssetFootprint(benchCenter.x(), benchCenter.z(), turn + 2, 3.2 * sx, (0.7 + 32.0 / 15) * sz,
                sz / 15, 12.8 * sx);
        assertThat(deck.contains(bench)).isTrue();
        assertThat(deck.halfStrip()).isCloseTo(0.925 * sz, org.assertj.core.data.Offset.offset(0.00001));
        var inside = world(origin, turn, -1.3 * sx, 0.98 * sz);
        var emptyCorner = world(origin, turn, 1.3 * sx, 0.98 * sz);
        assertThat(deck.intersects(inside, 0)).isTrue();
        assertThat(deck.intersects(emptyCorner, 0.3)).isFalse();
        // A small quarter-turned cropped strip must also stay on top of the curved surface.
        assertThat(deck.contains(new AssetFootprint(inside.x(), inside.z(), turn + 1, 0.18, 0.35, 0.008, 0.22))).isTrue();
        assertThat(deck.contains(new AssetFootprint(emptyCorner.x(), emptyCorner.z(), turn + 1, 0.18, 0.35, 0.008, 0.22))).isFalse();
    }

    private static Vec3 world(Vec3 origin, int turn, double x, double z) {
        double angle = turn * Math.PI / 2;
        return new Vec3(origin.x() + x * Math.cos(angle) + z * Math.sin(angle), origin.y(),
                origin.z() - x * Math.sin(angle) + z * Math.cos(angle));
    }

    @Test
    void upperFurnitureDoesNotBlockTheFloorBelow() {
        RoomLayout layout = readFixture(1, mapper.valueToTree(Map.of("version", 11, "template", "climbing", "items",
                List.of(Map.of("id", "upper", "kind", "table", "x", 4, "z", -10, "level", 1)))));
        assertThat(layout.valid(new Vec3(4, 0, -10), false)).isTrue();
        assertThat(layout.valid(new Vec3(4, layout.geometry().path("mezzanine").path("height").asDouble(), -10), false)).isFalse();
    }

    @Test
    void raisedRotatedSeatCanOnlyBeReachedFromItsOwnFloor() {
        RoomLayout layout = readFixture(1, mapper.valueToTree(Map.of("version", 12, "template", "lounge", "items",
                List.of(Map.of("id", "sofa", "kind", "sofa", "x", 0, "z", -6.1, "level", 1,
                        "rotation", 1, "scaleX", 1.2, "scaleY", 2, "scaleZ", 1.5)))));
        RoomAsset seat = layout.asset("sofa", "seatable");
        double floor = layout.geometry().path("mezzanine").path("height").asDouble();
        Vec3 approach = new Vec3(1.6, floor, -6.1);

        assertThat(layout.valid(approach, false)).isTrue();
        assertThat(seat.seatPositions()).isEmpty();
        assertThat(seat.seatReachable(approach, 0)).isTrue();
        assertThat(seat.seatReachable(new Vec3(1.6, 0, -6.1), 0)).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {"[]", "{}", "null", "7", "[[0,0]]", "[[0,0],[1]]", "[[0,0],[1,\"2\"]]",
            "{\"first\":[0,0],\"second\":[1,1]}"})
    void rejectsMalformedDeclaredSeatPositions(String positions) {
        assertThatThrownBy(() -> sofaWithSeatPositions(positions)).hasMessage("INVALID_LAYOUT");
    }

    @Test
    void catalogMayActivateFewerSeatsThanThePhysicalPositions() {
        RoomAsset sofa = sofaWithSeatPositions("[[-3,0],[0,0],[3,0]]");

        assertThat(sofa.seatCount()).isEqualTo(2);
        assertThat(sofa.seatPositions()).hasSize(3);
        var approach = sofa.world(new Vec3(0, 0, 1));
        assertThat(sofa.seatReachable(approach, 1)).isTrue();
        assertThat(sofa.seatReachable(approach, 0)).isFalse();
        assertThat(sofa.seatReachable(sofa.world(new Vec3(3, 0, 1)), 2)).isFalse();
    }

    private RoomAsset sofaWithSeatPositions(String positions) {
        var blueprint = TestBlueprints.runtime("11:lounge");
        JsonNode furniture = TestBlueprints.FURNITURE.deepCopy();
        ObjectNode interaction = (ObjectNode) furniture.path("sofa").path("interaction");
        interaction.put("seatCount", 2);
        interaction.set("seatPositions", mapper.readTree(positions));
        return catalog.read(1, 1, blueprint.defaultRoom(), blueprint, furniture, TestBlueprints.PORTABLE_ITEMS)
                .asset("sofa", "seatable");
    }

    @Test
    void readsLoftGeometryOnlyForSavedVersionTwelveLounges() {
        RoomLayout defaultLayout = readFixture(0, null);
        RoomLayout savedLayout = readFixture(1, mapper.valueToTree(Map.of(
                "version", 12, "template", "lounge", "items", List.of())));

        assertThat(defaultLayout.geometry()).isEqualTo(empty("lounge").geometry());
        assertThat(savedLayout.geometry().path("stairs").path("steps").asInt()).isPositive();
        assertThat(defaultLayout.geometry().path("stairs").isObject()).isFalse();
    }

    @Test
    void legacyLayoutsRequireAnExplicitEditorSave() {
        assertThatThrownBy(() -> readFixture(1, mapper.valueToTree(Map.of("version", 8, "template", "lounge", "items", List.of()))))
                .hasMessage("LAYOUT_UPGRADE_REQUIRED");
    }

    private RoomLayout empty(String template) {
        return readFixture(1, mapper.valueToTree(Map.of("version", 11, "template", template, "items", List.of())));
    }

    private RoomLayout readFixture(long revision, JsonNode room) {
        String key = room == null ? "11:lounge" : room.path("version").asInt() + ":" + room.path("template").asString();
        var blueprint = TestBlueprints.runtime(key);
        return catalog.read(revision, 1, blueprint.document(room), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
    }

    @Test
    void pinnedBlueprintDeterminesWhetherTheLoftIsWalkable() {
        var room = mapper.valueToTree(Map.of("version", 11, "template", "lounge", "items", List.of()));
        var flat = TestBlueprints.runtime("11:lounge");
        var loft = TestBlueprints.runtime("12:lounge");
        var mezzanine = loft.geometry().path("mezzanine");
        var upperFloor = new Vec3(
                (mezzanine.path("minX").asDouble() + mezzanine.path("maxX").asDouble()) / 2,
                mezzanine.path("height").asDouble(),
                (mezzanine.path("minZ").asDouble() + mezzanine.path("maxZ").asDouble()) / 2);

        assertThat(catalog.read(9, 1, room, flat, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS).floorAt(upperFloor)).isZero();
        assertThat(catalog.read(9, 1, room, loft, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS).floorAt(upperFloor)).isEqualTo(upperFloor.y());
    }

    @Test
    void unsavedRoomUsesTheProvidedBlueprintWithDefaultFurniture() {
        var blueprint = TestBlueprints.runtime("11:lounge");
        var layout = catalog.read(0, 1, blueprint.document(null), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        assertThat(layout.geometry()).isEqualTo(blueprint.geometry());
        assertThat(blueprint.defaultRoom().path("items").size()).isEqualTo(24);
        assertThat(layout.assets()).containsKeys("meeting-table", "sofa", "entrance-bench", "room-general-light-switch");
        assertThat(TestBlueprints.runtime("12:lounge").defaultRoom().path("items").size()).isEqualTo(32);
        assertThat(layout.revision()).isZero();
    }

    @Test
    void environmentFurnitureDeterminesBlockingAndAttachedHeightEvenWhenRetired() {
        var room = mapper.readTree("""
                {"version":11,"items":[{"id":"p","kind":"table","x":0,"z":0},
                  {"id":"c","kind":"propCup","parentId":"p","surfaceIndex":0}]}
                """);
        var furniture = mapper.readTree("""
                {"table":{"width":8,"depth":6,"height":4,"surfaces":[3.7],"placeable":false},
                 "propCup":{"width":0.32,"depth":0.3,"height":0.2,"surfaces":[]}}
                """);
        var blueprint = new BlueprintRuntime(TestBlueprints.geometry("11:lounge"), new Vec3(4, 0, 6), room);
        var layout = catalog.read(37, 1, blueprint.document(room), blueprint, furniture, TestBlueprints.PORTABLE_ITEMS);
        assertThat(layout.arrival()).isEqualTo(new Vec3(4, 0, 6));
        assertThat(layout.revision()).isEqualTo(37);
        assertThat(layout.assets().get("p").blocks(new Vec3(3, 0, 0))).isTrue();
        assertThat(layout.assets().get("c").position().y()).isEqualTo(3.7);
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

}

package com.project.jarihana.realtime.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.jarihana.realtime.layout.RoomLayout;
import com.project.jarihana.realtime.room.domain.ParticipantState;
import com.project.jarihana.realtime.room.domain.RoomPlay;
import com.project.jarihana.realtime.room.domain.RoomState;
import com.project.jarihana.realtime.room.domain.Vec3;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import tools.jackson.databind.json.JsonMapper;

class RoomPlayTest {
    private final RoomState room = TestRooms.room();

    @BeforeEach
    void join() {
        for (String id : new String[]{"thrower", "near", "far"}) room.join(TestRooms.admission(id), id, 1000);
        stand("thrower", 10, 10);
        stand("near", 10, 9.2);
        stand("far", 10, 8.6);
    }

    @Test
    void punchChoosesTheClosestConnectedStandingAvatarInFront() {
        var actor = room.actor("thrower", "thrower");
        var hit = room.play("PUNCH", 0, actor, id -> true, 1000);
        assertThat(hit.kind()).isEqualTo("PUNCH");
        assertThat(hit.targetId()).isEqualTo("near");
        assertThat(room.play("PUNCH", 0, actor, Set.of("far")::contains, 2000).targetId()).isEqualTo("far");
        stand("near", 10, 10.6);
        var far = room.actor("far", "far");
        room.put(far.sit(new ParticipantState.Seat("sofa", 0), far.position()));
        assertThat(room.play("PUNCH", 0, actor, id -> true, 3000).targetId()).isNull();
    }

    @ParameterizedTest
    @CsvSource({"PUNCH, PUNCH, 450", "PUNCH, THROW_SNOWBALL, 450",
            "THROW_SNOWBALL, PUNCH, 480", "THROW_SNOWBALL, THROW_SNOWBALL, 480"})
    void previousActionControlsWhenTheNextAnimationCanStart(String first, String next, long duration) {
        var actor = room.actor("thrower", "thrower");
        room.play(first, 0, actor, id -> true, 1000);
        assertThatThrownBy(() -> room.play(next, 0, actor, id -> true, 1000)).hasMessage("COOLDOWN");
        assertThatThrownBy(() -> room.play(next, 0, actor, id -> true, 1000 + duration - 1)).hasMessage("COOLDOWN");
        assertThat(room.play(next, 0, actor, id -> true, 1000 + duration).at()).isEqualTo(1000 + duration);
    }

    @Test
    void playActionsRequireStandingEmptyHanded() {
        var actor = room.actor("thrower", "thrower");
        room.put(actor.hold("cup"));
        assertThatThrownBy(() -> room.play("THROW_SNOWBALL", 0, room.actor("thrower", "thrower"), id -> true, 2000)).hasMessage("HANDS_FULL");
        room.put(actor.sit(new ParticipantState.Seat("sofa", 0), actor.position()));
        assertThatThrownBy(() -> room.play("PUNCH", 0, room.actor("thrower", "thrower"), id -> true, 2000)).hasMessage("SEATED");
    }

    @Test
    void delayedTickSweepsTheFlightAndHitsOnlyTheFirstAvatar() {
        var actor = room.actor("thrower", "thrower");
        stand("near", 10, 8.1);
        stand("far", 10, 7.5);
        var launch = room.play("THROW_SNOWBALL", 0, actor, id -> true, 1000);
        assertThat(launch.kind()).isEqualTo("SNOWBALL_THROW");
        assertThat(launch.velocity().z()).isNegative();
        assertThat(tickPlay(1100, id -> true)).isEmpty();
        assertThat(tickPlay(2000, id -> true)).singleElement().satisfies(end -> {
            assertThat(end.kind()).isEqualTo("SNOWBALL_END");
            assertThat(end.id()).isEqualTo(launch.id());
            assertThat(end.targetId()).isEqualTo("near");
            assertThat(end.at()).isBetween(1100L, 1300L);
        });
        assertThat(tickPlay(2100, id -> true)).isEmpty();
        assertThat(room.actor("near", "near").position()).isEqualTo(new Vec3(10, 0, 8.1));
        assertThat(room.items()).isEmpty();
    }

    @Test
    void christmasSnowballReturnsOnlyTheHitAvatarBeforePublishing() {
        var standard = TestRooms.layout(1, 0);
        var geometry = JsonMapper.builder().build().createObjectNode();
        standard.geometry().properties().forEach(field -> geometry.set(field.getKey(), field.getValue()));
        geometry.putObject("christmasScenery");
        var layout = new RoomLayout(2, standard.catalogGeneration(), standard.assets(), geometry,
                standard.arrival(), standard.itemRules());
        room.replaceLayout(layout, 1000);
        var thrower = room.actor("thrower", "thrower");
        var near = room.actor("near", "near");
        var far = room.actor("far", "far");

        assertThat(room.play("PUNCH", 0, thrower, id -> true, 1000).targetId()).isEqualTo("near");
        assertThat(room.actor("near", "near")).isEqualTo(near);
        room.play("THROW_SNOWBALL", 0, thrower, id -> true, 1500);
        assertThat(room.tickPlay(2200, id -> true, events -> {
            assertThat(room.snowballReturnTargets(events)).containsExactly("near");
            assertThat(room.actor("near", "near").position()).isEqualTo(layout.spawn());
            assertThat(room.actor("thrower", "thrower")).isEqualTo(thrower);
            assertThat(room.actor("far", "far")).isEqualTo(far);
        })).isTrue();
    }

    @Test
    void steppingAsideBeforeContactLetsTheBallLand() {
        stand("near", 10, 7.5);
        stand("far", 16, 7.5);
        room.play("THROW_SNOWBALL", 0, room.actor("thrower", "thrower"), id -> true, 1000);
        assertThat(tickPlay(1100, id -> true)).isEmpty();
        stand("near", 11, 7.5);
        assertThat(tickPlay(2000, id -> true)).singleElement().satisfies(end -> {
            assertThat(end.targetId()).isNull();
            assertThat(end.position().y()).isZero();
        });
        assertThat(room.items()).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({"-100, 3.02, 1.05", "0, 10.18, 1.87", "100, 12.68, 3.66"})
    void throwAngleDeterminesRangeAndPeakWithinItsLifetime(double pitch, double range, double peak) {
        var launch = room.play("THROW_SNOWBALL", pitch, room.actor("thrower", "thrower"), id -> false, 1000);
        double rise = Math.pow(Math.max(0, launch.velocity().y()), 2) / 36;
        assertThat(launch.position().y() + rise).isBetween(peak - 0.01, peak + 0.01);
        assertThat(tickPlay(2700, id -> false)).singleElement().satisfies(end -> {
            assertThat(end.at()).isBetween(1000L, 2600L);
            assertThat(end.position().y()).isZero();
            assertThat(launch.position().z() - end.position().z()).isBetween(range - 0.01, range + 0.15);
        });
    }

    @ParameterizedTest
    @CsvSource({"4.0, 1.7, 2", "9.4, 0, 0.9"})
    void levelThrowCanHitTheHeadOnTheArcAndLegsAtADistance(double distance, double minY, double maxY) {
        stand("far", 10, 10 - distance);
        room.play("THROW_SNOWBALL", 0, room.actor("thrower", "thrower"), Set.of("far")::contains, 1000);
        assertThat(tickPlay(2500, Set.of("far")::contains)).singleElement().satisfies(end -> {
            assertThat(end.targetId()).isEqualTo("far");
            assertThat(end.position().y()).isBetween(minY, maxY);
        });
    }

    @Test
    void highLobPassesOverANearbyHeadAndHitsTheDistantAvatarOnDescent() {
        stand("near", 10, 4.5);
        stand("far", 10, -2.1);
        room.play("THROW_SNOWBALL", 1, room.actor("thrower", "thrower"), id -> true, 1000);
        assertThat(tickPlay(2600, id -> true)).singleElement().satisfies(end -> assertThat(end.targetId()).isEqualTo("far"));
    }

    @Test
    void ballClearsLowFurnitureButCollidesWhenAimedAtIt() {
        var layout = room.layout();
        room.replaceLayout(new RoomLayout(2, layout.catalogGeneration(), Map.of("table", layout.assets().get("table")),
                layout.geometry(), layout.arrival(), layout.itemRules()), 1000);
        stand("thrower", 0, 4);
        stand("near", 0, -4.5);
        var actor = room.actor("thrower", "thrower");
        room.play("THROW_SNOWBALL", 0, actor, id -> true, 1000);
        assertThat(tickPlay(1900, id -> true)).singleElement().satisfies(end -> assertThat(end.targetId()).isEqualTo("near"));
        room.play("THROW_SNOWBALL", -1, actor, id -> true, 2000);
        assertThat(tickPlay(2900, id -> true)).singleElement().satisfies(end -> {
            assertThat(end.targetId()).isNull();
            assertThat(end.position().y()).isBetween(0.1, layout.assets().get("table").height() + 0.12);
        });
    }

    @Test
    void overlappingLobsSurviveADelayedTickAndFitTheWireBatchLimit() {
        var crowded = new RoomState("7", TestRooms.layout(1, 0), 101, 100);
        for (int i = 0; i < 101; i++) {
            String id = String.valueOf(i);
            crowded.join(TestRooms.admission(id), id, 1000);
            crowded.put(crowded.actor(id, id).stand(new Vec3(10, 0, 10), 1000));
        }
        var ids = new ArrayList<String>();
        for (long time : List.of(1000L, 1480L, 1960L, 2440L)) {
            for (var actor : crowded.participants()) {
                ids.add(crowded.play("THROW_SNOWBALL", 1, actor, member -> false, time).id());
            }
        }
        var batches = new ArrayList<Integer>();
        var sequences = new ArrayList<Long>();
        var ended = new ArrayList<String>();
        crowded.tickPlay(4100, member -> false, batch -> {
            batches.add(batch.size());
            sequences.add((long) crowded.context("ROOM_STATE", "0", "0", 4100).get("controlSeq"));
            for (var event : batch) ended.add(event.id());
        });
        assertThat(batches).containsExactly(200, 200, 4);
        assertThat(sequences).containsExactly(sequences.getFirst(), sequences.getFirst() + 1, sequences.getFirst() + 2);
        assertThat(ended).containsExactlyInAnyOrderElementsOf(ids);
    }

    @Test
    void wallBeforeTargetBlocksBothActionsAndTargetBeforeWallCanBeHit() {
        var old = room.layout();
        var geometry = JsonMapper.builder().build().readTree("""
                {"building":{"minX":-20,"maxX":20,"minZ":-20,"maxZ":20},
                 "walls":[{"x":10,"z":9.2,"width":2,"depth":0.2}]}
                """);
        room.replaceLayout(new RoomLayout(2, old.catalogGeneration(), old.assets(), geometry, old.arrival(), old.itemRules()), 1000);
        stand("near", 10, 8.5);
        stand("far", 12, 8);
        var actor = room.actor("thrower", "thrower");
        assertThat(room.play("PUNCH", 0, actor, id -> true, 1000).targetId()).isNull();
        room.play("THROW_SNOWBALL", 0, actor, id -> true, 2000);
        assertThat(tickPlay(3000, id -> true)).singleElement().satisfies(end -> {
            assertThat(end.targetId()).isNull();
            assertThat(end.position().z()).isGreaterThan(9.2);
            assertThat(end.position().y()).isPositive();
        });
        stand("near", 10, 9.65);
        room.play("THROW_SNOWBALL", 0, actor, id -> true, 3000);
        assertThat(tickPlay(4000, id -> true)).singleElement().satisfies(end -> assertThat(end.targetId()).isEqualTo("near"));
    }

    @Test
    void participantsOnUpperFloorOrDisconnectedAreNotTargets() {
        var old = room.layout();
        var geometry = JsonMapper.builder().build().readTree("""
                {"building":{"minX":-20,"maxX":20,"minZ":-20,"maxZ":20},
                 "mezzanine":{"minX":8,"maxX":12,"minZ":7,"maxZ":11,"height":3}}
                """);
        room.replaceLayout(new RoomLayout(2, old.catalogGeneration(), old.assets(), geometry, old.arrival(), old.itemRules()), 1000);
        room.put(room.actor("near", "near").stand(new Vec3(10, 3, 9.2), 1000));
        stand("far", 10, 9.0);
        var actor = room.actor("thrower", "thrower");
        var online = Set.of("thrower", "near");
        assertThat(room.play("PUNCH", 0, actor, online::contains, 1000).targetId()).isNull();
        room.play("THROW_SNOWBALL", 0, actor, online::contains, 2000);
        assertThat(tickPlay(3000, online::contains)).singleElement().satisfies(end -> {
            assertThat(end.targetId()).isNull();
            assertThat(end.position().y()).isZero();
        });
    }

    @Test
    void layoutChangeDiscardsFlightsFromPreviousRevision() {
        room.play("THROW_SNOWBALL", 0, room.actor("thrower", "thrower"), id -> true, 1000);
        room.replaceLayout(TestRooms.layout(2, 0), 1010);
        assertThat(tickPlay(2000, id -> true)).isEmpty();
    }

    private List<RoomPlay.Event> tickPlay(long now, Predicate<String> connected) {
        List<RoomPlay.Event> events = new ArrayList<>();
        room.tickPlay(now, connected, events::addAll);
        return events;
    }

    private void stand(String id, double x, double z) {
        room.put(room.actor(id, id).stand(new Vec3(x, 0, z), 1000));
    }
}

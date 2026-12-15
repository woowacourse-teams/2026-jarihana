package com.project.jarihana.realtime.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.project.jarihana.realtime.layout.AssetFootprint;
import com.project.jarihana.realtime.layout.LayoutCatalog;
import com.project.jarihana.realtime.layout.RoomAsset;
import com.project.jarihana.realtime.layout.RoomLayout;
import com.project.jarihana.realtime.layout.TestBlueprints;
import com.project.jarihana.realtime.room.domain.ItemState;
import com.project.jarihana.realtime.room.domain.RoomState;
import com.project.jarihana.realtime.room.domain.Vec3;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

class InteractionStateTest {
    private RoomState room;

    @BeforeEach
    void join() {
        room = TestRooms.room();
        room.join(TestRooms.admission("1"), "a", 1000);
        room.join(TestRooms.admission("2"), "b", 1000);
    }

    @ParameterizedTest
    @ValueSource(ints = {13, 14})
    void rightStairsReachAllExtendedSeatsAndPublishTheirActualPositionsToOlderClients(int version) {
        var blueprint = TestBlueprints.runtime(version + ":startrack");
        var layout = new LayoutCatalog().read(1, 1, blueprint.defaultRoom(), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        room = new RoomState("7", layout, 10, 100);
        room.join(TestRooms.admission("1"), "a", 1000);
        moveTo(-12, -4);
        moveTo(10.4, -4);
        moveTo(10.4, upperAisle(10.4));
        double fromX = 10.4;
        var mapper = JsonMapper.builder().build();
        record Ticket(String id, int slot, double x, double yaw) {}
        for (var ticket : List.of(new Ticket("landing-bench", 0, 10.4, 2.645169900185),
                new Ticket("wing-bench", 1, 12, 2.582993338246), new Ticket("wing-bench", 0, 13.6, 2.525295716194))) {
            for (double x = fromX + 0.08; x < ticket.x(); x += 0.08) moveTo(x, upperAisle(x));
            moveTo(ticket.x(), upperAisle(ticket.x()));
            var approach = room.participants().getFirst().position();
            assertThat(approach.y()).isCloseTo(1.68, org.assertj.core.data.Offset.offset(0.00001));
            var asset = layout.asset(ticket.id(), "seatable");
            assertThat(asset.interactionFloor()).isCloseTo(1.68, org.assertj.core.data.Offset.offset(0.00001));
            assertThat(asset.seatReachable(new Vec3(approach.x(), 0, approach.z()), ticket.slot())).isFalse();
            long now = 1000 + room.participants().getFirst().lastMoveSeq() * 100;
            room.command("1", "a", Map.of("action", "SIT", "assetId", ticket.id(), "slot", ticket.slot()), now);
            var modern = mapper.valueToTree(room.snapshot("ROOM_STATE", "1", "a", now, true)).path("participants").get(0);
            assertThat(modern.path("seat").path("assetId").asString()).isEqualTo(ticket.id());
            assertThat(modern.path("seat").path("slot").asInt()).isEqualTo(ticket.slot());
            assertThat(modern.path("position")).isEqualTo(mapper.valueToTree(approach));
            var legacy = mapper.valueToTree(room.snapshot("ROOM_STATE", "1", "a", now, false)).path("participants").get(0);
            assertThat(legacy.path("seat").path("approach")).isEqualTo(mapper.valueToTree(approach));
            assertThat(legacy.path("position").path("x").asDouble()).isCloseTo(ticket.x(), org.assertj.core.data.Offset.offset(0.00001));
            assertThat(legacy.path("position").path("z").asDouble()).isCloseTo(upperAisle(ticket.x()) + 0.97 - 0.14,
                    org.assertj.core.data.Offset.offset(0.00001));
            assertThat(legacy.path("position").path("y").asDouble()).isCloseTo(1.84, org.assertj.core.data.Offset.offset(0.00001));
            assertThat(legacy.path("yaw").asDouble()).isCloseTo(ticket.yaw() - Math.PI, org.assertj.core.data.Offset.offset(0.00001));
            room.command("1", "a", Map.of("action", "STAND"), now);
            assertThat(room.participants().getFirst().position()).isEqualTo(approach);
            fromX = ticket.x();
        }
    }

    @ParameterizedTest
    @ValueSource(ints = {15, 16})
    void allPlankAndStairLandingSlotsCanBeOccupiedAtOnceAndProjectDistinctLegacyPositions(int version) {
        var blueprint = TestBlueprints.runtime(version + ":startrack");
        var layout = new LayoutCatalog().read(1, 1, blueprint.defaultRoom(), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        room = new RoomState("7", layout, 40, 100);
        int number = 0;
        var fixedSeatIds = blueprint.geometry().path("fixedItems").valueStream().map(item -> item.path("id").asString())
                .filter(id -> layout.assets().get(id).has("seatable")).toList();
        for (String id : fixedSeatIds) {
            var plank = layout.asset(id, "seatable");
            for (int slot = 0; slot < plank.seatCount(); slot++) {
                String member = Integer.toString(++number);
                var local = plank.seatPositions().get(slot);
                Vec3 onPlank = plank.world(new Vec3(local.x(), plank.platformHeight(), local.z()));
                assertThat(layout.valid(onPlank, false)).as("%s slot %d", id, slot).isTrue();
                room.join(TestRooms.admission(member), "tab", 1000);
                room.put(room.actor(member, "tab").stand(onPlank, 1000));
                room.command(member, "tab", Map.of("action", "SIT", "assetId", id, "slot", slot), 1000);
            }
        }
        var participants = room.participants();
        int expected = version == 15 ? 33 : 36;
        assertThat(participants).hasSize(expected);
        assertThat(participants).extracting(p -> p.seat()).doesNotHaveDuplicates().doesNotContainNull();
        var legacy = JsonMapper.builder().build().valueToTree(room.snapshot("ROOM_STATE", "1", "tab", 1000, false))
                .path("participants");
        assertThat(legacy.valueStream().map(p -> p.path("position")).distinct().count()).isEqualTo(expected);
        assertThat(legacy.get(0).path("position").path("y").asDouble()).isCloseTo(0.085, org.assertj.core.data.Offset.offset(1e-6));
        assertThatThrownBy(() -> room.command("2", "tab", Map.of("action", "SIT", "assetId", "bench-front", "slot", 0), 1000))
                .hasMessage("OCCUPIED");
    }

    @ParameterizedTest
    @ValueSource(strings = {"step-left-7", "step-right-7", "step-left-12", "landing-bench"})
    void walkToTheLandingSitStandAndDescend(String id) {
        var blueprint = TestBlueprints.runtime("16:startrack");
        var layout = new LayoutCatalog().read(1, 1, blueprint.defaultRoom(), blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        room = new RoomState("7", layout, 10, 100);
        room.join(TestRooms.admission("1"), "a", 1000);
        var seat = layout.asset(id, "seatable");
        var anchor = seat.world(seat.seatPositions().getFirst());
        moveTo(-12, -4.5);
        moveTo(anchor.x(), -4.5);
        moveTo(anchor.x(), anchor.z());
        long now = 1000 + room.actor("1", "a").lastMoveSeq() * 100;
        assertThat(room.actor("1", "a").position().y()).isEqualTo(seat.interactionFloor());
        room.command("1", "a", Map.of("action", "SIT", "assetId", id, "slot", 0), now);
        assertThat(room.actor("1", "a").seat().assetId()).isEqualTo(id);
        room.command("1", "a", Map.of("action", "STAND"), now);
        moveTo(anchor.x(), -4.5);
        assertThat(room.actor("1", "a").position().y()).isZero();
    }

    private static double upperAisle(double x) {
        return 4.15 - 2.4 * Math.pow(x / 9.6, 2) - 0.97;
    }

    private void moveTo(double targetX, double targetZ) {
        var actor = room.participants().getFirst();
        var from = actor.position();
        int count = (int) Math.ceil(Math.hypot(targetX - from.x(), targetZ - from.z()) / 0.15);
        for (int i = 1; i <= count; i++) {
            double x = from.x() + (targetX - from.x()) * i / count, z = from.z() + (targetZ - from.z()) * i / count;
            double y = room.layout().floorAt(new Vec3(x, from.y(), z));
            long seq = actor.lastMoveSeq() + i;
            assertThat(room.layout().valid(new Vec3(x, y, z), false)).as("walk to (%.3f, %.3f) at %.3f", x, z, y).isTrue();
            room.move("1", "a", seq, Map.of("x", x, "y", y, "z", z, "yaw", 0, "locomotion", "walking"), 1000 + seq * 100);
        }
    }

    @Test
    void onlyOneParticipantCanPickUpAnInstance() {
        command("TAKE", "assetId", "shelf", "kind", "cookie");
        String id = held();
        command("DROP");
        room.command("2", "b", Map.of("action", "PICKUP", "itemId", id), 1200);
        assertThatThrownBy(() -> command("PICKUP", "itemId", id)).hasMessage("OCCUPIED");
        assertThat(room.item(id).holderId()).isEqualTo("2");
    }

    @Test
    void staleHeldItemCommandDoesNotConsumeReplacement() {
        command("TAKE", "assetId", "shelf", "kind", "cookie");
        String old = held();
        command("DROP");
        command("TAKE", "assetId", "shelf", "kind", "tea");
        String replacement = held();
        assertThatThrownBy(() -> command("CONSUME", "itemId", old)).hasMessage("STALE_ITEM");
        assertThat(room.item(replacement).remaining()).isEqualTo(1);
    }

    @Test
    void catalogConsumptionTurnsDrinkIntoTheSameEmptyCup() {
        command("TAKE", "assetId", "shelf", "kind", "tea");
        String id = held();
        command("CONSUME"); command("CONSUME"); command("CONSUME");
        assertThat(held()).isEqualTo(id);
        assertThat(room.item(id).kind()).isEqualTo("cup");
        assertThat(room.item(id).remaining()).isZero();
        command("RETURN", "assetId", "shelf");
        command("TAKE", "assetId", "shelf", "kind", "cup");
        assertThat(held()).isEqualTo(id);
    }

    @Test
    void surfaceHasOneOwnerPerSlotAndRejectsStorageOnlyIndexes() {
        command("TAKE", "assetId", "shelf", "kind", "cookie");
        String id = held();
        command("PLACE", "assetId", "shelf", "slot", 1);
        assertThat(room.item(id).assetId()).isEqualTo("shelf");
        assertThat(room.item(id).slot()).isEqualTo(1);
        assertThat(room.item(id).position()).isNull();
        room.command("2", "b", Map.of("action", "TAKE", "assetId", "shelf", "kind", "cookie"), 1200);
        assertThatThrownBy(() -> room.command("2", "b", Map.of("action", "PLACE", "assetId", "shelf", "slot", 1), 1200)).hasMessage("OCCUPIED");
        assertThatThrownBy(() -> room.command("2", "b", Map.of("action", "PLACE", "assetId", "shelf", "slot", 4), 1200)).hasMessage("INVALID_SLOT");
    }

    @Test
    void sameIndexCanHoldAStoredAndASurfaceItemIndependently() {
        command("TAKE", "assetId", "shelf", "kind", "cookie");
        String placed = held();
        command("PLACE", "assetId", "shelf", "slot", 0);
        command("TAKE", "assetId", "shelf", "kind", "cup");
        String stored = held();
        command("RETURN", "assetId", "shelf");

        assertThat(room.item(placed).slot()).isZero();
        assertThat(room.item(stored).slot()).isZero();
        assertThat(room.item(placed).location()).isEqualTo(ItemState.Location.SURFACE);
        assertThat(room.item(stored).location()).isEqualTo(ItemState.Location.STORAGE);
        assertThat(wireItem(placed).position()).isNotNull();
        assertThat(wireItem(stored).position()).isNotNull();
        command("PICKUP", "itemId", stored);
        assertThat(held()).isEqualTo(stored);
        assertThat(room.item(placed).location()).isEqualTo(ItemState.Location.SURFACE);
    }

    @Test
    void changedSurfacePreservesItsSlotReferenceInSnapshots() {
        command("TAKE", "assetId", "shelf", "kind", "cookie");
        String id = held();
        command("PLACE", "assetId", "table", "slot", 0);
        Map<String, RoomAsset> assets = new LinkedHashMap<>(room.layout().assets());
        RoomAsset old = assets.get("table");
        assets.put("table", moved(old, new Vec3(8, 0, 8), 1, 2));
        ItemState attached = room.item(id);
        assertThat(wireItem(id).position()).isEqualTo(new Vec3(0, 0.9, 1.105));
        replace(assets);
        assertThat(room.item(id)).isEqualTo(attached);
        assertThat(wireItem(id).position()).isEqualTo(new Vec3(8.105, 1.8, 8));
    }

    @Test
    void tallShelfCanBeReachedFromItsOwnFloor() {
        Map<String, RoomAsset> assets = new LinkedHashMap<>(room.layout().assets());
        RoomAsset tall = moved(assets.get("shelf"), new Vec3(1, 0, 0), 0, 2);
        assets.put(tall.id(), tall);
        replace(assets);

        command("TAKE", "assetId", "shelf", "kind", "cup");
        String id = held();
        command("PLACE", "assetId", "shelf", "slot", 3);
        assertThat(wireItem(id).slot()).isEqualTo(3);
        command("PICKUP", "itemId", id);
        assertThat(held()).isEqualTo(id);
    }

    @Test
    void removingFurnitureRemovesItsAttachmentsButPreservesItemsSourcedThere() {
        command("TAKE", "assetId", "machine", "kind", "cup");
        command("PLACE", "assetId", "shelf", "slot", 0);
        command("TAKE", "assetId", "shelf", "kind", "cup");
        command("RETURN", "assetId", "shelf");
        command("TAKE", "assetId", "shelf", "kind", "cookie");
        String dropped = held();
        command("DROP");
        command("TAKE", "assetId", "shelf", "kind", "cookie");
        String thrown = held();
        command("THROW");
        command("TAKE", "assetId", "shelf", "kind", "tea");
        String inHand = held();
        commandFor("2", "b", "TAKE", "assetId", "shelf", "kind", "cookie");
        String placedElsewhere = room.participants().get(1).heldItemId();
        commandFor("2", "b", "PLACE", "assetId", "table", "slot", 0);
        Map<String, RoomAsset> assets = new LinkedHashMap<>(room.layout().assets());
        assets.remove("shelf");
        replace(assets);
        assertThat(room.items()).extracting(ItemState::id).containsExactlyInAnyOrder(dropped, thrown, inHand, placedElsewhere);
        assertThat(room.item(dropped).location()).isEqualTo(ItemState.Location.WORLD);
        assertThat(room.item(thrown).location()).isEqualTo(ItemState.Location.THROWN);
        assertThat(room.item(inHand).holderId()).isEqualTo("1");
        assertThat(room.item(placedElsewhere).assetId()).isEqualTo("table");
        assertThat(room.items()).extracting(ItemState::sourceAssetId).containsOnly("shelf");
    }

    @Test
    void deletingProducerCancelsCompletionAndRemovesItsCup() {
        command("TAKE", "assetId", "machine", "kind", "cup");
        String id = held();
        command("PRODUCE", "assetId", "machine", "kind", "coffee", "itemId", id);
        assertThat(room.assetState("machine").production()).isNotNull();
        Map<String, RoomAsset> assets = new LinkedHashMap<>(room.layout().assets());
        assets.remove("machine"); replace(assets);
        room.tick(10000);
        assertThat(room.items()).isEmpty();
        assertThat(room.assetStates()).doesNotContainKey("machine");
    }

    @Test
    void movingProducerCancelsCompletionAtNewSurface() {
        command("TAKE", "assetId", "machine", "kind", "cup");
        String id = held();
        command("PRODUCE", "assetId", "machine", "kind", "latte", "itemId", id);
        Map<String, RoomAsset> assets = new LinkedHashMap<>(room.layout().assets());
        assets.put("machine", moved(assets.get("machine"), new Vec3(8, 0, 8), 0, 1));
        replace(assets); room.tick(10000);
        assertThat(room.item(id).kind()).isEqualTo("cup");
        assertThat(room.item(id).slot()).isZero();
        assertThat(wireItem(id).assetId()).isEqualTo("machine");
        assertThat(wireItem(id).position()).isEqualTo(new Vec3(8, 0.96, 8.105));
        assertThat(room.assetState("machine").production()).isNull();
    }

    @Test
    void producerCompletesOnceAndCupCannotBeStolenDuringProduction() {
        command("TAKE", "assetId", "machine", "kind", "cup");
        String id = held();
        command("PRODUCE", "assetId", "machine", "kind", "coffee", "itemId", id);
        assertThatThrownBy(() -> command("PICKUP", "itemId", id)).hasMessage("BUSY");
        room.tick(5200); room.tick(6000);
        assertThat(room.items()).hasSize(1);
        assertThat(room.item(id).kind()).isEqualTo("coffee");
        assertThat(room.item(id).remaining()).isEqualTo(1);
    }

    @Test
    void ruleRefreshRemovesInvalidAttachmentsAndCancelsAChangedProducer() {
        command("TAKE", "assetId", "shelf", "kind", "cup");
        String placed = held();
        command("PLACE", "assetId", "shelf", "slot", 3);
        command("TAKE", "assetId", "shelf", "kind", "tea");
        String stored = held();
        command("RETURN", "assetId", "shelf");
        command("TAKE", "assetId", "machine", "kind", "cup");
        String cup = held();
        command("PRODUCE", "assetId", "machine", "kind", "coffee");

        var furniture = TestBlueprints.FURNITURE.deepCopy();
        var pantry = furniture.path("pantryShelf").path("interaction");
        ((ObjectNode) pantry.path("surface")).put("slots", 1);
        ((ObjectNode) pantry.path("storage")).putArray("kinds").add("cup");
        var producer = (ObjectNode) furniture.path("cafeCounter").path("interaction").path("producer");
        producer.putArray("kinds").add("latte");
        room.replaceLayout(TestRooms.layout(1, 0, 2, furniture), 1300);
        room.tick(5200);

        assertThat(room.items()).extracting(ItemState::id).containsExactly(cup).doesNotContain(placed, stored);
        assertThat(room.item(cup).kind()).isEqualTo("cup");
        assertThat(room.assetState("machine").production()).isNull();
        assertThatThrownBy(() -> room.command("1", "a", Map.of("action", "TAKE", "assetId", "shelf", "kind", "tea"), 5300))
                .hasMessage("INVALID_ITEM_KIND");
        assertThatThrownBy(() -> room.command("1", "a",
                Map.of("action", "PRODUCE", "assetId", "machine", "kind", "coffee", "itemId", cup), 5300))
                .hasMessage("INVALID_ITEM_KIND");
        room.command("1", "a", Map.of("action", "PRODUCE", "assetId", "machine", "kind", "latte", "itemId", cup), 5300);
        room.tick(10000);
        assertThat(room.item(cup).kind()).isEqualTo("latte");
    }

    @Test
    void portableRuleRefreshReconcilesHeldItemsAndInFlightThrowsWithoutChangingTheLayoutRevision() {
        command("TAKE", "assetId", "shelf", "kind", "cookie");
        String cookie = held();
        command("THROW");
        command("TAKE", "assetId", "shelf", "kind", "tea");
        String tea = held();
        command("SIT", "assetId", "sofa", "slot", 0);
        command("POSE", "pose", "drinking");
        commandFor("2", "b", "TAKE", "assetId", "shelf", "kind", "cup");
        String cup = room.participants().stream().filter(actor -> actor.memberId().equals("2")).findFirst().orElseThrow().heldItemId();

        var items = TestBlueprints.PORTABLE_ITEMS.deepCopy();
        ((ObjectNode) items.path("cookie")).put("throwable", false);
        ((ObjectNode) items.path("cup")).put("portable", false);
        ((ObjectNode) items.path("tea")).put("consumable", false);
        assertThat(room.replaceLayout(TestRooms.layout(1, 0, 2, TestBlueprints.FURNITURE, items), 1300)).isTrue();

        assertThat(room.layoutRevision()).isEqualTo(1);
        assertThat(room.snapshot("ROOM_STATE", "1", "a", 1300, true)).containsEntry("catalogGeneration", 2L);
        assertThat(room.item(cookie).location()).isEqualTo(ItemState.Location.WORLD);
        assertThat(room.layout().valid(room.item(cookie).position(), false)).isTrue();
        assertThat(room.items()).extracting(ItemState::id).doesNotContain(cup);
        assertThat(room.participants()).filteredOn(actor -> actor.memberId().equals("2"))
                .allSatisfy(actor -> assertThat(actor.heldItemId()).isNull());
        assertThat(held()).isEqualTo(tea);
        assertThat(room.participants().getFirst().pose()).isEqualTo("relaxed");
        assertThatThrownBy(() -> command("CONSUME")).hasMessage("NOT_CONSUMABLE");
        assertThatThrownBy(() -> command("POSE", "pose", "drinking")).hasMessage("ITEM_REQUIRED");
    }

    @Test
    void portableRuleRefreshCancelsOnlyProductionThatCanNoLongerCreateAValidOutput() {
        command("TAKE", "assetId", "machine", "kind", "cup");
        String cup = held();
        command("PRODUCE", "assetId", "machine", "kind", "coffee");

        var items = TestBlueprints.PORTABLE_ITEMS.deepCopy();
        ((ObjectNode) items.path("coffee")).put("portable", false);
        room.replaceLayout(TestRooms.layout(1, 0, 2, TestBlueprints.FURNITURE, items), 1300);
        room.tick(5200);

        assertThat(room.assetState("machine").production()).isNull();
        assertThat(room.item(cup).kind()).isEqualTo("cup");
        assertThatThrownBy(() -> command("PRODUCE", "assetId", "machine", "kind", "coffee", "itemId", cup))
                .hasMessage("INVALID_ITEM_KIND");
        command("PRODUCE", "assetId", "machine", "kind", "latte", "itemId", cup);
        room.tick(6300);
        assertThat(room.item(cup).kind()).isEqualTo("latte");
    }

    @Test
    void lateJoinSnapshotContainsThrowTrajectoryAndLandingIsWalkable() {
        command("TAKE", "assetId", "shelf", "kind", "cookie");
        String id = held(); command("THROW", "velocity", Map.of("x", 4, "y", 3, "z", 0));
        room.join(TestRooms.admission("3"), "c", 1300);
        assertThat(room.snapshot("ROOM_SNAPSHOT", "3", "c", 1300, true).get("items")).asList().contains(room.item(id));
        assertThat(room.item(id).location()).isEqualTo(ItemState.Location.THROWN);
        room.tick(5000);
        assertThat(room.item(id).location()).isEqualTo(ItemState.Location.WORLD);
        assertThat(room.layout().valid(room.item(id).position(), false)).isTrue();
    }

    @Test
    void sameTimestampPacketsCannotMintMovementAllowance() {
        Vec3 start = room.participants().getFirst().position();
        room.move("1", "a", 1, Map.of("x", start.x() + .5, "y", start.y(), "z", start.z(), "yaw", 0, "locomotion", "walking"), 1000);
        assertThatThrownBy(() -> room.move("1", "a", 2, Map.of("x", start.x() + 1.0, "y", start.y(), "z", start.z(), "yaw", 0, "locomotion", "walking"), 1000))
                .hasMessage("INVALID_MOVEMENT");
    }

    @Test
    void staleGenerationCannotChangeState() {
        assertThatThrownBy(() -> room.command("1", "old", Map.of("action", "TAKE", "assetId", "shelf", "kind", "cup"), 1200)).hasMessage("CONNECTION_REPLACED");
        assertThat(room.items()).isEmpty();
    }

    private void command(String action, Object... pairs) {
        commandFor("1", "a", action, pairs);
    }

    private void commandFor(String memberId, String generation, String action, Object... pairs) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("action", action);
        for (int index = 0; index < pairs.length; index += 2) payload.put((String) pairs[index], pairs[index + 1]);
        room.command(memberId, generation, payload, 1200);
    }

    private ItemState wireItem(String id) {
        List<?> items = (List<?>) room.snapshot("ROOM_SNAPSHOT", "1", "a", 1300, true).get("items");
        return items.stream().map(ItemState.class::cast).filter(item -> item.id().equals(id)).findFirst().orElseThrow();
    }

    private String held() { return room.participants().getFirst().heldItemId(); }

    private void replace(Map<String, RoomAsset> assets) {
        RoomLayout old = room.layout();
        room.replaceLayout(new RoomLayout(old.revision() + 1, old.catalogGeneration(),
                assets, old.geometry(), old.arrival(), old.itemRules()), 1300);
    }

    private static RoomAsset moved(RoomAsset asset, Vec3 position, double rotation, double scaleY) {
        return new RoomAsset(asset.id(), asset.kind(), position, rotation, asset.scaleX(), scaleY,
                asset.scaleZ(), asset.width(), asset.depth(), asset.height(), asset.capabilities(), asset.seatCount(), asset.seatPositions(), asset.supplies(),
                asset.products(), asset.storageCapacity(), asset.obstacle(), asset.platformHeight(), asset.maxStepHeight(), asset.tabletopHeight(), asset.surfaceSlots(),
                asset.interactionFloor(), asset.seatOnWalkSurface(), asset.productionMs(), asset.cooldownMs(), new AssetFootprint(position.x(), position.z(),
                        (int) rotation, asset.footprint().width(), asset.footprint().depth(), asset.footprint().rise(), asset.footprint().centerX()));
    }
}

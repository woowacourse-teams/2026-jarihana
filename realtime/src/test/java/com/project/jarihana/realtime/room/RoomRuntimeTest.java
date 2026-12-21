package com.project.jarihana.realtime.room;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;

import com.project.jarihana.realtime.TestSettings;
import com.project.jarihana.realtime.media.ScreenShareMedia;
import com.project.jarihana.realtime.auth.AdmissionTokenVerifier.Identity;
import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.layout.AssetFootprint;
import com.project.jarihana.realtime.layout.BlueprintRuntime;
import com.project.jarihana.realtime.layout.LayoutCatalog;
import com.project.jarihana.realtime.layout.RoomAsset;
import com.project.jarihana.realtime.layout.RoomLayout;
import com.project.jarihana.realtime.layout.TestBlueprints;
import com.project.jarihana.realtime.room.domain.Vec3;
import com.project.jarihana.realtime.room.runtime.RoomRuntime;
import com.project.jarihana.realtime.transport.websocket.Peer;
import com.project.jarihana.realtime.transport.websocket.RealtimeSocketMetrics;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

class RoomRuntimeTest {
    private final ScreenShareMedia media = mock(ScreenShareMedia.class);
    private final JsonMapper mapper = JsonMapper.builder().build();
    private final TestSettings.MutableClock clock = new TestSettings.MutableClock();
    private final RealtimeSocketMetrics socketMetrics = new RealtimeSocketMetrics(new SimpleMeterRegistry());

    @Test
    void playBroadcastsOncePerActionAndSnapshotsDoNotReplayItsEffects() throws Exception {
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer player = peer("a", own), observer = peer("b", "2", observed);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(player, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(observer, TestRooms.admission("2"), TestRooms.layout(1, 0));
        assertThat(own.getFirst().path("roomPlay").asBoolean()).isTrue();
        long initialSeq = observed.getLast().path("controlSeq").asLong();
        var command = command(own.getFirst(), "snow", Map.of("action", "THROW_SNOWBALL"));
        room.message(player, command);
        JsonNode launchState = observed.getLast();
        JsonNode launch = launchState.path("playEvents").get(0);
        assertThat(launchState.path("controlSeq").asLong()).isGreaterThan(initialSeq);
        assertThat(launch.path("kind").asString()).isEqualTo("SNOWBALL_THROW");
        assertThat(launch.path("velocity").path("y").asDouble()).isBetween(5.4, 5.5);
        assertThat(own.getLast().path("playEvents")).isEqualTo(launchState.path("playEvents"));

        int count = observed.size();
        room.message(player, command);
        assertThat(lastResult(own).path("success").asBoolean()).isTrue();
        assertThat(observed).hasSize(count);
        clock.set(2000);
        room.tick();
        JsonNode endState = observed.getLast();
        JsonNode end = endState.path("playEvents").get(0);
        assertThat(endState.path("controlSeq").asLong()).isGreaterThan(launchState.path("controlSeq").asLong());
        assertThat(end.path("id")).isEqualTo(launch.path("id"));
        assertThat(end.path("kind").asString()).isEqualTo("SNOWBALL_END");

        room.message(observer, context(observed.getFirst(), "RESYNC"));
        assertThat(observed.getLast().has("playEvents")).isFalse();
        room.message(player, command(own.getFirst(), "invalid-aim", Map.of("action", "THROW_SNOWBALL", "aimPitch", "up")));
        assertThat(lastResult(own).path("code").asString()).isEqualTo("INVALID_MESSAGE");
        room.message(player, command(own.getFirst(), "lob", Map.of("action", "THROW_SNOWBALL", "aimPitch", 1.0)));
        assertThat(observed.getLast().path("playEvents").get(0).path("velocity").path("y").asDouble()).isBetween(9.6, 9.8);
        room.message(player, command(own.getFirst(), "greet", Map.of("action", "EMOTE", "kind", "wave")));
        assertThat(observed.getLast().has("playEvents")).isFalse();
    }

    @Test
    void broadcastsDiscoveriesToEveryConnectedPeerWithoutReplayingOnResync() throws Exception {
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer player = peer("a", own), guest = peer("b", "2", observed);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(player, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(guest, TestRooms.admission("2"), TestRooms.layout(1, 0));
        room.updateRole(guest, "GUEST");

        long initialSequence = observed.getLast().path("controlSeq").asLong();
        room.christmasDiscovery("gift-1");
        assertThat(own.getLast().path("christmasDiscovery").asString()).isEqualTo("gift-1");
        assertThat(observed.getLast().path("christmasDiscovery").asString()).isEqualTo("gift-1");
        assertThat(observed.getLast().path("controlSeq").asLong()).isGreaterThan(initialSequence);
        room.christmasDiscovery("snowman-wanted");
        assertThat(observed.getLast().path("christmasDiscovery").asString()).isEqualTo("snowman-wanted");

        room.message(guest, context(observed.getFirst(), "RESYNC"));
        assertThat(observed.getLast().has("christmasDiscovery")).isFalse();
    }

    @Test
    void intentionalLeaveImmediatelyReleasesSeatDropsHeldItemAndCancelsProduction() throws Exception {
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer leaving = peer("a", own), observer = peer("b", "2", observed);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(leaving, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(observer, TestRooms.admission("2"), TestRooms.layout(1, 0));
        room.message(leaving, command(own.getFirst(), "cup", Map.of("action", "TAKE", "assetId", "machine", "kind", "cup")));
        room.message(leaving, command(own.getFirst(), "produce", Map.of("action", "PRODUCE", "assetId", "machine", "kind", "coffee")));
        room.message(leaving, command(own.getFirst(), "cookie", Map.of("action", "TAKE", "assetId", "shelf", "kind", "cookie")));
        room.message(leaving, command(own.getFirst(), "seat", Map.of("action", "SIT", "assetId", "sofa", "slot", 0)));
        assertThat(observed.getLast().path("participants").get(0).path("seat").isNull()).isFalse();
        leaving.disconnected(clock.millis());
        room.leave(leaving);
        JsonNode state = observed.getLast();
        assertThat(state.path("participants").size()).isEqualTo(1);
        assertThat(state.path("participants").get(0).path("memberId").asString()).isEqualTo("2");
        assertThat(state.path("assets").path("machine").path("production").isNull()).isTrue();
        JsonNode cookie = null;
        for (JsonNode item : state.path("items")) if (item.path("kind").asString().equals("cookie")) cookie = item;
        assertThat(cookie).isNotNull();
        assertThat(cookie.path("location").asString()).isEqualTo("WORLD");
        room.message(observer, command(observed.getFirst(), "take-seat", Map.of("action", "SIT", "assetId", "sofa", "slot", 0)));
        assertThat(observed.getLast().path("participants").get(0).path("seat").path("slot").asInt(-1)).isZero();
    }

    @Test
    void eachPeerReceivesItsSeatFormatAcrossBroadcastResyncAndMovement() throws Exception {
        List<JsonNode> legacyMessages = new ArrayList<>(), modernMessages = new ArrayList<>();
        Peer legacy = peer("legacy", legacyMessages), modern = peer("modern", "2", modernMessages);
        assertThat(modern.beginAuth(true, false)).isTrue();
        assertThat(modern.beginAuth(false, false)).isFalse();
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(legacy, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(modern, TestRooms.admission("2"), TestRooms.layout(1, 0));
        JsonNode originalApproach = legacyMessages.getFirst().path("participants").get(0).path("position");
        room.message(legacy, command(legacyMessages.getFirst(), "sit", Map.of("action", "SIT", "assetId", "sofa", "slot", 0)));

        assertSeatViews(legacyMessages.getLast(), modernMessages.getLast(), originalApproach);
        room.message(legacy, context(legacyMessages.getLast(), "RESYNC"));
        room.message(modern, context(modernMessages.getLast(), "RESYNC"));
        assertThat(legacyMessages.getLast().path("type").asString()).isEqualTo("ROOM_SNAPSHOT");
        assertThat(modernMessages.getLast().path("type").asString()).isEqualTo("ROOM_SNAPSHOT");
        assertSeatViews(legacyMessages.getLast(), modernMessages.getLast(), originalApproach);

        JsonNode secondPosition = modernMessages.getLast().path("participants").get(1).path("position");
        var move = context(modernMessages.getLast(), "MOVE");
        move.put("moveSeq", 1);
        move.put("payload", Map.of("x", secondPosition.path("x").asDouble(), "y", secondPosition.path("y").asDouble(),
                "z", secondPosition.path("z").asDouble(), "yaw", 0, "locomotion", "idle"));
        room.message(modern, move);
        room.tick();
        assertThat(modernMessages.getLast().path("type").asString()).isEqualTo("ROOM_SNAPSHOT");
        room.publishMovement();
        assertThat(legacyMessages.getLast().path("type").asString()).isEqualTo("MOVEMENT_FRAME");
        assertThat(modernMessages.getLast().path("type").asString()).isEqualTo("MOVEMENT_FRAME");
        for (JsonNode frame : List.of(legacyMessages.getLast(), modernMessages.getLast())) {
            assertThat(frame.path("participants").size()).isOne();
            assertThat(frame.path("participants").get(0).path("memberId").asString()).isEqualTo("2");
            assertThat(frame.path("participants").get(0).path("position")).isEqualTo(secondPosition);
        }

        move.put("layoutRevision", 0);
        room.message(legacy, wrongLayout(legacyMessages.getFirst()));
        room.message(modern, move);
        assertThat(legacyMessages.getLast().path("type").asString()).isEqualTo("ROOM_SNAPSHOT");
        assertThat(modernMessages.getLast().path("type").asString()).isEqualTo("ROOM_SNAPSHOT");
        assertSeatViews(legacyMessages.getLast(), modernMessages.getLast(), originalApproach);
    }

    private void assertSeatViews(JsonNode legacyMessage, JsonNode modernMessage, JsonNode approach) {
        JsonNode legacy = legacyMessage.path("participants").get(0), modern = modernMessage.path("participants").get(0);
        assertThat(legacy.path("seat").size()).isEqualTo(5);
        assertThat(legacy.path("position")).isEqualTo(legacy.path("seat").path("position")).isNotEqualTo(approach);
        assertThat(legacy.path("seat").path("approach")).isEqualTo(approach);
        assertThat(legacy.path("seat").path("yaw").asDouble()).isEqualTo(Math.PI);
        assertThat(modern.path("position")).isEqualTo(approach);
        assertThat(modern.path("seat")).isEqualTo(mapper.valueToTree(Map.of("assetId", "sofa", "slot", 0)));
    }

    private Map<String, Object> wrongLayout(JsonNode snapshot) {
        var move = context(snapshot, "MOVE");
        move.put("layoutRevision", 0);
        move.put("moveSeq", 1);
        return move;
    }

    @Test
    void chatReachesSupportingPeersWithTheirOwnContextAndNeverReplays() throws Exception {
        var senderMessages = new ArrayList<JsonNode>();
        var listenerMessages = new ArrayList<JsonNode>();
        var legacyMessages = new ArrayList<JsonNode>();
        var room = runtime(Runnable::run, () -> {});
        Peer sender = peer("sender", senderMessages);
        Peer listener = peer("listener", "2", listenerMessages);
        sender.beginAuth(true, true);
        listener.beginAuth(true, true);
        room.join(sender, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(listener, TestRooms.admission("2"), TestRooms.layout(1, 0));
        room.join(peer("legacy", "3", legacyMessages), TestRooms.admission("3"), TestRooms.layout(1, 0));
        assertThat(senderMessages.getFirst().path("roomChat").asBoolean()).isTrue();
        assertThat(legacyMessages.getFirst().has("roomChat")).isFalse();

        int legacyCount = legacyMessages.size();
        var request = chat(senderMessages.getFirst(), "one", " 안녕 ");
        request.put("senderId", "3");
        request.put("displayName", "다른 사람");
        room.message(sender, request);
        var own = senderMessages.getLast();
        var heard = listenerMessages.getLast();
        assertThat(own.path("commandId").asString()).isEqualTo("one");
        assertThat(heard.has("commandId")).isFalse();
        assertThat(heard.path("type").asString()).isEqualTo("ROOM_CHAT");
        assertThat(heard.path("connectionGeneration").asString()).isEqualTo(listener.generation());
        assertThat(heard.path("messageId").asString()).isNotBlank().isEqualTo(own.path("messageId").asString());
        assertThat(heard.path("senderId").asString()).isEqualTo("1");
        assertThat(heard.path("displayName").asString()).isEqualTo("사용자 1");
        assertThat(heard.path("text").asString()).isEqualTo("안녕");
        assertThat(legacyMessages).hasSize(legacyCount);

        var rejoinedMessages = new ArrayList<JsonNode>();
        Peer rejoined = peer("rejoined", "2", rejoinedMessages);
        rejoined.beginAuth(true, true);
        room.join(rejoined, TestRooms.admission("2"), TestRooms.layout(1, 0));
        room.message(rejoined, context(rejoinedMessages.getFirst(), "RESYNC"));
        assertThat(rejoinedMessages).noneMatch(event -> event.toString().contains("안녕"));
    }

    @Test
    void chatRejectsInvalidTextAndRapidRepeatsWithoutClosingRoom() throws Exception {
        var events = new ArrayList<JsonNode>();
        Peer sender = peer("sender", events);
        sender.beginAuth(true, true);
        var room = runtime(Runnable::run, () -> {});
        room.join(sender, TestRooms.admission("1"), TestRooms.layout(1, 0));
        var initial = events.getFirst();
        for (String invalid : List.of(" ", "두\n줄", "두\u2028줄", "🙂".repeat(101), "\u00a0")) {
            room.message(sender, chat(initial, "invalid", invalid));
            assertThat(events.getLast().path("type").asString()).isEqualTo("COMMAND_RESULT");
            assertThat(events.getLast().path("commandId").asString()).isEqualTo("invalid");
            assertThat(events.getLast().path("code").asString()).isEqualTo("CHAT_INVALID_TEXT");
        }
        room.message(sender, chat(initial, "first", "🙂".repeat(100)));
        assertThat(events.getLast().path("type").asString()).isEqualTo("ROOM_CHAT");
        String firstId = events.getLast().path("messageId").asString();
        room.message(sender, chat(initial, "fast", "너무 빠름"));
        assertThat(events.getLast().path("code").asString()).isEqualTo("CHAT_RATE_LIMITED");
        clock.set(1500);
        room.message(sender, chat(initial, "next", "다시 보내기"));
        assertThat(events.getLast().path("messageId").asString()).isNotBlank().isNotEqualTo(firstId);
        assertThat(sender.isClosed()).isFalse();
    }

    private Map<String, Object> chat(JsonNode snapshot, String commandId, String text) {
        var request = context(snapshot, "CHAT_SEND");
        request.put("commandId", commandId);
        request.put("payload", Map.of("text", text));
        return request;
    }

    @Test
    void unexpectedDisconnectRetainsStateUntilGraceExpires() throws Exception {
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer disconnected = peer("a", own), observer = peer("b", "2", observed);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(disconnected, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(observer, TestRooms.admission("2"), TestRooms.layout(1, 0));
        disconnected.disconnected(1000);
        clock.set(1099); room.tick();
        room.message(observer, context(observed.getFirst(), "RESYNC"));
        assertThat(observed.getLast().path("participants").size()).isEqualTo(2);
        clock.set(1101); room.tick();
        assertThat(observed.getLast().path("participants").size()).isEqualTo(1);
    }

    @Test
    void staleIntentionalLeaveCannotRemoveReplacement() throws Exception {
        List<JsonNode> messages = new ArrayList<>();
        Peer old = peer("old", new ArrayList<>()), current = peer("new", messages);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(old, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(current, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.leave(old);
        room.message(current, context(messages.getFirst(), "RESYNC"));
        assertThat(messages.getLast().path("participants").size()).isEqualTo(1);
        assertThat(current.isClosed()).isFalse();
    }

    @Test
    void leavingLastParticipantDoesNotDiscardAnAlreadyQueuedJoin() throws Exception {
        List<Runnable> scheduled = new ArrayList<>();
        Peer old = peer("old", new ArrayList<>()), incoming = peer("new", "2", new ArrayList<>());
        RoomRuntime room = runtime(scheduled::add, () -> {});
        room.join(old, TestRooms.admission("1"), TestRooms.layout(1, 0)); scheduled.removeFirst().run();
        old.disconnected(1000); room.leave(old); room.tick();
        room.join(incoming, TestRooms.admission("2"), TestRooms.layout(1, 0));
        scheduled.removeFirst().run();
        assertThat(room.isClosed()).isFalse();
        assertThat(incoming.isJoined()).isTrue();
    }

    @Test
    void snapshotPrecedesDeltasAndDuplicateCommandHasOneEffect() throws Exception {
        List<JsonNode> messages = new ArrayList<>();
        Peer peer = peer("a", messages);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(peer, TestRooms.admission("1"), TestRooms.layout(1, 0));
        assertThat(messages.getFirst().path("type").asString()).isEqualTo("ROOM_SNAPSHOT");
        var take = command(messages.getFirst(), "take-1", Map.of("action", "TAKE", "assetId", "shelf", "kind", "cookie"));
        room.message(peer, take); room.message(peer, take);
        assertThat(messages.stream().filter(message -> message.path("type").asString().equals("COMMAND_RESULT"))).hasSize(2);
        JsonNode state = messages.stream().filter(message -> message.path("type").asString().equals("ROOM_STATE")).reduce((first, second) -> second).orElseThrow();
        assertThat(state.path("items").size()).isEqualTo(1);
    }

    @Test
    void olderAdmissionCompletionCannotReplaceNewerConnection() throws Exception {
        Peer older = peer("old", new ArrayList<>()), newer = peer("new", new ArrayList<>());
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(newer, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(older, TestRooms.admission("1"), TestRooms.layout(1, 0));
        assertThat(older.isClosed()).isTrue();
        assertThat(newer.isClosed()).isFalse();
    }

    @Test
    void failedInitialJoinDoesNotLeakRoomCapacity() throws Exception {
        Peer peer = peer("closed", new ArrayList<>());
        peer.disconnected(1000);
        AtomicBoolean removed = new AtomicBoolean();
        RoomRuntime room = runtime(Runnable::run, () -> removed.set(true));
        room.join(peer, TestRooms.admission("1"), TestRooms.layout(1, 0));
        clock.set(6001); room.tick();
        assertThat(room.isClosed()).isTrue();
        assertThat(removed).isTrue();
    }

    @Test
    void anOpenRoomDoesNotExpireAccessByTimeAlone() throws Exception {
        List<JsonNode> messages = new ArrayList<>(); Peer peer = peer("a", messages);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(peer, TestRooms.admission("1"), TestRooms.layout(1, 0));
        clock.set(100001);
        room.message(peer, command(messages.getFirst(), "after-idle", Map.of("action", "TAKE", "assetId", "shelf", "kind", "cookie")));
        assertThat(peer.isClosed()).isFalse();
        assertThat(messages.stream().anyMatch(message -> message.path("items").size() > 0)).isTrue();
    }

    @Test
    void concurrentTerminationWaitsForJoinAndClosesItsPeer() throws Exception {
        var socket = mock(WebSocketSession.class);
        when(socket.getId()).thenReturn("race"); when(socket.isOpen()).thenReturn(true);
        CountDownLatch sending = new CountDownLatch(1), release = new CountDownLatch(1), removed = new CountDownLatch(1);
        doAnswer(invocation -> { sending.countDown(); assertThat(release.await(5, TimeUnit.SECONDS)).isTrue(); return null; }).when(socket).sendMessage(any());
        Peer peer = new Peer(socket, mapper, Runnable::run, Runnable::run, 262144, 1000, socketMetrics);
        peer.identify(new Identity(RealtimeEnvironment.DEV, "1", "7", "token", 61000));
        try (var pool = Executors.newFixedThreadPool(2)) {
            RoomRuntime room = runtime(pool, removed::countDown);
            room.join(peer, TestRooms.admission("1"), TestRooms.layout(1, 0));
            assertThat(sending.await(5, TimeUnit.SECONDS)).isTrue();
            var termination = pool.submit(() -> room.terminate("ACCESS_DENIED"));
            release.countDown(); termination.get(5, TimeUnit.SECONDS);
            assertThat(removed.await(5, TimeUnit.SECONDS)).isTrue();
            assertThat(peer.isClosed()).isTrue();
            assertThat(room.isClosed()).isTrue();
        }
    }

    @Test
    void eachPublicationCarriesOnlyTheLatestAcceptedMovePerChangedMember() throws Exception {
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer first = peer("a", own), second = peer("b", "2", observed);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(first, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(second, TestRooms.admission("2"), TestRooms.layout(1, 0));
        var a = context(own.getFirst(), "MOVE");
        var b = context(observed.getFirst(), "MOVE");
        for (var move : List.of(a, b)) {
            var initial = move == a ? own.getFirst() : observed.getFirst();
            var position = initial.path("participants").get(move == a ? 0 : 1).path("position");
            move.put("payload", Map.of("x", position.path("x").asDouble(), "y", 0,
                    "z", position.path("z").asDouble(), "yaw", .1, "locomotion", "walking"));
            move.put("moveSeq", 1);
        }
        room.message(first, a);
        clock.set(1008);
        room.message(second, b);
        clock.set(1012);
        a.put("moveSeq", 2);
        room.message(first, a);
        clock.set(1025);
        room.publishMovement();
        var both = observed.getLast().path("participants");
        assertThat(both.size()).isEqualTo(2);
        assertThat(both.get(0).path("moveSeq").asLong()).isEqualTo(2);
        assertThat(both.get(0).path("movedAt").asLong()).isEqualTo(1012);
        assertThat(both.get(1).path("movedAt").asLong()).isEqualTo(1008);
        assertThat(own.getLast().path("participants")).isEqualTo(both);
        assertThat(own.getLast().path("serverTime").asLong()).isEqualTo(1025);

        room.message(first, a); // Duplicate sequence.
        b.put("moveSeq", 2);
        room.message(second, b);
        room.publishMovement();
        var delta = own.getLast().path("participants");
        assertThat(delta.size()).isOne();
        assertThat(delta.get(0).path("memberId").asString()).isEqualTo("2");
        room.message(first, context(own.getFirst(), "RESYNC"));
        var full = own.getLast().path("participants");
        assertThat(full.size()).isEqualTo(2);
        assertThat(full.get(0).path("movedAt").asLong()).isEqualTo(1012);
        assertThat(full.get(1).path("moveSeq").asLong()).isEqualTo(2);

        a.put("moveSeq", 3);
        room.message(first, a);
        room.leave(first);
        int count = observed.size();
        room.publishMovement();
        assertThat(observed).hasSize(count);
    }

    @Test
    void slowReaderOnlyReceivesTheLatestPendingMovementAfterItsOwnAcknowledgement() throws Exception {
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer first = peer("a", own), slow = peer("b", "2", observed);
        slow.beginAuth(true, true, false, true);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(first, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(slow, TestRooms.admission("2"), TestRooms.layout(1, 0));
        assertThat(own.getFirst().has("movementAck")).isFalse();
        assertThat(observed.getFirst().path("movementAck").asBoolean()).isTrue();
        var position = own.getFirst().path("participants").get(0).path("position");
        for (int i = 1; i <= 7; i++) {
            clock.set(1000 + 100L * i);
            var move = context(own.getFirst(), "MOVE");
            move.put("moveSeq", i);
            move.put("payload", Map.of("x", position.path("x").asDouble(), "y", 0,
                    "z", position.path("z").asDouble(), "yaw", i * .1, "locomotion", "walking"));
            room.message(first, move);
            room.publishMovement();
        }
        assertThat(own.getLast().path("frameSeq").asLong()).isEqualTo(7);
        assertThat(observed.getLast().path("frameSeq").asLong()).isEqualTo(4);
        int count = observed.size();
        var ack = context(observed.getFirst(), "MOVEMENT_ACK");
        ack.put("frameSeq", 7); // Queued, never sent.
        room.message(slow, ack);
        var wrongSocket = context(own.getFirst(), "MOVEMENT_ACK");
        wrongSocket.put("frameSeq", 2);
        room.message(slow, wrongSocket);
        room.message(slow, context(observed.getFirst(), "RESYNC"));
        assertThat(observed).hasSize(count);
        ack.put("frameSeq", 2);
        room.message(slow, ack);
        assertThat(observed).hasSize(count + 2);
        assertThat(observed.get(count).path("frameSeq").asLong()).isEqualTo(7);
        assertThat(observed.get(count).path("participants").get(0).path("moveSeq").asLong()).isEqualTo(7);
        assertThat(observed.getLast().path("type").asString()).isEqualTo("ROOM_SNAPSHOT");
    }

    @Test
    void movementCoalescingStopsAtCommands() throws Exception {
        List<Runnable> scheduled = new ArrayList<>(); List<JsonNode> messages = new ArrayList<>();
        Peer peer = peer("a", messages); RoomRuntime room = runtime(scheduled::add, () -> {});
        room.join(peer, TestRooms.admission("1"), TestRooms.layout(1, 0)); scheduled.removeFirst().run();
        JsonNode state = messages.getFirst();
        for (int seq = 1; seq <= 10; seq++) {
            Map<String, Object> move = context(state, "MOVE"); move.put("moveSeq", seq);
            move.put("payload", Map.of("x", 0, "y", 0, "z", 2.4, "yaw", seq * .01, "locomotion", "idle"));
            room.message(peer, move);
        }
        room.message(peer, command(state, "wave", Map.of("action", "EMOTE", "kind", "wave")));
        Map<String, Object> move = context(state, "MOVE"); move.put("moveSeq", 11);
        move.put("payload", Map.of("x", 0, "y", 0, "z", 2.4, "yaw", .11, "locomotion", "idle"));
        room.message(peer, move);
        assertThat(room.queued()).isEqualTo(3);
        scheduled.removeFirst().run();
        JsonNode control = messages.stream().filter(message -> message.path("type").asString().equals("ROOM_STATE")).reduce((a, b) -> b).orElseThrow();
        assertThat(control.path("participants").get(0).path("yaw").asDouble()).isEqualTo(.10);
    }

    @Test
    void legacyMovementBatchesCanCoalesceAndOnlyPublishAfterMovement() throws Exception {
        List<Runnable> scheduled = new ArrayList<>(); List<JsonNode> messages = new ArrayList<>();
        Peer peer = peer("trace", messages); RoomRuntime room = runtime(scheduled::add, () -> {});
        room.join(peer, TestRooms.admission("1"), TestRooms.layout(1, 0)); scheduled.removeFirst().run();
        var initial = messages.getFirst();
        assertThat(initial.path("speedOnlyMovement").asBoolean()).isTrue();
        room.publishMovement();
        assertThat(room.queued()).isZero();
        for (int seq = 1; seq <= 4; seq++) {
            var move = context(initial, "MOVE"); move.put("moveSeq", seq);
            var from = Map.of("x", (seq - 1) * .1, "y", 0, "z", 2.4);
            var to = Map.of("x", seq * .1, "y", 0, "z", 2.4);
            move.put("payload", Map.of("x", seq * .1, "y", 0, "z", 2.4, "yaw", 0,
                    "locomotion", "walking", "path", List.of(from, to)));
            room.message(peer, move);
        }
        assertThat(room.queued()).isEqualTo(1);
        clock.set(1500); scheduled.removeFirst().run();
        room.publishMovement();
        room.publishMovement();
        assertThat(room.queued()).isEqualTo(1);
        scheduled.removeFirst().run();
        assertThat(messages.stream().filter(message -> message.path("type").asString().equals("ERROR"))).isEmpty();
        assertThat(messages.getLast().path("type").asString()).isEqualTo("MOVEMENT_FRAME");
        assertThat(messages.getLast().path("participants").get(0).path("position").path("x").asDouble()).isEqualTo(.4);
        room.publishMovement();
        assertThat(room.queued()).isZero();
    }

    @Test
    void youtubeWatchLetsMembersChangeTheTimelineButOnlyThePresenterCanStopIt() throws Exception {
        RoomLayout layout = screenLayout();
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer presenter = peer("first", own), viewer = peer("second", "2", observed);
        RoomRuntime room = shareRuntime(layout);
        room.join(presenter, TestRooms.admission("1"), layout);
        room.join(viewer, TestRooms.admission("2"), layout);

        room.message(presenter, command(own.getFirst(), "invalid-youtube",
                Map.of("action", "START_YOUTUBE_WATCH", "assetId", "screen", "videoId", "invalid")));
        assertThat(lastResult(own).path("code").asString()).isEqualTo("INVALID_MESSAGE");
        room.message(presenter, command(own.getFirst(), "start-youtube",
                Map.of("action", "START_YOUTUBE_WATCH", "assetId", "screen", "videoId", "dQw4w9WgXcQ")));
        JsonNode share = observed.getLast().path("screenShare");
        String shareId = share.path("shareId").asString();
        assertThat(share.path("status").asString()).isEqualTo("LIVE");
        assertThat(share.path("youtube").path("videoId").asString()).isEqualTo("dQw4w9WgXcQ");
        assertThat(share.path("youtube").path("playing").asBoolean()).isTrue();

        room.message(viewer, command(observed.getFirst(), "busy", Map.of("action", "START_SCREEN_SHARE", "assetId", "screen")));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("SCREEN_SHARE_BUSY");
        var pause = Map.<String, Object>of("action", "UPDATE_YOUTUBE_WATCH", "shareId", shareId, "playing", false, "positionSeconds", 15);
        room.message(viewer, command(observed.getFirst(), "other-pause", pause));
        assertThat(lastResult(observed).path("success").asBoolean()).isTrue();
        assertThat(own.getLast().path("screenShare").path("youtube").path("playing").asBoolean()).isFalse();
        assertThat(own.getLast().path("screenShare").path("youtube").path("positionSeconds").asDouble()).isEqualTo(15);
        room.message(viewer, command(observed.getFirst(), "not-owner",
                Map.of("action", "STOP_SCREEN_SHARE", "shareId", shareId)));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");

        List<JsonNode> late = new ArrayList<>();
        Peer guest = peer("late", "3", late);
        room.join(guest, TestRooms.admission("3"), layout);
        assertThat(late.getFirst().path("screenShare").path("youtube").path("positionSeconds").asDouble()).isEqualTo(15);
        room.updateRole(guest, "GUEST");
        room.message(guest, command(late.getLast(), "guest-seek",
                Map.of("action", "UPDATE_YOUTUBE_WATCH", "shareId", shareId, "playing", true, "positionSeconds", 45)));
        assertThat(lastResult(late).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");
        assertThat(own.getLast().path("screenShare").path("youtube").path("positionSeconds").asDouble()).isEqualTo(15);
        room.updateRole(presenter, "GUEST");
        assertThat(observed.getLast().path("screenShares").isEmpty()).isTrue();
        verify(media, never()).grant(RealtimeEnvironment.DEV, "7", shareId, "1", true);
        verify(media, never()).grant(RealtimeEnvironment.DEV, "7", shareId, "2", false);
        verify(media, never()).close(RealtimeEnvironment.DEV, "7", shareId);
    }

    @Test
    void screenShareUsesPersonalGrantsAndTransfersControlOnlyAfterTheFirstPresentationEnds() throws Exception {
        RoomLayout layout = screenLayout();
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer presenter = peer("first", own), viewer = peer("second", "2", observed);
        RoomRuntime room = shareRuntime(layout);
        room.join(presenter, TestRooms.admission("1"), layout);
        room.join(viewer, TestRooms.admission("2"), layout);
        Map<String, Object> start = Map.of("action", "START_SCREEN_SHARE", "assetId", "screen");
        Map<String, Object> firstRequest = command(own.getFirst(), "start", start);
        room.message(presenter, firstRequest);
        String firstId = own.getLast().path("screenShare").path("shareId").asString();
        assertThat(lastResult(own).path("data").path("token").asString()).isEqualTo("test-token-1");
        assertThat(observed.getLast().path("screenShare").path("status").asString()).isEqualTo("PREPARING");
        assertThat(observed.getLast().path("screenShare").has("seatSlot")).isFalse();
        assertThat(observed).noneMatch(message -> message.toString().contains("test-token-1"));
        room.message(viewer, command(observed.getLast(), "busy", start));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("SCREEN_SHARE_BUSY");
        room.screenShareEvent(firstId, "2", "track_published");
        assertThat(own.getLast().path("screenShare").path("status").asString()).isEqualTo("PREPARING");
        room.screenShareEvent(firstId, "1", "track_published");
        assertThat(observed.getLast().path("screenShare").path("status").asString()).isEqualTo("LIVE");

        List<JsonNode> later = new ArrayList<>();
        room.join(peer("late", "3", later), TestRooms.admission("3"), layout);
        assertThat(later.getFirst().path("screenShare").path("shareId").asString()).isEqualTo(firstId);
        var watch = command(observed.getFirst(), "watch", Map.of("action", "WATCH_SCREEN_SHARE", "shareId", firstId));
        room.message(viewer, watch);
        assertThat(lastResult(observed).path("data").path("token").asString()).isEqualTo("test-token-2");
        verify(media).grant(RealtimeEnvironment.DEV, "7", firstId, "2", false);
        room.message(viewer, command(observed.getFirst(), "not-owner", Map.of("action", "STOP_SCREEN_SHARE", "shareId", firstId)));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");
        room.message(presenter, command(own.getFirst(), "stop", Map.of("action", "STOP_SCREEN_SHARE", "shareId", firstId)));
        room.message(presenter, firstRequest);
        assertThat(lastResult(own).path("code").asString()).isEqualTo("SCREEN_SHARE_NOT_FOUND");
        verify(media).close(RealtimeEnvironment.DEV, "7", firstId);
        room.message(viewer, command(observed.getFirst(), "new", start));
        room.screenShareEvent(firstId, "1", "track_unpublished");
        assertThat(observed.getLast().path("screenShare").path("presenterMemberId").asString()).isEqualTo("2");
        assertThat(observed.getLast().path("screenShare").path("shareId").asString()).isNotEqualTo(firstId);
        String secondId = observed.getLast().path("screenShare").path("shareId").asString();
        room.updateRole(viewer, "GUEST");
        assertThat(own.getLast().path("screenShare").isNull()).isTrue();
        verify(media).close(RealtimeEnvironment.DEV, "7", secondId);
    }

    @ParameterizedTest
    @ValueSource(strings = {"startrack", "startrack-christmas"})
    void stageScreenUsesPublicSharePermissionsAndPublishedScreenProximity(String template) throws Exception {
        var blueprint = TestBlueprints.runtime("19:startrack");
        // The Christmas blueprint retains the v19 Startrack indoor geometry.
        var document = ((ObjectNode) blueprint.defaultRoom().deepCopy()).put("template", template);
        var nearScreen = new BlueprintRuntime(blueprint.geometry(), new Vec3(-28.9, 0, -3.6), document);
        var catalog = new LayoutCatalog();
        var near = catalog.read(1, 1, document, nearScreen, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        var far = catalog.read(1, 1, document, blueprint, TestBlueprints.FURNITURE, TestBlueprints.PORTABLE_ITEMS);
        var start = Map.<String, Object>of("action", "START_SCREEN_SHARE", "assetId", "startrack-stage-screen");

        var remoteRoom = shareRuntime(far);
        List<JsonNode> remoteMessages = new ArrayList<>();
        Peer remote = peer("remote", remoteMessages);
        remoteRoom.join(remote, TestRooms.admission("1"), far);
        remoteRoom.message(remote, command(remoteMessages.getFirst(), "far", start));
        assertThat(lastResult(remoteMessages).path("code").asString()).isEqualTo("TOO_FAR");
        verify(media, never()).grant(any(), anyString(), anyString(), anyString(), anyBoolean());

        var stageRoom = shareRuntime(near);
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer presenter = peer("presenter", own), guest = peer("guest", "2", observed);
        stageRoom.join(presenter, TestRooms.admission("1"), near);
        stageRoom.join(guest, TestRooms.admission("2"), near);
        stageRoom.updateRole(guest, "GUEST");
        stageRoom.message(guest, command(observed.getFirst(), "guest-start", start));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");
        stageRoom.message(presenter, command(own.getFirst(), "near", start));
        assertThat(lastResult(own).path("code").asString()).isEqualTo("OK");
        JsonNode screen = observed.getLast().path("screenShare");
        assertThat(screen.path("assetId").asString()).isEqualTo("startrack-stage-screen");
        assertThat(screen.path("status").asString()).isEqualTo("PREPARING");
        assertThat(screen.has("seatSlot")).isFalse();

        String shareId = screen.path("shareId").asString();
        stageRoom.screenShareEvent(shareId, "1", "track_published");
        stageRoom.message(guest, command(observed.getFirst(), "guest-watch",
                Map.of("action", "WATCH_SCREEN_SHARE", "shareId", shareId)));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("OK");
        verify(media).grant(RealtimeEnvironment.DEV, "7", shareId, "2", false);
    }

    @Test
    void laptopPublishesOnlyFromTheOccupiedSeatAndStandingEndsViewingImmediately() throws Exception {
        RoomLayout layout = screenLayout();
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer presenter = peer("presenter", own), viewer = peer("viewer", "2", observed);
        RoomRuntime room = shareRuntime(layout);
        room.join(presenter, TestRooms.admission("1"), layout);
        room.join(viewer, TestRooms.admission("2"), layout);
        var initial = own.getFirst();
        var start = Map.<String, Object>of("action", "START_SCREEN_SHARE", "assetId", "sofa", "seatSlot", 1);
        room.message(presenter, command(initial, "standing", start));
        assertThat(lastResult(own).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");
        room.message(presenter, command(initial, "sit", Map.of("action", "SIT", "assetId", "sofa", "slot", 1)));
        room.message(presenter, command(initial, "wrong-seat", Map.of("action", "START_SCREEN_SHARE", "assetId", "sofa", "seatSlot", 0)));
        assertThat(lastResult(own).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");
        room.message(presenter, command(initial, "invalid-slot", Map.of("action", "START_SCREEN_SHARE", "assetId", "sofa", "seatSlot", 1.5)));
        assertThat(lastResult(own).path("code").asString()).isEqualTo("INVALID_SLOT");
        room.message(viewer, command(observed.getFirst(), "someone-elses-seat", start));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");

        var request = command(initial, "start", start);
        room.message(presenter, request);
        String id = observed.getLast().path("screenShares").get(0).path("shareId").asString();
        room.screenShareEvent(id, "1", "track_published");
        assertThat(observed.getLast().path("screenShares").get(0)).isEqualTo(mapper.valueToTree(Map.of(
                "assetId", "sofa", "seatSlot", 1, "shareId", id, "status", "LIVE", "presenterMemberId", "1")));
        room.updateRole(viewer, "GUEST");
        room.message(viewer, command(observed.getFirst(), "watch", Map.of("action", "WATCH_SCREEN_SHARE", "shareId", id)));
        verify(media).grant(RealtimeEnvironment.DEV, "7", id, "2", false);
        room.message(presenter, command(initial, "stand", Map.of("action", "STAND")));
        assertThat(observed.getLast().path("screenShares").size()).isZero();
        verify(media).close(RealtimeEnvironment.DEV, "7", id);
        room.message(presenter, request);
        assertThat(lastResult(own).path("code").asString()).isEqualTo("SCREEN_SHARE_NOT_FOUND");
    }

    @Test
    void switchingSeatsOrLosingTheSeatToALayoutChangeClosesTheLaptopDuringPreparation() throws Exception {
        RoomLayout layout = screenLayout();
        List<JsonNode> messages = new ArrayList<>();
        Peer presenter = peer("presenter", messages);
        RoomRuntime room = shareRuntime(layout);
        room.join(presenter, TestRooms.admission("1"), layout);
        var initial = messages.getFirst();
        room.message(presenter, command(initial, "sit", Map.of("action", "SIT", "assetId", "sofa", "slot", 0)));
        room.message(presenter, command(initial, "start", Map.of("action", "START_SCREEN_SHARE", "assetId", "sofa", "seatSlot", 0)));
        String first = messages.getLast().path("screenShares").get(0).path("shareId").asString();
        room.message(presenter, command(initial, "switch", Map.of("action", "SIT", "assetId", "sofa", "slot", 1)));
        assertThat(messages.getLast().path("screenShares").size()).isZero();
        verify(media).close(RealtimeEnvironment.DEV, "7", first);

        room.message(presenter, command(initial, "restart", Map.of("action", "START_SCREEN_SHARE", "assetId", "sofa", "seatSlot", 1)));
        String second = messages.getLast().path("screenShares").get(0).path("shareId").asString();
        room.layout(TestRooms.layout(2, 5));
        assertThat(messages.getLast().path("screenShares").size()).isZero();
        verify(media).close(RealtimeEnvironment.DEV, "7", second);
    }

    @Test
    void preparationDeadlineAppliesToWebhooksAndCommandsBetweenTicks() throws Exception {
        RoomLayout layout = screenLayout();
        List<JsonNode> own = new ArrayList<>();
        Peer presenter = peer("first", own);
        RoomRuntime room = shareRuntime(layout);
        room.join(presenter, TestRooms.admission("1"), layout);
        var initial = own.getFirst();
        Map<String, Object> start = Map.of("action", "START_SCREEN_SHARE", "assetId", "screen");

        room.message(presenter, command(initial, "late-publish", start));
        String expired = own.getLast().path("screenShare").path("shareId").asString();
        clock.set(clock.millis() + 60_000);
        room.screenShareEvent(expired, "1", "track_published");
        assertThat(own.getLast().path("screenShare").isNull()).isTrue();
        verify(media).close(RealtimeEnvironment.DEV, "7", expired);

        room.message(presenter, command(initial, "timed-out", start));
        String abandoned = own.getLast().path("screenShare").path("shareId").asString();
        clock.set(clock.millis() + 60_000);
        room.message(presenter, command(initial, "replacement", start));
        assertThat(lastResult(own).path("code").asString()).isEqualTo("OK");
        verify(media).close(RealtimeEnvironment.DEV, "7", abandoned);

        String active = own.getLast().path("screenShare").path("shareId").asString();
        clock.set(clock.millis() + 59_999);
        room.screenShareEvent(active, "1", "track_published");
        assertThat(own.getLast().path("screenShare").path("status").asString()).isEqualTo("LIVE");
    }

    @Test
    void guestsWatchButCannotPresentAndLeavingRevokesTheirMediaAccess() throws Exception {
        RoomLayout layout = screenLayout();
        List<JsonNode> own = new ArrayList<>(), observed = new ArrayList<>();
        Peer presenter = peer("first", own), viewer = peer("second", "2", observed);
        RoomRuntime room = shareRuntime(layout);
        room.join(presenter, TestRooms.admission("1"), layout);
        room.join(viewer, TestRooms.admission("2"), layout);
        Map<String, Object> start = Map.of("action", "START_SCREEN_SHARE", "assetId", "screen");
        room.updateRole(viewer, "GUEST");
        room.message(viewer, command(observed.getFirst(), "visitor", start));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");
        room.message(presenter, command(own.getFirst(), "abandoned", start));
        String expired = own.getLast().path("screenShare").path("shareId").asString();
        clock.set(62_000);
        room.tick();
        assertThat(observed.getLast().path("screenShare").isNull()).isTrue();
        verify(media).close(RealtimeEnvironment.DEV, "7", expired);

        room.message(presenter, command(own.getFirst(), "real", start));
        String active = own.getLast().path("screenShare").path("shareId").asString();
        Map<String, Object> watch = Map.of("action", "WATCH_SCREEN_SHARE", "shareId", active);
        room.message(viewer, command(observed.getFirst(), "before-live", watch));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("SCREEN_SHARE_NOT_LIVE");
        room.screenShareEvent(active, "1", "track_published");
        room.message(viewer, command(observed.getFirst(), "guest-stop", Map.of("action", "STOP_SCREEN_SHARE", "shareId", active)));
        assertThat(lastResult(observed).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");
        var watchRequest = command(observed.getFirst(), "allowed", watch);
        room.message(viewer, watchRequest);
        assertThat(lastResult(observed).path("data").path("token").asString()).isEqualTo("test-token-2");
        room.updateRole(viewer, "MEMBER");
        room.updateRole(viewer, "GUEST");
        room.message(viewer, watchRequest);
        assertThat(lastResult(observed).path("data").path("token").asString()).isEqualTo("test-token-2");
        verify(media).grant(RealtimeEnvironment.DEV, "7", active, "2", false);
        verify(media, never()).remove(RealtimeEnvironment.DEV, "7", active, "2");

        room.leave(viewer);
        verify(media).remove(RealtimeEnvironment.DEV, "7", active, "2");
        assertThat(own.getLast().path("screenShare").path("status").asString()).isEqualTo("LIVE");
        room.layout(TestRooms.layout(2, 0));
        assertThat(own.getLast().path("screenShare").isNull()).isTrue();
        verify(media).close(RealtimeEnvironment.DEV, "7", active);
    }

    @Test
    void adjacentPresentersCanWatchEachOtherAndStandingEndsOnlyTheirOwnShare() throws Exception {
        RoomLayout layout = screenLayout();
        RoomRuntime room = shareRuntime(layout);
        List<JsonNode> left = new ArrayList<>(), right = new ArrayList<>(), entrant = new ArrayList<>();
        Peer first = peer("left", left), second = peer("right", "2", right);
        room.join(first, TestRooms.admission("1"), layout);
        room.join(second, TestRooms.admission("2"), layout);
        String leftId = startFromSeat(room, first, left, 0);
        String rightId = startFromSeat(room, second, right, 1);
        assertThat(leftId).isNotEqualTo(rightId);
        room.screenShareEvent(leftId, "1", "track_published");
        room.screenShareEvent(rightId, "2", "track_published");

        Peer third = peer("third", "3", entrant);
        room.join(third, TestRooms.admission("3"), layout);
        JsonNode shares = entrant.getFirst().path("screenShares");
        assertThat(shares.size()).isEqualTo(2);
        assertThat(shares.get(0)).isEqualTo(mapper.valueToTree(Map.of("assetId", "sofa", "seatSlot", 0,
                "shareId", leftId, "status", "LIVE", "presenterMemberId", "1")));
        assertThat(shares.get(1)).isEqualTo(mapper.valueToTree(Map.of("assetId", "sofa", "seatSlot", 1,
                "shareId", rightId, "status", "LIVE", "presenterMemberId", "2")));
        assertThat(entrant.getFirst().path("screenShare").isNull()).isTrue();

        var watchRight = command(left.getFirst(), "watch-right", Map.of("action", "WATCH_SCREEN_SHARE", "shareId", rightId));
        var watchLeft = command(right.getFirst(), "watch-left", Map.of("action", "WATCH_SCREEN_SHARE", "shareId", leftId));
        room.message(first, watchRight);
        room.message(second, watchLeft);
        assertThat(lastResult(left).path("data").path("shareId").asString()).isEqualTo(rightId);
        assertThat(lastResult(right).path("data").path("shareId").asString()).isEqualTo(leftId);
        room.message(first, command(left.getFirst(), "other-stop", Map.of("action", "STOP_SCREEN_SHARE", "shareId", rightId)));
        assertThat(lastResult(left).path("code").asString()).isEqualTo("SCREEN_SHARE_FORBIDDEN");
        var projector = Map.<String, Object>of("action", "START_SCREEN_SHARE", "assetId", "screen");
        room.message(first, command(left.getFirst(), "own-second-share", projector));
        assertThat(lastResult(left).path("code").asString()).isEqualTo("SCREEN_SHARE_BUSY");
        room.message(third, command(entrant.getFirst(), "projector", projector));
        String projectorId = lastResult(entrant).path("data").path("shareId").asString();
        assertThat(entrant.getLast().path("screenShare").path("shareId").asString()).isEqualTo(projectorId);
        assertThat(entrant.getLast().path("screenShares").size()).isEqualTo(3);

        room.message(first, command(left.getFirst(), "stand", Map.of("action", "STAND")));
        room.screenShareEvent(leftId, "1", "track_unpublished");
        assertThat(right.getLast().path("screenShares").size()).isEqualTo(2);
        assertThat(right.getLast().path("screenShares").get(0)).isEqualTo(shares.get(1));
        assertThat(right.getLast().path("screenShare").path("shareId").asString()).isEqualTo(projectorId);
        room.message(first, watchRight);
        assertThat(lastResult(left).path("code").asString()).isEqualTo("OK");
        room.message(second, watchLeft);
        assertThat(lastResult(right).path("code").asString()).isEqualTo("SCREEN_SHARE_NOT_FOUND");
        verify(media).grant(RealtimeEnvironment.DEV, "7", rightId, "1", false);
        verify(media).close(RealtimeEnvironment.DEV, "7", leftId);
        verify(media, never()).close(RealtimeEnvironment.DEV, "7", rightId);
        room.leave(first);
        verify(media).remove(RealtimeEnvironment.DEV, "7", rightId, "1");
        room.terminate("SERVER_RESTART");
        verify(media).close(RealtimeEnvironment.DEV, "7", rightId);
        verify(media).close(RealtimeEnvironment.DEV, "7", projectorId);
    }

    @Test
    void viewerGrantsAndPublisherRoleChangesAreScopedToEachShare() throws Exception {
        RoomLayout layout = screenLayout();
        RoomRuntime room = shareRuntime(layout);
        List<JsonNode> left = new ArrayList<>(), right = new ArrayList<>(), guest = new ArrayList<>();
        Peer first = peer("left", left), second = peer("right", "2", right), third = peer("guest", "3", guest);
        room.join(first, TestRooms.admission("1"), layout);
        room.join(second, TestRooms.admission("2"), layout);
        room.join(third, TestRooms.admission("3"), layout);
        String leftId = startFromSeat(room, first, left, 0);
        String rightId = startFromSeat(room, second, right, 1);
        room.screenShareEvent(leftId, "1", "track_published");
        room.screenShareEvent(rightId, "2", "track_published");
        room.updateRole(third, "GUEST");
        room.message(third, command(guest.getFirst(), "watch-left", Map.of("action", "WATCH_SCREEN_SHARE", "shareId", leftId)));
        room.screenShareEvent(leftId, "3", "participant_joined");
        room.screenShareEvent(rightId, "3", "participant_joined");
        verify(media, never()).remove(RealtimeEnvironment.DEV, "7", leftId, "3");
        verify(media).remove(RealtimeEnvironment.DEV, "7", rightId, "3");

        var otherShare = command(left.getFirst(), "watch-right", Map.of("action", "WATCH_SCREEN_SHARE", "shareId", rightId));
        room.message(first, otherShare);
        room.updateRole(first, "GUEST");
        assertThat(right.getLast().path("screenShares").size()).isOne();
        assertThat(right.getLast().path("screenShares").get(0).path("shareId").asString()).isEqualTo(rightId);
        room.message(first, otherShare);
        assertThat(lastResult(left).path("data").path("shareId").asString()).isEqualTo(rightId);
        verify(media, never()).remove(RealtimeEnvironment.DEV, "7", rightId, "1");
        verify(media).close(RealtimeEnvironment.DEV, "7", leftId);
    }

    @Test
    void nearbyMediaNegotiatesForGuestsAndRechecksCachedSessionAfterLeaving() throws Exception {
        when(media.nearbyEnabled()).thenReturn(true);
        when(media.nearbyGrant(any(), anyString(), anyString(), anyString())).thenAnswer(call ->
                Map.of("sessionId", call.getArgument(3), "token", "test-token", "livekitUrl", "ws://localhost"));
        List<JsonNode> own = new ArrayList<>(), legacy = new ArrayList<>();
        Peer player = peer("a", own), old = peer("b", "2", legacy);
        player.beginAuth(true, false, true);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(player, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.join(old, TestRooms.admission("2"), TestRooms.layout(1, 0));
        room.updateRole(player, "GUEST");
        assertThat(own.getFirst().path("nearbyMedia").asBoolean()).isTrue();
        assertThat(legacy.stream().anyMatch(message -> message.path("type").asString().equals("NEARBY_MEDIA"))).isFalse();
        var join = command(own.getFirst(), "join-media", Map.of("action", "JOIN_NEARBY_MEDIA"));
        room.message(player, join);
        String session = lastResult(own).path("data").path("sessionId").asString();
        assertThat(session).isNotEmpty();
        assertThat(own.getLast().path("type").asString()).isEqualTo("NEARBY_MEDIA");
        assertThat(own.getLast().path("peers").path(0).path("sessionId").asString()).isEqualTo(session);
        room.message(player, join);
        assertThat(lastResult(own).path("data").path("sessionId").asString()).isEqualTo(session);
        room.message(player, command(own.getFirst(), "leave-media", Map.of("action", "LEAVE_NEARBY_MEDIA", "sessionId", session)));
        verify(media).removeNearby(RealtimeEnvironment.DEV, "7", own.getFirst().path("roomEpoch").asString(), session);
        room.message(player, join);
        assertThat(lastResult(own).path("code").asString()).isEqualTo("NEARBY_MEDIA_NOT_FOUND");
        room.message(old, command(legacy.getFirst(), "legacy-join", Map.of("action", "JOIN_NEARBY_MEDIA")));
        assertThat(lastResult(legacy).path("code").asString()).isEqualTo("NEARBY_MEDIA_UNAVAILABLE");
    }

    @Test
    void replacingNearbyConnectionRemovesOnlyOldSessionAndResyncDeliversFreshPrivateSequence() throws Exception {
        when(media.nearbyEnabled()).thenReturn(true);
        when(media.nearbyGrant(any(), anyString(), anyString(), anyString())).thenAnswer(call ->
                Map.of("sessionId", call.getArgument(3), "token", "test-token", "livekitUrl", "ws://localhost"));
        List<JsonNode> own = new ArrayList<>(), replacement = new ArrayList<>();
        Peer original = peer("a", own), next = peer("b", replacement);
        original.beginAuth(true, false, true); next.beginAuth(true, false, true);
        RoomRuntime room = runtime(Runnable::run, () -> {});
        room.join(original, TestRooms.admission("1"), TestRooms.layout(1, 0));
        room.message(original, command(own.getFirst(), "start", Map.of("action", "JOIN_NEARBY_MEDIA")));
        String session = lastResult(own).path("data").path("sessionId").asString();
        room.join(next, TestRooms.admission("1"), TestRooms.layout(1, 0));
        verify(media).removeNearby(RealtimeEnvironment.DEV, "7", own.getFirst().path("roomEpoch").asString(), session);
        assertThat(replacement.getFirst().path("type").asString()).isEqualTo("ROOM_SNAPSHOT");
        long sequence = replacement.getLast().path("mediaSeq").asLong();
        room.message(next, context(replacement.getFirst(), "RESYNC"));
        assertThat(replacement.getLast().path("mediaSeq").asLong()).isGreaterThan(sequence);
        assertThat(replacement.getLast().path("connectionGeneration").asString()).isEqualTo(next.generation());
        assertThat(replacement.getLast().toString()).doesNotContain(session);
    }

    private String startFromSeat(RoomRuntime room, Peer peer, List<JsonNode> messages, int slot) {
        var initial = messages.getFirst();
        room.message(peer, command(initial, "sit", Map.of("action", "SIT", "assetId", "sofa", "slot", slot)));
        room.message(peer, command(initial, "start", Map.of("action", "START_SCREEN_SHARE", "assetId", "sofa", "seatSlot", slot)));
        var response = lastResult(messages);
        assertThat(response.path("code").asString()).isEqualTo("OK");
        return response.path("data").path("shareId").asString();
    }

    private JsonNode lastResult(List<JsonNode> messages) {
        return messages.stream().filter(message -> message.path("type").asString().equals("COMMAND_RESULT"))
                .reduce((first, second) -> second).orElseThrow();
    }

    private RoomRuntime shareRuntime(RoomLayout layout) {
        when(media.grant(any(), anyString(), anyString(), anyString(), anyBoolean())).thenAnswer(call ->
                Map.of("token", "test-token-" + call.getArgument(3), "shareId", call.getArgument(2), "livekitUrl", "ws://localhost:7880"));
        return new RoomRuntime(RealtimeEnvironment.DEV, "7", layout, TestSettings.properties("unused", "unused"),
                Runnable::run, clock, () -> {}, media);
    }

    private RoomLayout screenLayout() {
        var layout = TestRooms.layout(1, 0);
        Map<String, RoomAsset> assets = new LinkedHashMap<>(layout.assets());
        var screen = new RoomAsset("screen", "projectScreen", new Vec3(0, 0, 1), 0, 1, 1, 1,
                3, 0.5, 2, Set.of("screenShare"), 0, List.of(), List.of(), List.of(), 0,
                false, 0, 0, 0, 0, 0, false, 0, 0, new AssetFootprint(0, 1, 0, 3, 0.5, 0));
        assets.put(screen.id(), screen);
        return new RoomLayout(layout.revision(), layout.catalogGeneration(), assets, layout.geometry(), layout.arrival(), layout.itemRules());
    }

    private RoomRuntime runtime(java.util.concurrent.Executor executor, Runnable removed) {
        return new RoomRuntime(RealtimeEnvironment.DEV, "7", TestRooms.layout(1, 0), TestSettings.properties("unused", "unused"), executor, clock, removed, media);
    }

    private Peer peer(String id, List<JsonNode> messages) throws Exception {
        return peer(id, "1", messages);
    }

    private Peer peer(String id, String memberId, List<JsonNode> messages) throws Exception {
        var socket = mock(WebSocketSession.class);
        when(socket.getId()).thenReturn(id); when(socket.isOpen()).thenReturn(true);
        doAnswer(invocation -> { messages.add(mapper.readTree(((TextMessage) invocation.getArgument(0)).getPayload())); return null; }).when(socket).sendMessage(any());
        Peer peer = new Peer(socket, mapper, Runnable::run, Runnable::run, 262144, 1000, socketMetrics);
        peer.identify(new Identity(RealtimeEnvironment.DEV, memberId, "7", "token", 61000));
        return peer;
    }

    private Map<String, Object> command(JsonNode state, String id, Map<String, Object> payload) {
        var message = context(state, "COMMAND"); message.put("commandId", id); message.put("payload", payload); return message;
    }

    private Map<String, Object> context(JsonNode state, String type) {
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("type", type); message.put("roomEpoch", state.path("roomEpoch").asString());
        message.put("connectionGeneration", state.path("connectionGeneration").asString());
        message.put("layoutRevision", state.path("layoutRevision").asLong()); return message;
    }
}

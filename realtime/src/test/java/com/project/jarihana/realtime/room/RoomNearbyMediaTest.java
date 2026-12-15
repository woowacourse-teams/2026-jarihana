package com.project.jarihana.realtime.room.runtime;

import com.project.jarihana.realtime.auth.AdmissionTokenVerifier.Identity;
import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.media.ScreenShareMedia;
import com.project.jarihana.realtime.room.TestRooms;
import com.project.jarihana.realtime.room.domain.ParticipantState;
import com.project.jarihana.realtime.room.domain.RoomState;
import com.project.jarihana.realtime.room.domain.Vec3;
import com.project.jarihana.realtime.transport.websocket.Peer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RoomNearbyMediaTest {
    private final ScreenShareMedia media = mock(ScreenShareMedia.class);
    private final Map<String, Peer> peers = new HashMap<>();
    private final Map<String, List<Map<String, Object>>> messages = new HashMap<>();
    private final RoomState room = new RoomState("7", TestRooms.layout(1, 0), 100, 100);
    private final RoomNearbyMedia nearby = new RoomNearbyMedia(room, RealtimeEnvironment.DEV, media, peers);

    RoomNearbyMediaTest() {
        when(media.nearbyEnabled()).thenReturn(true);
        when(media.nearbyGrant(any(), anyString(), anyString(), anyString())).thenAnswer(call ->
                Map.of("sessionId", call.getArgument(3), "token", "token", "livekitUrl", "ws://localhost"));
    }

    @Test
    void rosterIncludesSelfAndDistantGuestsWithoutDisclosingTheirTokens() {
        add("1", 0, 5); add("2", 8, 5); add("3", -8, 5);
        room.updateRole("2", peers.get("2").generation(), "GUEST");
        String first = join("1"), second = join("2");
        publish(first, "camera", "CAMERA");
        for (String id : peers.keySet()) {
            assertThat(list(id)).containsExactly(
                    Map.of("memberId", "1", "sessionId", first, "publishing", true),
                    Map.of("memberId", "2", "sessionId", second, "publishing", false));
        }
    }

    @Test
    void movingAcrossDistanceAndFloorBoundariesDoesNotCauseRosterTraffic() {
        add("1", 0, 5); add("2", 8, 5);
        String first = join("1"); join("2");
        publish(first, "mic", "MICROPHONE");
        messages.values().forEach(List::clear);
        move("2", 2, 0, 5); nearby.refresh(1100, false);
        move("2", 2, 3.8, 5); nearby.refresh(1200, true);
        move("2", 8, 0, 5); nearby.refresh(1300, false);
        assertThat(messages.values()).allMatch(List::isEmpty);
    }

    @Test
    void independentTracksSurviveOtherDeviceStopAndStaleEventsCannotRestoreSession() {
        add("1", 0, 5); add("2", 2, 5);
        String first = join("1"); join("2");
        publish(first, "cam", "CAMERA"); publish(first, "mic", "MICROPHONE");
        event(first, "track_unpublished", "cam", "CAMERA");
        assertThat(list("2").getFirst()).containsEntry("publishing", true);
        event(first, "track_unpublished", "mic", "MICROPHONE");
        publish(first, "cam", "CAMERA");
        assertThat(list("2").getFirst()).containsEntry("publishing", false);
        nearby.remove("1"); String replacement = join("1");
        assertThat(replacement).isNotEqualTo(first);
        assertThat(nearby.mayReplay(first, actor("1"))).isFalse();
        event(first, "participant_joined", "", "");
        publish(first, "late", "MICROPHONE");
        verify(media, org.mockito.Mockito.atLeastOnce()).removeNearby(RealtimeEnvironment.DEV, "7", room.epoch(), first);
        assertThat(list("2").getFirst()).containsEntry("publishing", false);
        publish(replacement, "fresh", "MICROPHONE");
        event(first, "participant_left", "", "");
        assertThat(list("2").getFirst()).containsEntry("publishing", true);
    }

    @Test
    void heartbeatOmitsRosterAndResyncRestoresFullOrderedRoster() {
        add("1", 0, 5); add("2", 2, 5);
        join("1");
        long sequence = (Long) messages.get("1").getLast().get("mediaSeq");
        int own = messages.get("1").size(), observer = messages.get("2").size();
        nearby.refresh(1999, false); assertThat(messages.get("1")).hasSize(own);
        nearby.refresh(2100, false); assertThat(messages.get("1")).hasSize(own + 1);
        var refreshed = messages.get("1").getLast();
        assertThat(refreshed).doesNotContainKey("peers").containsEntry("mediaSeq", sequence + 1).containsEntry("selfId", "1")
                .containsEntry("connectionGeneration", "generation-1").containsEntry("roomEpoch", room.epoch());
        assertThat(messages.get("2")).hasSize(observer);
        nearby.refresh(2101, true, peers.get("1"));
        assertThat(messages.get("1")).hasSize(own + 2);
        assertThat(ids("1")).containsExactly("1");
    }

    @Test
    void closedPeerAndUnconnectedExpiredSessionAreRemovedAndOldClientsReceiveNothing() {
        add("1", 0, 5); add("2", 2, 5); add("3", 1, 5);
        when(peers.get("3").supportsNearbyMedia()).thenReturn(false);
        String first = join("1"); String second = join("2");
        publish(first, "cam", "CAMERA");
        when(peers.get("2").isClosed()).thenReturn(true);
        nearby.refresh(2000, true);
        assertThat(ids("1")).containsExactly("1"); assertThat(messages.get("3")).isEmpty();
        verify(media).removeNearby(RealtimeEnvironment.DEV, "7", room.epoch(), second);
        nearby.refresh(61_000, false);
        assertThat(ids("1")).isEmpty();
        verify(media).removeNearby(RealtimeEnvironment.DEV, "7", room.epoch(), first);
    }

    @Test
    void fullRoomSharesOneImmutableRosterAcrossRecipients() {
        for (int i = 0; i < 100; i++) {
            String id = Integer.toString(i + 1);
            add(id, (i % 10) * 0.2, 5 + (i / 10) * 0.2);
            String session = (String) nearby.command("JOIN_NEARBY_MEDIA", Map.of(), actor(id), peers.get(id), 1000).get("sessionId");
            nearby.onMediaEvent(room.epoch(), session, "participant_joined", "", "");
            nearby.onMediaEvent(room.epoch(), session, "track_published", "track-" + id, "CAMERA");
        }
        nearby.refresh(1000, true);
        assertThat(ids("1")).hasSize(100);
        for (String id : peers.keySet()) assertThat(list(id)).isSameAs(list("1"));
    }

    private void add(String id, double x, double z) {
        Peer peer = mock(Peer.class);
        when(peer.identity()).thenReturn(new Identity(RealtimeEnvironment.DEV, id, "7", "token", 61000));
        when(peer.generation()).thenReturn("generation-" + id);
        when(peer.supportsNearbyMedia()).thenReturn(true);
        List<Map<String, Object>> sent = new ArrayList<>();
        doAnswer(call -> { sent.add(call.getArgument(0)); return null; }).when(peer).send(any(), anyBoolean(), anyLong());
        messages.put(id, sent); peers.put(id, peer);
        room.join(TestRooms.admission(id), peer.generation(), 1000);
        move(id, x, 0, z);
    }

    private ParticipantState actor(String id) { return room.actor(id, peers.get(id).generation()); }
    private void move(String id, double x, double y, double z) {
        room.put(actor(id).move(new Vec3(x, y, z), 0, "idle", 1, 1000));
    }
    private String join(String id) {
        String sessionId = (String) nearby.command("JOIN_NEARBY_MEDIA", Map.of(), actor(id), peers.get(id), 1000).get("sessionId");
        nearby.refresh(1000, true, peers.get(id));
        return sessionId;
    }
    private void publish(String session, String track, String source) { event(session, "track_published", track, source); }
    private void event(String session, String type, String track, String source) {
        nearby.onMediaEvent(room.epoch(), session, type, track, source); nearby.refresh(1000, true);
    }
    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> list(String id) { return (List<Map<String, Object>>) messages.get(id).getLast().get("peers"); }
    private List<String> ids(String id) { return list(id).stream().map(value -> (String) value.get("memberId")).toList(); }
}

package com.project.jarihana.realtime.room.runtime;

import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.media.ScreenShareMedia;
import com.project.jarihana.realtime.room.domain.ParticipantState;
import com.project.jarihana.realtime.room.domain.RoomState;
import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.transport.protocol.Values;
import com.project.jarihana.realtime.transport.websocket.Peer;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** State belongs to the room mailbox. Shutdown also runs on the registry's termination thread. */
final class RoomNearbyMedia {
    private final RoomState room;
    private final RealtimeEnvironment environment;
    private final ScreenShareMedia media;
    private final Map<String, Peer> peers;
    private final Map<String, Session> sessions = new HashMap<>();
    private final Map<String, Delivery> deliveries = new HashMap<>();
    private List<Map<String, Object>> roster = List.of();
    private long lastCheck;
    private boolean stopped;

    RoomNearbyMedia(RoomState room, RealtimeEnvironment environment, ScreenShareMedia media, Map<String, Peer> peers) {
        this.room = room;
        this.environment = environment;
        this.media = media;
        this.peers = peers;
    }

    boolean enabled(Peer peer) { return media.nearbyEnabled() && peer.supportsNearbyMedia(); }

    static boolean supports(String action) {
        return action.equals("JOIN_NEARBY_MEDIA") || action.equals("LEAVE_NEARBY_MEDIA");
    }

    synchronized Map<String, Object> command(String action, Map<String, Object> payload, ParticipantState actor, Peer peer, long now) {
        if (stopped || !enabled(peer)) throw new RuleViolation("NEARBY_MEDIA_UNAVAILABLE");
        if (!allowedRole(actor.role())) throw new RuleViolation("NEARBY_MEDIA_FORBIDDEN");
        Session current = sessions.get(actor.memberId());
        if (action.equals("LEAVE_NEARBY_MEDIA")) {
            if (current != null && current.id.equals(Values.text(payload, "sessionId"))) remove(actor.memberId());
            return Map.of();
        }
        if (current == null) {
            current = new Session(UUID.randomUUID().toString(), now);
            var grant = media.nearbyGrant(environment, room.roomId(), room.epoch(), current.id);
            sessions.put(actor.memberId(), current);
            return grant;
        }
        return media.nearbyGrant(environment, room.roomId(), room.epoch(), current.id);
    }

    boolean mayReplay(Object id, ParticipantState actor) {
        Session session = sessions.get(actor.memberId());
        return session != null && session.id.equals(id) && allowedRole(actor.role());
    }

    synchronized void remove(String memberId) {
        Session removed = sessions.remove(memberId);
        if (removed != null) media.removeNearby(environment, room.roomId(), room.epoch(), removed.id);
    }

    synchronized void onMediaEvent(String epoch, String sessionId, String event, String trackId, String source) {
        if (!room.epoch().equals(epoch) || stopped) {
            if (event.equals("participant_joined")) media.removeNearby(environment, room.roomId(), epoch, sessionId);
            return;
        }
        if (event.equals("room_finished")) {
            sessions.clear();
            return;
        }
        var entry = sessions.entrySet().stream().filter(value -> value.getValue().id.equals(sessionId)).findFirst();
        if (entry.isEmpty()) {
            if (event.equals("participant_joined")) media.removeNearby(environment, room.roomId(), epoch, sessionId);
            return;
        }
        Session session = entry.get().getValue();
        if (event.equals("participant_joined")) session.connected = true;
        if (event.equals("participant_left")) sessions.remove(entry.get().getKey());
        if (trackId.isBlank() || !(source.equals("CAMERA") || source.equals("MICROPHONE"))) return;
        if (event.equals("track_published") && !session.retired.contains(trackId)) session.tracks.put(source, trackId);
        if (event.equals("track_unpublished")) {
            session.tracks.remove(source, trackId);
            session.retired.add(trackId);
            // Bound duplicate-event history independently of how often devices are toggled.
            if (session.retired.size() > 32) session.retired.remove(session.retired.iterator().next());
        }
    }

    void refresh(long now, boolean force) { refresh(now, force, null); }

    synchronized void refresh(long now, boolean force, Peer resync) {
        if (stopped || !media.nearbyEnabled() || !force && now - lastCheck < 100) return;
        lastCheck = now;
        for (String memberId : List.copyOf(sessions.keySet())) {
            Peer peer = peers.get(memberId);
            Session session = sessions.get(memberId);
            if (peer == null || peer.isClosed() || !session.connected && now - session.createdAt >= 60_000) remove(memberId);
        }
        deliveries.keySet().removeIf(id -> !peers.containsKey(id));
        // A roster is shared by all clients. Movement frames never change its contents.
        boolean changed = false;
        if (force || roster.size() != sessions.size()) {
            var next = new ArrayList<Map<String, Object>>();
            for (ParticipantState actor : room.participants()) {
                Session session = sessions.get(actor.memberId());
                if (session != null && allowedRole(actor.role())) {
                    next.add(Map.of("memberId", actor.memberId(), "sessionId", session.id, "publishing", session.publishing()));
                }
            }
            changed = !roster.equals(next);
            if (changed) roster = List.copyOf(next);
        }
        for (Peer peer : peers.values()) {
            if (peer.isClosed() || !enabled(peer)) continue;
            String memberId = peer.identity().memberId();
            Delivery previous = deliveries.get(memberId);
            boolean sameConnection = previous != null && previous.generation.equals(peer.generation());
            boolean sendRoster = changed || !sameConnection || peer == resync;
            if (!sendRoster && (!sessions.containsKey(memberId) || now - previous.at < 1000)) continue;
            long sequence = sameConnection ? previous.sequence + 1 : 1;
            var message = room.context("NEARBY_MEDIA", memberId, peer.generation(), now);
            message.put("mediaSeq", sequence);
            if (sendRoster) message.put("peers", roster);
            peer.send(message, false, now);
            deliveries.put(memberId, new Delivery(peer.generation(), sequence, now));
        }
    }

    private static boolean allowedRole(String role) {
        return role.equals("MEMBER") || role.equals("LEADER") || role.equals("GUEST");
    }

    synchronized void shutdown() {
        stopped = true;
        if (!sessions.isEmpty()) media.closeNearby(environment, room.roomId(), room.epoch());
        sessions.clear();
        deliveries.clear();
        roster = List.of();
    }

    private static final class Session {
        private final String id;
        private final long createdAt;
        private boolean connected;
        private final Map<String, String> tracks = new HashMap<>();
        private final Set<String> retired = new java.util.LinkedHashSet<>();
        private Session(String id, long createdAt) { this.id = id; this.createdAt = createdAt; }
        private boolean publishing() { return !tracks.isEmpty(); }
    }

    private record Delivery(String generation, long sequence, long at) {}
}

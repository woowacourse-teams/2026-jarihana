package com.project.jarihana.realtime.room.runtime;

import com.project.jarihana.realtime.auth.Admission;
import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.config.RealtimeProperties;
import com.project.jarihana.realtime.media.ScreenShareMedia;
import com.project.jarihana.realtime.layout.RoomLayout;
import com.project.jarihana.realtime.room.domain.ParticipantState;
import com.project.jarihana.realtime.room.domain.RoomPlay;
import com.project.jarihana.realtime.room.domain.RoomState;
import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.transport.protocol.Values;
import com.project.jarihana.realtime.transport.websocket.Peer;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.atomic.AtomicInteger;

public final class RoomRuntime {
    private record CachedResult(Map<String, Object> result, long expiresAt) {}
    private final RoomState state;
    private final RoomScreenSharing screenSharing;
    private final RoomNearbyMedia nearbyMedia;
    private final RoomExecutor mailbox;
    private final Clock clock;
    private final long graceMs;
    private final Runnable remove;
    private final Map<String, Peer> peers = new ConcurrentHashMap<>();
    private final Map<String, LinkedHashMap<String, CachedResult>> results = new LinkedHashMap<>();
    private final Map<String, AtomicReference<Map<String, Object>>> pendingMoves = new ConcurrentHashMap<>();
    private final AtomicBoolean ticking = new AtomicBoolean();
    private final AtomicBoolean publishingMovement = new AtomicBoolean();
    private final AtomicInteger pendingJoins = new AtomicInteger();
    private volatile boolean movementDirty;
    private boolean hasJoined;
    private final long createdAt;
    private volatile boolean closed;

    public RoomRuntime(RealtimeEnvironment environment, String roomId, RoomLayout layout, RealtimeProperties properties,
            Executor pool, Clock clock, Runnable remove, ScreenShareMedia media) {
        state = new RoomState(roomId, layout, properties.roomCapacity(), properties.maxItems());
        screenSharing = new RoomScreenSharing(state, environment, media);
        nearbyMedia = new RoomNearbyMedia(state, environment, media, peers);
        this.clock = clock;
        createdAt = clock.millis();
        graceMs = properties.reconnectGraceMs();
        this.remove = remove;
        mailbox = new RoomExecutor(pool, properties.roomQueueCapacity(), error -> terminate("ROOM_FAILURE"));
    }

    public void join(Peer peer, Admission admission, RoomLayout layout) {
        if (closed) { reject(peer, "ROOM_CLOSED", true); return; }
        pendingJoins.incrementAndGet();
        control(() -> {
            try {
            synchronized (this) {
            if (peer.isClosed()) return;
            if (closed) { reject(peer, "ROOM_CLOSED", true); return; }
            try {
                Peer previous = peers.get(admission.memberId());
                if (previous != null && previous.order() > peer.order()) { peer.close(4002, "CONNECTION_REPLACED"); return; }
                applyLayout(layout);
                if (previous != null && previous != peer) {
                    screenSharing.removeParticipant(admission.memberId());
                    nearbyMedia.remove(admission.memberId());
                }
                state.join(admission, peer.generation(), clock.millis());
                peers.put(admission.memberId(), peer);
                results.put(admission.memberId(), new LinkedHashMap<>());
                peer.joined(admission.displayName());
                hasJoined = true;
                if (previous != null && previous != peer) previous.close(4002, "CONNECTION_REPLACED");
                snapshot(peer, "ROOM_SNAPSHOT", clock.millis(), List.of());
                broadcast();
            } catch (RuleViolation error) { reject(peer, error.code(), true); }
            }
            } finally { pendingJoins.decrementAndGet(); }
        });
    }

    public void leave(Peer peer) {
        control(() -> {
            String memberId = peer.identity().memberId();
            if (closed || peers.get(memberId) != peer) return;
            if (state.leave(memberId, peer.generation(), clock.millis())) {
                screenSharing.removeParticipant(memberId);
                nearbyMedia.remove(memberId);
                peers.remove(memberId, peer);
                results.remove(memberId);
                pendingMoves.remove(peer.generation());
                broadcast();
            }
        });
    }

    public void message(Peer peer, Map<String, Object> message) {
        // Receipt affects only this socket's writer. It must not split pending MOVE inputs.
        if ("MOVEMENT_ACK".equals(message.get("type"))) {
            if (peer.supportsMovementAck() && state.epoch().equals(message.get("roomEpoch"))
                    && peer.generation().equals(message.get("connectionGeneration"))) {
                double seq = Values.number(message, "frameSeq");
                if (seq > 0 && seq == Math.floor(seq) && seq <= 9007199254740991L) peer.acknowledgeMovement((long) seq);
            }
            return;
        }
        synchronized (peer) {
            if ("MOVE".equals(message.get("type"))) {
                AtomicReference<Map<String, Object>> pending = pendingMoves.get(peer.generation());
                if (pending != null) {
                    if (Values.number(message, "moveSeq") > Values.number(pending.get(), "moveSeq")) pending.set(message);
                    return;
                }
                AtomicReference<Map<String, Object>> delivery = new AtomicReference<>(message);
                pendingMoves.put(peer.generation(), delivery);
                if (!mailbox.submit(() -> {
                    Map<String, Object> latest;
                    synchronized (peer) {
                        pendingMoves.remove(peer.generation(), delivery);
                        latest = delivery.get();
                    }
                    process(peer, latest);
                }, false)) {
                    pendingMoves.remove(peer.generation(), delivery);
                    reject(peer, "OVERLOADED", true);
                }
            } else {
                pendingMoves.remove(peer.generation());
                if (!mailbox.submit(() -> process(peer, message), false)) reject(peer, "OVERLOADED", true);
            }
        }
    }

    private void process(Peer peer, Map<String, Object> message) {
        if (closed || peer.isClosed()) return;
        String memberId = peer.identity().memberId();
        String commandId = null;
        try {
            if (peers.get(memberId) != peer) throw new RuleViolation("CONNECTION_REPLACED");
            ParticipantState actor = state.actor(memberId, peer.generation());
            if (!state.epoch().equals(message.get("roomEpoch")) || !peer.generation().equals(message.get("connectionGeneration"))) {
                throw new RuleViolation("STALE_CONNECTION");
            }
            String type = Values.text(message, "type");
            if ((type.equals("COMMAND") || type.equals("RESYNC")) && screenSharing.expireOrRemoveInvalidAsset(clock.millis())) {
                broadcast();
            }
            if (type.equals("RESYNC")) {
                snapshot(peer, "ROOM_SNAPSHOT", clock.millis(), List.of());
                nearbyMedia.refresh(clock.millis(), true, peer);
                return;
            }
            if (type.equals("PING")) {
                peer.send(state.context("PONG", memberId, peer.generation(), clock.millis()), false, clock.millis());
                return;
            }
            if (type.equals("CHAT_SEND")) {
                String chatId = Values.text(message, "commandId");
                if (chatId.codePoints().anyMatch(RoomRuntime::isInvalidChatCharacter)) throw new RuleViolation("INVALID_MESSAGE");
                try {
                    sendChat(peer, actor, chatId, message.get("payload"));
                } catch (RuleViolation error) {
                    peer.send(commandResult(peer, chatId, false, error.code()), false, clock.millis());
                }
                return;
            }
            if (type.equals("COMMAND")) {
                commandId = Values.text(message, "commandId");
                CachedResult previous = results.get(memberId).get(commandId);
                if (previous != null && previous.expiresAt() > clock.millis()) {
                    if (previous.result().get("data") instanceof Map<?, ?> grant) {
                        if (grant.containsKey("sessionId")) {
                            if (!nearbyMedia.mayReplay(grant.get("sessionId"), actor)) throw new RuleViolation("NEARBY_MEDIA_NOT_FOUND");
                        } else if (!screenSharing.mayReplay(grant.get("shareId"), actor)) {
                            throw new RuleViolation("SCREEN_SHARE_NOT_FOUND");
                        }
                    }
                    peer.send(previous.result(), false, clock.millis());
                    return;
                }
            }
            if (Values.number(message, "layoutRevision") != state.layoutRevision()) throw new RuleViolation("LAYOUT_MISMATCH");
            Map<String, Object> payload = Values.object(message.get("payload"));
            if (type.equals("MOVE")) {
                double seq = Values.number(message, "moveSeq");
                if (seq < 1 || seq != Math.floor(seq) || seq > 9007199254740991L) throw new RuleViolation("INVALID_MESSAGE");
                if (state.move(memberId, peer.generation(), (long) seq, payload, clock.millis())) movementDirty = true;
            } else if (type.equals("COMMAND")) {
                String action = Values.text(payload, "action");
                if (RoomPlay.supports(action)) {
                    double aimPitch = action.equals("THROW_SNOWBALL") && payload.containsKey("aimPitch") ? Values.number(payload, "aimPitch") : 0;
                    RoomPlay.Event event = state.play(action, aimPitch, actor, this::connected, clock.millis());
                    result(peer, commandId, true, "OK", Map.of());
                    broadcast(List.of(event));
                } else if (RoomNearbyMedia.supports(action)) {
                    var data = nearbyMedia.command(action, payload, actor, peer, clock.millis());
                    result(peer, commandId, true, "OK", data);
                    nearbyMedia.refresh(clock.millis(), true, peer);
                } else if (RoomScreenSharing.supports(action)) {
                    var data = screenSharing.command(action, payload, actor, clock.millis());
                    result(peer, commandId, true, "OK", data);
                    if (!action.equals("WATCH_SCREEN_SHARE")) broadcast();
                } else {
                    state.command(memberId, peer.generation(), payload, clock.millis());
                    screenSharing.expireOrRemoveInvalidAsset(clock.millis());
                    result(peer, commandId, true, "OK", Map.of());
                    broadcast();
                }
            } else throw new RuleViolation("INVALID_MESSAGE");
        } catch (RuleViolation error) {
            if (commandId != null) result(peer, commandId, false, error.code(), Map.of());
            else peer.send(Map.of("type", "ERROR", "code", error.code(), "message", error.code(),
                    "reason", error.reason(), "retryable", false), false, clock.millis());
            if (error.code().equals("INVALID_MOVEMENT") || error.code().equals("LAYOUT_MISMATCH")) {
                snapshot(peer, "ROOM_SNAPSHOT", clock.millis(), List.of());
                nearbyMedia.refresh(clock.millis(), true, peer);
            }
        }
    }

    private void sendChat(Peer sender, ParticipantState actor, String commandId, Object payload) {
        if (!sender.supportsRoomChat()) throw new RuleViolation("CHAT_UNAVAILABLE");
        if (!(payload instanceof Map<?, ?> fields) || !(fields.get("text") instanceof String text)
                || text.length() > 200
                || text.codePoints().allMatch(c -> Character.isWhitespace(c) || Character.isSpaceChar(c) || c == 0xfeff)
                || text.codePoints().anyMatch(RoomRuntime::isInvalidChatCharacter)) {
            throw new RuleViolation("CHAT_INVALID_TEXT");
        }
        long now = clock.millis();
        if (!sender.allowChat(now)) throw new RuleViolation("CHAT_RATE_LIMITED");
        String messageId = UUID.randomUUID().toString();
        String content = text.strip();
        for (Peer recipient : peers.values()) {
            if (recipient.isClosed() || !recipient.supportsRoomChat()) continue;
            Map<String, Object> event = state.context("ROOM_CHAT", recipient.identity().memberId(), recipient.generation(), now);
            event.put("messageId", messageId);
            event.put("senderId", actor.memberId());
            event.put("displayName", actor.displayName());
            event.put("text", content);
            if (recipient == sender) event.put("commandId", commandId);
            recipient.send(event, false, now);
        }
    }

    private static boolean isInvalidChatCharacter(int codePoint) {
        return switch (Character.getType(codePoint)) {
            case Character.CONTROL, Character.SURROGATE, Character.LINE_SEPARATOR, Character.PARAGRAPH_SEPARATOR -> true;
            default -> false;
        };
    }

    private Map<String, Object> commandResult(Peer peer, String commandId, boolean success, String code) {
        Map<String, Object> result = state.context("COMMAND_RESULT", peer.identity().memberId(), peer.generation(), clock.millis());
        result.put("commandId", commandId);
        result.put("success", success);
        result.put("code", code);
        result.put("message", code);
        return result;
    }

    private void result(Peer peer, String commandId, boolean success, String code, Map<String, Object> data) {
        Map<String, Object> result = commandResult(peer, commandId, success, code);
        if (!data.isEmpty()) result.put("data", data);
        LinkedHashMap<String, CachedResult> cache = results.get(peer.identity().memberId());
        if (cache != null) {
            cache.entrySet().removeIf(entry -> entry.getValue().expiresAt() <= clock.millis());
            if (cache.size() >= 128) cache.remove(cache.keySet().iterator().next());
            cache.put(commandId, new CachedResult(result, clock.millis() + 60000));
        }
        peer.send(result, false, clock.millis());
    }

    public void updateRole(Peer peer, String role) {
        control(() -> {
            String memberId = peer.identity().memberId();
            if (closed || peer.isClosed() || peers.get(memberId) != peer) return;
            try {
                state.updateRole(memberId, peer.generation(), role);
                if (screenSharing.updateRole(memberId, role)) broadcast();
                if (!List.of("MEMBER", "LEADER", "GUEST").contains(role)) nearbyMedia.remove(memberId);
                nearbyMedia.refresh(clock.millis(), true);
            } catch (RuleViolation error) { peer.close(4001, error.code()); }
        });
    }

    public void layout(RoomLayout layout) {
        control(() -> { if (!closed) applyLayout(layout); });
    }

    private void applyLayout(RoomLayout layout) {
        long now = clock.millis();
        boolean changed = state.replaceLayout(layout, now);
        if (screenSharing.expireOrRemoveInvalidAsset(now) || changed) broadcast();
    }

    public void screenShareEvent(String shareId, String memberId, String event) {
        control(() -> {
            if (!closed && screenSharing.onMediaEvent(shareId, memberId, event, clock.millis())) broadcast();
        });
    }

    public void nearbyMediaEvent(String epoch, String sessionId, String event, String trackId, String source) {
        control(() -> {
            if (closed) return;
            nearbyMedia.onMediaEvent(epoch, sessionId, event, trackId, source);
            nearbyMedia.refresh(clock.millis(), true);
        });
    }

    public void christmasDiscovery(String targetId) {
        // A transient visual effect can be dropped if the room queue is full.
        mailbox.submit(() -> {
            if (closed) return;
            state.advanceControlSequence();
            long now = clock.millis();
            for (Peer peer : peers.values()) {
                Map<String, Object> update = state.snapshot("ROOM_STATE", peer.identity().memberId(), peer.generation(), now, peer.seatRefs());
                update.put("christmasDiscovery", targetId);
                peer.send(update, false, now);
            }
        }, true);
    }

    public void tick() {
        if (!ticking.compareAndSet(false, true)) return;
        if (!mailbox.submit(() -> {
            try {
                long now = clock.millis();
                boolean changed = state.tick(now);
                changed |= screenSharing.expireOrRemoveInvalidAsset(now);
                for (ParticipantState actor : state.participants()) {
                    Peer peer = peers.get(actor.memberId());
                    if (peer.isClosed()) {
                        changed |= screenSharing.removeParticipant(actor.memberId());
                        nearbyMedia.remove(actor.memberId());
                    }
                    if (peer.isClosed() && now - peer.disconnectedAt() >= graceMs) {
                        changed |= state.leave(actor.memberId(), peer.generation(), now);
                        peers.remove(actor.memberId());
                        results.remove(actor.memberId());
                    }
                }
                boolean publishedPlay = state.tickPlay(now, this::connected, this::broadcast);
                if (changed && !publishedPlay) broadcast();
                nearbyMedia.refresh(now, changed);
                if (peers.isEmpty() && pendingJoins.get() == 0 && (hasJoined || now - createdAt >= 5000)) terminate("EMPTY");
            } finally { ticking.set(false); }
        }, true)) { ticking.set(false); terminate("OVERLOADED"); }
    }

    public void publishMovement() {
        if (closed || !movementDirty || !publishingMovement.compareAndSet(false, true)) return;
        if (!mailbox.submit(() -> {
            try {
                movementDirty = false;
                List<ParticipantState> moved = state.drainMovements();
                if (moved.isEmpty()) return;
                long now = clock.millis();
                for (Peer peer : peers.values()) {
                    peer.send(state.movement(peer.identity().memberId(), peer.generation(), now, peer.seatRefs(), moved), true, now);
                }
            } finally { publishingMovement.set(false); }
        }, false)) publishingMovement.set(false);
    }

    private boolean connected(String memberId) {
        Peer peer = peers.get(memberId);
        return peer != null && !peer.isClosed();
    }

    private void broadcast() { broadcast(List.of()); }

    private void broadcast(List<RoomPlay.Event> events) {
        long now = clock.millis();
        for (Peer peer : peers.values()) snapshot(peer, "ROOM_STATE", now, events);
        // Correct the hit player's predicted movement using the same snapshot as a movement resync.
        for (String memberId : state.snowballReturnTargets(events)) {
            Peer peer = peers.get(memberId);
            snapshot(peer, "ROOM_SNAPSHOT", now, List.of(), true);
            nearbyMedia.refresh(now, true, peer);
        }
        nearbyMedia.refresh(now, true);
    }

    private void snapshot(Peer peer, String type, long now, List<RoomPlay.Event> events) {
        snapshot(peer, type, now, events, false);
    }

    private void snapshot(Peer peer, String type, long now, List<RoomPlay.Event> events, boolean snowballReturn) {
        Map<String, Object> snapshot = state.snapshot(type, peer.identity().memberId(), peer.generation(), now, peer.seatRefs());
        if (type.equals("ROOM_SNAPSHOT")) {
            snapshot.put("roomPlay", true);
            if (peer.supportsMovementAck()) snapshot.put("movementAck", true);
            snapshot.put("speedOnlyMovement", true);
            if (peer.supportsRoomChat()) snapshot.put("roomChat", true);
            if (nearbyMedia.enabled(peer)) snapshot.put("nearbyMedia", true);
        }
        if (!events.isEmpty()) snapshot.put("playEvents", events);
        if (snowballReturn) snapshot.put("snowballReturn", true);
        peer.send(snapshot, false, now);
    }

    private void control(Runnable action) {
        if (!mailbox.submit(action, true)) terminate("OVERLOADED");
    }

    public void terminate(String reason) {
        synchronized (this) {
            if (closed) return;
            closed = true;
            screenSharing.shutdown();
            nearbyMedia.shutdown();
            int code = reason.equals("SERVER_RESTART") || reason.equals("EMPTY") ? 1001 : reason.equals("ACCESS_DENIED") ? 4001 : 4004;
            for (Peer peer : peers.values()) peer.close(code, reason);
        }
        mailbox.close();
        pendingMoves.clear();
        remove.run();
    }

    private void reject(Peer peer, String code, boolean close) {
        peer.send(Map.of("type", "ERROR", "code", code, "message", code, "retryable", code.equals("OVERLOADED")), false, clock.millis());
        if (close) peer.close(code.equals("OVERLOADED") || code.equals("ROOM_CLOSED") ? 4004 : code.equals("LAYOUT_UPGRADE_REQUIRED") ? 4003 : 4001, code);
    }

    public boolean isClosed() { return closed; }
    List<String> connectedDisplayNames() {
        if (closed) return List.of();
        return peers.values().stream().map(Peer::connectedDisplayName).filter(Objects::nonNull).sorted().toList();
    }

    public boolean hasConnectedPlayers() { return !closed && peers.values().stream().anyMatch(peer -> peer.isJoined() && !peer.isClosed()); }
    public String roomId() { return state.roomId(); }
    public int queued() { return mailbox.queued(); }
}

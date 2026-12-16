package com.project.jarihana.realtime.room.domain;

import com.project.jarihana.realtime.auth.Admission;
import com.project.jarihana.realtime.interaction.InteractionService;
import com.project.jarihana.realtime.layout.RoomLayout;
import com.project.jarihana.realtime.transport.protocol.LegacyItemView;
import com.project.jarihana.realtime.transport.protocol.ParticipantView;
import com.project.jarihana.realtime.transport.protocol.Values;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Predicate;

/** Mutable state is confined to this room's serial executor. All published values are copies. */
public final class RoomState {
    private static final double MOVE_METERS_PER_SECOND = 9.0;
    private static final double MOVE_INITIAL_MARGIN_METERS = 0.75;
    private static final double MAX_MOVE_DISTANCE_METERS = 3.5;
    private static final int MAX_PLAY_EVENTS_PER_STATE = 200;

    private final String roomId;
    private final String epoch = UUID.randomUUID().toString();
    private final int capacity;
    private final int maxItems;
    private final Map<String, ParticipantState> participants = new LinkedHashMap<>();
    private final Map<String, ItemState> items = new LinkedHashMap<>();
    private final Map<String, AssetState> assets = new LinkedHashMap<>();
    private record MoveBudget(double remaining, long updatedAt) {}
    private final Map<String, MoveBudget> movementBudgets = new LinkedHashMap<>();
    private final InteractionService interactions = new InteractionService();
    private final RoomPlay play = new RoomPlay();
    private RoomLayout layout;
    private final Map<String, ScreenShare> screenShares = new LinkedHashMap<>();
    private long controlSeq;
    private long frameSeq;
    private final Set<String> movedMemberIds = new LinkedHashSet<>();

    public RoomState(String roomId, RoomLayout layout, int capacity, int maxItems) {
        this.roomId = roomId;
        this.layout = layout;
        this.capacity = capacity;
        this.maxItems = maxItems;
    }

    public void join(Admission admission, String generation, long now) {
        if (!roomId.equals(admission.roomId())) throw new RuleViolation("ACCESS_DENIED");
        ParticipantState previous = participants.get(admission.memberId());
        if (previous == null && participants.size() >= capacity) throw new RuleViolation("ROOM_FULL");
        ParticipantState joined = previous == null
                ? ParticipantState.join(admission, generation, layout.spawn(participants.values().stream().map(ParticipantState::position).toList()), now)
                : previous.reconnect(admission, generation, now);
        if (previous != null && previous.seat() == null) joined = joined.stand(layout.safe(previous.position()), now);
        participants.put(admission.memberId(), joined);
        movedMemberIds.remove(admission.memberId());
        movementBudgets.put(admission.memberId(), new MoveBudget(MOVE_INITIAL_MARGIN_METERS, now));
        controlSeq++;
    }

    public boolean leave(String memberId, String generation, long now) {
        ParticipantState actor = participants.get(memberId);
        if (actor == null || !actor.connectionGeneration().equals(generation)) return false;
        if (actor.heldItemId() != null) {
            ItemState item = items.get(actor.heldItemId());
            if (item != null) items.put(item.id(), item.dropAt(layout.safe(actor.position())));
        }
        for (Map.Entry<String, AssetState> entry : assets.entrySet()) {
            AssetState.Production production = entry.getValue().production();
            if (production != null && production.memberId().equals(memberId)) entry.setValue(entry.getValue().producing(null));
        }
        play.leave(memberId);
        participants.remove(memberId);
        movedMemberIds.remove(memberId);
        movementBudgets.remove(memberId);
        controlSeq++;
        return true;
    }

    public ParticipantState actor(String memberId, String generation) {
        ParticipantState actor = participants.get(memberId);
        if (actor == null || !actor.connectionGeneration().equals(generation)) throw new RuleViolation("CONNECTION_REPLACED");
        return actor;
    }

    public void updateRole(String memberId, String generation, String role) {
        ParticipantState actor = actor(memberId, generation);
        if (!actor.role().equals(role)) participants.put(memberId, actor.withRole(role));
    }

    public boolean move(String memberId, String generation, long seq, Map<String, Object> payload, long now) {
        ParticipantState actor = actor(memberId, generation);
        if (seq <= actor.lastMoveSeq()) return false;
        if (actor.seat() != null) throw new RuleViolation("SEATED");
        Vec3 point = Values.point(payload);
        double yaw = Values.number(payload, "yaw");
        String motion = Values.text(payload, "locomotion");
        if (!Set.of("idle", "walking", "running", "jumping").contains(motion) || Math.abs(yaw) > Math.PI * 10000) {
            throw new RuleViolation("INVALID_MOVEMENT", "INVALID_POSE");
        }
        MoveBudget previous = movementBudgets.get(memberId);
        double elapsedSeconds = Math.max(0, now - previous.updatedAt()) / 1000.0;
        double available = Math.min(MAX_MOVE_DISTANCE_METERS,
                previous.remaining() + MOVE_METERS_PER_SECOND * elapsedSeconds);
        double horizontal = Math.hypot(point.x() - actor.position().x(), point.z() - actor.position().z());
        if (horizontal > available + 0.000001) {
            throw new RuleViolation("INVALID_MOVEMENT", "SPEED_LIMIT");
        }
        participants.put(memberId, actor.move(point, yaw, motion, seq, now));
        movementBudgets.put(memberId, new MoveBudget(available - horizontal, now));
        movedMemberIds.add(memberId);
        frameSeq++;
        return true;
    }

    public void command(String memberId, String generation, Map<String, Object> payload, long now) {
        interactions.execute(this, actor(memberId, generation), payload, now);
        controlSeq++;
    }

    public RoomPlay.Event play(String action, double aimPitch, ParticipantState actor, Predicate<String> connected, long now) {
        RoomPlay.Event event = play.start(action, aimPitch, actor, participants.values(), layout, connected, now);
        controlSeq++;
        return event;
    }

    public boolean tickPlay(long now, Predicate<String> connected, Consumer<List<RoomPlay.Event>> publish) {
        List<RoomPlay.Event> events = play.tick(now, participants.values(), layout, connected);
        for (int start = 0; start < events.size(); start += MAX_PLAY_EVENTS_PER_STATE) {
            List<RoomPlay.Event> batch = events.subList(start, Math.min(start + MAX_PLAY_EVENTS_PER_STATE, events.size()));
            snowballReturnTargets(batch).forEach(memberId -> {
                ParticipantState target = participants.get(memberId);
                Vec3 spawn = layout.spawn(participants.values().stream()
                        .filter(actor -> !actor.memberId().equals(memberId)).map(ParticipantState::position).toList());
                participants.put(memberId, target.stand(spawn, now).move(spawn, 0, "idle", target.lastMoveSeq(), now));
                movementBudgets.put(memberId, new MoveBudget(MOVE_INITIAL_MARGIN_METERS, now));
            });
            controlSeq++;
            publish.accept(batch);
        }
        return !events.isEmpty();
    }

    public List<String> snowballReturnTargets(List<RoomPlay.Event> events) {
        if (!layout.geometry().hasNonNull("christmasScenery")) return List.of();
        return events.stream().filter(event -> event.kind().equals("SNOWBALL_END") && event.targetId() != null)
                .map(RoomPlay.Event::targetId).distinct().toList();
    }

    public boolean tick(long now) {
        boolean changed = false;
        for (ParticipantState actor : new ArrayList<>(participants.values())) {
            if (actor.emote() != null && actor.emote().expiresAt() <= now) {
                participants.put(actor.memberId(), actor.withEmote(null));
                changed = true;
            }
        }
        for (ItemState item : new ArrayList<>(items.values())) {
            if (item.location() != ItemState.Location.THROWN) continue;
            double seconds = (now - item.startedAt()) / 1000.0;
            Vec3 point = item.thrownPosition(seconds);
            if (point.y() <= layout.floorAt(point) || seconds >= 3) {
                items.put(item.id(), item.dropAt(layout.safe(point)));
                changed = true;
            }
        }
        for (Map.Entry<String, AssetState> entry : assets.entrySet()) {
            AssetState.Production production = entry.getValue().production();
            if (production == null || production.completesAt() > now) continue;
            ItemState item = items.get(production.itemId());
            if (item != null && item.location() == ItemState.Location.SURFACE &&
                    entry.getKey().equals(item.assetId()) && item.kind().equals("cup")) {
                items.put(item.id(), item.fill(production.kind()));
            }
            entry.setValue(entry.getValue().producing(null));
            changed = true;
        }
        if (changed) controlSeq++;
        return changed;
    }

    public boolean replaceLayout(RoomLayout next, long now) {
        if (next.revision() < layout.revision() || next.catalogGeneration() < layout.catalogGeneration()) return false;
        if (next.revision() == layout.revision() && next.catalogGeneration() == layout.catalogGeneration()) return false;
        if (next.revision() != layout.revision() || !next.assets().equals(layout.assets()) ||
                !next.itemRules().equals(layout.itemRules())) {
            new LayoutReconciliation().apply(this, next, now);
        }
        play.clearFlights();
        layout = next;
        controlSeq++;
        return true;
    }

    public void advanceControlSequence() {
        controlSeq++;
    }

    public Map<String, Object> snapshot(String type, String memberId, String generation, long now, boolean seatRefs) {
        Map<String, Object> result = context(type, memberId, generation, now);
        List<Map<String, Object>> shares = screenShares.values().stream().map(ScreenShare::snapshot).toList();
        result.put("screenShares", shares);
        // Earlier clients only know how to display a room's wall projector.
        result.put("screenShare", shares.stream().filter(share -> !share.containsKey("seatSlot")).findFirst().orElse(null));
        result.put("catalogGeneration", layout.catalogGeneration());
        result.put("participants", participants.values().stream()
                .map(actor -> ParticipantView.snapshot(actor, layout, seatRefs)).toList());
        result.put("items", items.values().stream().map(item -> LegacyItemView.project(item, layout)).toList());
        result.put("assets", Map.copyOf(assets));
        return result;
    }

    public Map<String, Object> context(String type, String memberId, String generation, long now) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("type", type);
        result.put("protocolVersion", 1);
        result.put("roomId", roomId);
        result.put("roomEpoch", epoch);
        result.put("connectionGeneration", generation);
        result.put("layoutRevision", layout.revision());
        result.put("controlSeq", controlSeq);
        result.put("frameSeq", frameSeq);
        result.put("serverTime", now);
        result.put("selfId", memberId);
        return result;
    }

    public List<ParticipantState> drainMovements() {
        List<ParticipantState> moved = movedMemberIds.stream().map(participants::get).toList();
        movedMemberIds.clear();
        return moved;
    }

    public Map<String, Object> movement(String memberId, String generation, long now, boolean seatRefs,
            List<ParticipantState> moved) {
        Map<String, Object> result = context("MOVEMENT_FRAME", memberId, generation, now);
        result.put("participants", moved.stream()
                .map(actor -> ParticipantView.movement(actor, layout, seatRefs)).toList());
        return result;
    }

    public List<ScreenShare> screenShares() { return List.copyOf(screenShares.values()); }
    public ScreenShare screenShare(String shareId) { return screenShares.get(shareId); }

    public boolean occupiesSeat(String memberId, String assetId, int slot) {
        ParticipantState participant = participants.get(memberId);
        return participant != null && new ParticipantState.Seat(assetId, slot).equals(participant.seat());
    }

    public void put(ScreenShare share) {
        screenShares.put(share.shareId(), share);
        controlSeq++;
    }

    public void removeScreenShare(String shareId) {
        screenShares.remove(shareId);
        controlSeq++;
    }

    public void put(ParticipantState participant) { participants.put(participant.memberId(), participant); }
    public void put(ItemState item) {
        if (!items.containsKey(item.id()) && items.size() >= maxItems) throw new RuleViolation("ITEM_LIMIT");
        items.put(item.id(), item);
    }
    public void put(String assetId, AssetState state) { assets.put(assetId, state); }
    public void removeItem(String id) { items.remove(id); }
    public void removeAssetState(String id) { assets.remove(id); }
    public ItemState item(String id) {
        ItemState item = items.get(id);
        if (item == null) throw new RuleViolation("ITEM_NOT_FOUND");
        return item;
    }
    public AssetState assetState(String id) { return assets.getOrDefault(id, AssetState.initial()); }
    public List<ParticipantState> participants() { return List.copyOf(participants.values()); }
    public List<ItemState> items() { return List.copyOf(items.values()); }
    public Map<String, AssetState> assetStates() { return Map.copyOf(assets); }
    public RoomLayout layout() { return layout; }
    public String epoch() { return epoch; }
    public String roomId() { return roomId; }
    public long layoutRevision() { return layout.revision(); }
    public long frameSeq() { return frameSeq; }
}

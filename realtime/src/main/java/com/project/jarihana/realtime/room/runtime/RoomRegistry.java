package com.project.jarihana.realtime.room.runtime;

import com.project.jarihana.realtime.auth.Admission;
import com.project.jarihana.realtime.auth.AdmissionTokenVerifier;
import com.project.jarihana.realtime.auth.AdmissionTokenVerifier.Identity;
import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.config.RealtimeProperties;
import com.project.jarihana.realtime.layout.LayoutCatalog;
import com.project.jarihana.realtime.media.ScreenShareMedia;
import com.project.jarihana.realtime.layout.BlueprintRef;
import com.project.jarihana.realtime.layout.RoomLayout;
import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.persistence.RoomReadRepository;
import com.project.jarihana.realtime.transport.protocol.Values;
import com.project.jarihana.realtime.transport.websocket.Peer;
import com.project.jarihana.realtime.transport.websocket.RealtimeSocketMetrics;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Tags;
import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.CloseStatus;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public final class RoomRegistry {
    private static final Logger log = LoggerFactory.getLogger(RoomRegistry.class);
    private final RealtimeProperties properties;
    private final AdmissionTokenVerifier tokens;
    private final RoomReadRepository roomReads;
    private final LayoutCatalog catalog;
    private final ScreenShareMedia media;
    private final ObjectMapper mapper;
    private final Clock clock;
    private final RealtimeSocketMetrics socketMetrics;
    private final Map<RealtimeEnvironment, Long> lastDatabaseWarning = new ConcurrentHashMap<>();
    private final Map<String, Peer> peers = new ConcurrentHashMap<>();
    private final Map<RoomKey, RoomRuntime> rooms = new ConcurrentHashMap<>();
    private final Map<TokenKey, Long> consumedTokens = new ConcurrentHashMap<>();
    private final Map<RealtimeEnvironment, NotificationState> notifications = new EnumMap<>(RealtimeEnvironment.class);
    private final ExecutorService roomWorkers;
    private final ExecutorService databaseWorkers;
    private final ExecutorService writers;
    private final ExecutorService closers;
    private final ScheduledExecutorService scheduler;
    private volatile boolean stopped;

    public RoomRegistry(RealtimeProperties properties, AdmissionTokenVerifier tokens, RoomReadRepository roomReads,
            LayoutCatalog catalog, ObjectMapper mapper, Clock clock, MeterRegistry metrics, ScreenShareMedia media) {
        this.properties = properties;
        this.tokens = tokens;
        this.roomReads = roomReads;
        this.catalog = catalog;
        this.media = media;
        this.mapper = mapper;
        this.clock = clock;
        socketMetrics = new RealtimeSocketMetrics(metrics);
        roomWorkers = pool("room-", Math.min(8, Math.max(2, Runtime.getRuntime().availableProcessors())), properties.maxRooms() * 2);
        databaseWorkers = pool("room-db-", 8, 128);
        writers = Executors.newVirtualThreadPerTaskExecutor();
        closers = pool("socket-close-", 8, properties.maxConnections());
        scheduler = Executors.newSingleThreadScheduledExecutor(Thread.ofPlatform().name("room-tick-", 0).factory());
        metrics.gauge("realtime.connections", peers, Map::size);
        metrics.gauge("realtime.rooms", rooms, Map::size);
        metrics.gauge("realtime.outbound.bytes", peers, values -> values.values().stream().mapToLong(Peer::bufferedBytes).sum());
        metrics.gauge("realtime.room.queue", rooms, values -> values.values().stream().mapToInt(RoomRuntime::queued).sum());
        for (RealtimeEnvironment environment : RealtimeEnvironment.values()) {
            notifications.put(environment, new NotificationState(clock.millis()));
            Tags tags = Tags.of("environment", environment.name().toLowerCase(Locale.ROOT));
            metrics.gauge("realtime.active.players", tags, peers, values -> values.values().stream()
                    .filter(peer -> peer.isJoined() && !peer.isClosed() && peer.identity().environment() == environment).count());
            metrics.gauge("realtime.active.rooms", tags, rooms, values -> values.entrySet().stream()
                    .filter(room -> room.getKey().environment() == environment && room.getValue().hasConnectedPlayers()).count());
        }
        scheduler.scheduleAtFixedRate(this::tickSafely, 50, 50, TimeUnit.MILLISECONDS);
        scheduler.scheduleAtFixedRate(this::publishMovementSafely, 25, 25, TimeUnit.MILLISECONDS);
    }

    private static ExecutorService pool(String name, int threads, int queued) {
        return new ThreadPoolExecutor(threads, threads, 0, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(queued),
                Thread.ofPlatform().name(name, 0).factory(), new ThreadPoolExecutor.AbortPolicy());
    }

    public List<ConnectedRoom> connectedRooms() {
        List<ConnectedRoom> active = new ArrayList<>();
        rooms.forEach((key, room) -> {
            List<String> displayNames = room.connectedDisplayNames();
            if (!displayNames.isEmpty()) {
                active.add(new ConnectedRoom(key.environment().name().toLowerCase(Locale.ROOT), key.roomId(), displayNames));
            }
        });
        return List.copyOf(active);
    }

    public record ConnectedRoom(String environment, String roomId, List<String> displayNames) {}

    public synchronized void open(WebSocketSession socket) {
        Peer peer = new Peer(socket, mapper, writers, closers, properties.outboundBytes(), clock.millis(), socketMetrics);
        if (stopped || !properties.enabled()) { peer.close(4001, "REALTIME_UNAVAILABLE"); return; }
        if (peers.size() >= properties.maxConnections()) { peer.close(4004, "OVERLOADED"); return; }
        peers.put(socket.getId(), peer);
    }

    public void message(String socketId, Map<String, Object> message) {
        Peer peer = peers.get(socketId);
        if (peer == null || peer.isClosed()) return;
        peer.markSeen(clock.millis());
        try {
            String type = Values.text(message, "type");
            if (type.equals("AUTH_JOIN")) {
                if (Values.number(message, "protocolVersion") != 1) throw new RuleViolation("PROTOCOL_MISMATCH");
                Object seatFlag = message.getOrDefault("seatRefs", false);
                if (!(seatFlag instanceof Boolean seatRefs)) throw new RuleViolation("INVALID_MESSAGE");
                Object chatFlag = message.getOrDefault("roomChat", false);
                if (!(chatFlag instanceof Boolean roomChat)) throw new RuleViolation("INVALID_MESSAGE");
                Object mediaFlag = message.getOrDefault("nearbyMediaRoster", false);
                if (!(mediaFlag instanceof Boolean nearbyMedia)) throw new RuleViolation("INVALID_MESSAGE");
                if (!(message.getOrDefault("movementAck", false) instanceof Boolean movementAck)) {
                    throw new RuleViolation("INVALID_MESSAGE");
                }
                if (!peer.beginAuth(seatRefs, roomChat, nearbyMedia, movementAck)) throw new RuleViolation("ALREADY_AUTHENTICATED");
                Object raw = message.get("token");
                if (!(raw instanceof String token) || token.length() > 4096) throw new RuleViolation("INVALID_TOKEN");
                submit(() -> authenticate(peer, token), () -> reject(peer, "OVERLOADED"));
                return;
            }
            if (!peer.isJoined()) throw new RuleViolation("AUTH_REQUIRED");
            RoomRuntime room = rooms.get(roomKey(peer.identity()));
            if (room == null || room.isClosed()) throw new RuleViolation("ROOM_CLOSED");
            room.message(peer, message);
        } catch (RuleViolation error) { reject(peer, error.code()); }
    }

    public void malformed(String socketId) {
        Peer peer = peers.get(socketId);
        if (peer != null) reject(peer, "INVALID_MESSAGE");
    }

    public void transportError(String socketId) {
        Peer peer = peers.get(socketId);
        if (peer != null) peer.close(4004, "TRANSPORT_ERROR");
    }

    public void disconnected(String socketId) {
        disconnected(socketId, CloseStatus.NO_CLOSE_FRAME);
    }

    public void disconnected(String socketId, CloseStatus status) {
        Peer peer = peers.remove(socketId);
        if (peer == null) return;
        peer.disconnected(clock.millis());
        if (status.getCode() == 1000 && "LEAVE".equals(status.getReason()) && peer.identity() != null) {
            RoomRuntime room = rooms.get(roomKey(peer.identity()));
            if (room != null) room.leave(peer);
        }
    }

    private void authenticate(Peer peer, String token) {
        try {
            var identity = tokens.verify(token);
            if (peer.isClosed() || stopped) return;
            peer.identify(identity);
            synchronized (consumedTokens) {
                if (consumedTokens.size() >= properties.maxConnections() * 4) throw new RuleViolation("OVERLOADED");
                TokenKey tokenKey = new TokenKey(identity.environment(), identity.tokenId());
                if (consumedTokens.putIfAbsent(tokenKey, identity.expiresAt()) != null) throw new RuleViolation("TOKEN_REPLAYED");
            }
            admit(peer, identity);
        } catch (RuleViolation error) { reject(peer, error.code()); }
        catch (RuntimeException error) {
            if (peer.identity() != null) warnOnDatabaseFailure(error, peer.identity().environment(), "admission");
            reject(peer, "BACKEND_UNAVAILABLE");
        }
    }

    private void admit(Peer peer, Identity identity) {
        NotificationState state = notifications.get(identity.environment());
        for (int attempt = 0; attempt < 3; attempt++) {
            long revision;
            synchronized (state) {
                if (state.unavailableSince >= 0) throw new RuleViolation("BACKEND_UNAVAILABLE");
                revision = state.revision;
            }
            Admission admission = roomReads.admission(identity.environment(), identity.roomId(), identity.memberId());
            validate(admission, peer);
            RoomLayout layout = readLayout(identity.environment(), admission.layoutRevision(), admission.room(), admission.blueprint());
            synchronized (state) {
                if (peer.isClosed() || stopped) return;
                if (state.revision != revision) continue;
                acquire(roomKey(identity), layout).join(peer, admission, layout);
                return;
            }
        }
        throw new RuleViolation("BACKEND_UNAVAILABLE");
    }

    private static void validate(Admission admission, Peer peer) {
        if (!peer.identity().memberId().equals(admission.memberId()) || !peer.identity().roomId().equals(admission.roomId()) ||
                admission.displayName() == null || admission.avatarColor() == null || admission.role() == null) {
            throw new RuleViolation("INVALID_ADMISSION");
        }
    }

    private static RoomKey roomKey(Identity identity) {
        return new RoomKey(identity.environment(), identity.roomId());
    }

    private synchronized RoomRuntime acquire(RoomKey key, RoomLayout layout) {
        RoomRuntime room = rooms.get(key);
        if (room != null && !room.isClosed()) return room;
        if (stopped || rooms.size() >= properties.maxRooms()) throw new RuleViolation("OVERLOADED");
        RoomRuntime created = new RoomRuntime(key.environment(), key.roomId(), layout, properties, roomWorkers, clock,
                () -> rooms.computeIfPresent(key, (id, current) -> current.isClosed() ? null : current), media);
        rooms.put(key, created);
        return created;
    }

    private void publishMovementSafely() {
        if (stopped) return;
        try { rooms.values().forEach(RoomRuntime::publishMovement); }
        catch (RuntimeException error) { log.error("Realtime movement publishing failed", error); }
    }

    private void tickSafely() {
        try { tick(); }
        catch (RuntimeException error) { log.error("Realtime maintenance failed", error); }
    }

    private void tick() {
        if (stopped) return;
        long now = clock.millis();
        consumedTokens.entrySet().removeIf(entry -> entry.getValue() <= now);
        for (Peer peer : peers.values()) {
            if (peer.isClosed()) { peers.remove(peer.socketId(), peer); continue; }
            if (expireUnsynchronizedAccess(peer, now)) continue;
            if (!peer.isJoined() && now - peer.openedAt() > properties.authenticationTimeoutMs()) peer.close(4005, "AUTH_TIMEOUT");
            else if (now - peer.lastSeen() > properties.heartbeatTimeoutMs()) peer.close(4004, "HEARTBEAT_TIMEOUT");
            else if (peer.stalled(now)) peer.close(4004, "SLOW_CONSUMER");
        }
        rooms.values().forEach(RoomRuntime::tick);
    }

    private boolean expireUnsynchronizedAccess(Peer peer, long now) {
        Identity identity = peer.identity();
        if (identity == null) return false;
        NotificationState state = notifications.get(identity.environment());
        if (state.unavailableSince < 0) return false;
        synchronized (state) {
            if (state.unavailableSince < 0 || now - state.unavailableSince < properties.notificationOutageGrace().toMillis()) {
                return false;
            }
            peer.close(4001, "ACCESS_EXPIRED");
            return true;
        }
    }

    public void notificationsDisconnected(RealtimeEnvironment environment) {
        NotificationState state = notifications.get(environment);
        synchronized (state) {
            if (state.unavailableSince < 0) state.unavailableSince = clock.millis();
            state.revision++;
        }
    }

    public void reconcileNotifications(RealtimeEnvironment environment) {
        refreshPermissions(environment, null, null);
        roomReads.refreshCatalog(environment);
        refreshLayouts(environment);
    }

    public void notificationsReady(RealtimeEnvironment environment) {
        NotificationState state = notifications.get(environment);
        synchronized (state) {
            state.unavailableSince = -1;
            state.revision++;
        }
    }

    public void screenShareEvent(RealtimeEnvironment environment, String roomId, String shareId, String memberId, String event) {
        RoomRuntime room = rooms.get(new RoomKey(environment, roomId));
        if (room != null && !room.isClosed()) room.screenShareEvent(shareId, memberId, event);
        else if ("participant_joined".equals(event)) media.close(environment, roomId, shareId);
    }

    public void christmasDiscovery(RealtimeEnvironment environment, String roomId, String targetId) {
        RoomRuntime room = rooms.get(new RoomKey(environment, roomId));
        if (room != null) room.christmasDiscovery(targetId);
    }

    public void nearbyMediaEvent(RealtimeEnvironment environment, String roomId, String epoch, String sessionId,
            String event, String trackId, String source) {
        RoomRuntime room = rooms.get(new RoomKey(environment, roomId));
        if (room != null && !room.isClosed()) room.nearbyMediaEvent(epoch, sessionId, event, trackId, source);
        else if (event.equals("participant_joined")) media.removeNearby(environment, roomId, epoch, sessionId);
    }

    public void layoutChanged(RealtimeEnvironment environment, String roomId) {
        beginChange(environment);
        RoomKey key = new RoomKey(environment, roomId);
        RoomRuntime room = rooms.get(key);
        if (room != null) refreshLayout(key, room);
    }

    public void catalogChanged(RealtimeEnvironment environment) {
        beginChange(environment);
        if (roomReads.refreshCatalog(environment)) refreshLayouts(environment);
    }

    public void permissionsChanged(RealtimeEnvironment environment, String roomId, String memberId) {
        beginChange(environment);
        refreshPermissions(environment, roomId, memberId);
    }

    private void beginChange(RealtimeEnvironment environment) {
        NotificationState state = notifications.get(environment);
        synchronized (state) {
            // Do not enqueue admissions read before an invalidation overtook them.
            state.revision++;
        }
    }

    private void refreshPermissions(RealtimeEnvironment environment, String roomId, String memberId) {
        for (Peer peer : peers.values()) {
            Identity identity = peer.identity();
            if (peer.isClosed() || identity == null || identity.environment() != environment ||
                    (roomId != null && !roomId.equals(identity.roomId())) ||
                    (memberId != null && !memberId.equals(identity.memberId()))) continue;
            RoomRuntime room = rooms.get(roomKey(identity));
            if (room == null) continue;
            try {
                String role = roomReads.access(environment, identity.roomId(), identity.memberId());
                room.updateRole(peer, role);
            } catch (RuleViolation error) {
                reject(peer, error.code());
            }
        }
    }

    private void refreshLayout(RoomKey key, RoomRuntime room) {
        try {
            var stored = roomReads.layout(key.environment(), key.roomId());
            room.layout(readLayout(key.environment(), stored.revision(), stored.room(), stored.blueprint()));
        } catch (RuleViolation error) {
            room.terminate(error.code());
        }
    }

    private void refreshLayouts(RealtimeEnvironment environment) {
        rooms.forEach((key, room) -> {
            if (key.environment() == environment) refreshLayout(key, room);
        });
    }

    private RoomLayout readLayout(RealtimeEnvironment environment, long revision, JsonNode room, BlueprintRef blueprint) {
        var runtime = roomReads.blueprint(environment, blueprint);
        JsonNode document = runtime.document(room);
        var definitions = roomReads.catalog(environment, document);
        return catalog.read(revision, definitions.generation(), document, runtime, definitions.furniture(), definitions.portableItems());
    }

    private void submit(Runnable work, Runnable rejected) {
        try { databaseWorkers.execute(work); }
        catch (RejectedExecutionException error) { rejected.run(); }
    }

    private void warnOnDatabaseFailure(RuntimeException error, RealtimeEnvironment environment, String operation) {
        if (!(error instanceof DataAccessException)) return;
        long now = clock.millis();
        lastDatabaseWarning.compute(environment, (key, previous) -> {
            if (previous != null && now - previous < 60_000) return previous;
            log.warn("Realtime database read failed environment={} operation={}", environment, operation);
            return now;
        });
    }

    private void reject(Peer peer, String code) {
        boolean retryable = code.equals("OVERLOADED") || code.equals("BACKEND_UNAVAILABLE") || code.equals("ROOM_CLOSED");
        peer.send(Map.of("type", "ERROR", "code", code, "message", code, "retryable", retryable), false, clock.millis());
        int closeCode = retryable ? 4004 : code.equals("PROTOCOL_MISMATCH") || code.equals("LAYOUT_UPGRADE_REQUIRED") ? 4003 : 4001;
        peer.close(closeCode, code);
    }

    @PreDestroy
    public void shutdown() {
        stopped = true;
        log.info("Stopping realtime service connections={} rooms={}", peers.size(), rooms.size());
        scheduler.shutdownNow();
        rooms.values().forEach(room -> room.terminate("SERVER_RESTART"));
        peers.values().forEach(peer -> peer.close(1001, "SERVER_RESTART"));
        databaseWorkers.shutdownNow();
        roomWorkers.shutdownNow();
        writers.shutdownNow();
        closers.shutdown();
    }

    private static final class NotificationState {
        private volatile long unavailableSince;
        private long revision;

        private NotificationState(long unavailableSince) {
            this.unavailableSince = unavailableSince;
        }
    }

    private record RoomKey(RealtimeEnvironment environment, String roomId) {}
    private record TokenKey(RealtimeEnvironment environment, String tokenId) {}
}

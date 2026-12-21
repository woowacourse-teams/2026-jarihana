package com.project.jarihana.realtime.transport.websocket;

import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;
import java.util.function.Consumer;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.ObjectMapper;

/** A single writer per connection; movement is merged per participant after the last control barrier. */
public final class SessionOutbound {
    private record Packet(TextMessage message, Map<String, Object> value, boolean movement, long queuedAt) {}
    // At a 25 ms publish interval this permits 100 ms of full-rate traffic before coalescing.
    private static final int MAX_UNACKNOWLEDGED_FRAMES = 4;
    private final Deque<Long> unacknowledged = new ArrayDeque<>();
    private boolean movementAck;
    private final WebSocketSession socket;
    private final ObjectMapper mapper;
    private final Executor writers;
    private final int byteLimit;
    private final Consumer<String> failure;
    private final Deque<Packet> queue = new ArrayDeque<>();
    private long bytes;
    private boolean scheduled;
    private boolean closed;
    private volatile long sendingSince;

    public SessionOutbound(WebSocketSession socket, ObjectMapper mapper, Executor writers, int byteLimit, Consumer<String> failure) {
        this.socket = socket;
        this.mapper = mapper;
        this.writers = writers;
        this.byteLimit = byteLimit;
        this.failure = failure;
    }

    public synchronized void enableMovementAck() {
        movementAck = true;
    }

    public synchronized void acknowledge(long frameSeq) {
        // Only release frames actually sent on this connection. Sequence numbers may have gaps.
        if (!unacknowledged.contains(frameSeq)) return;
        while (unacknowledged.removeFirst() != frameSeq) { /* cumulative acknowledgement */ }
        scheduleIfReady();
    }

    public synchronized boolean enqueue(Map<String, Object> value, boolean movement, long now) {
        if (closed || !socket.isOpen()) return false;
        long queuedAt = now;
        Packet previous = queue.peekLast();
        if (movement && previous != null && previous.movement() && sameContext(previous.value(), value)) {
            value = mergeMovement(previous.value(), value);
            queuedAt = previous.queuedAt();
            bytes -= queue.removeLast().message().getPayloadLength();
        }
        Map<String, Object> retained = movement ? copyMovement(value) : Map.of();
        Packet packet = new Packet(new TextMessage(mapper.writeValueAsBytes(value)), retained, movement, queuedAt);
        if (bytes + packet.message().getPayloadLength() > byteLimit || queue.size() >= 256) {
            close();
            failure.accept("SLOW_CONSUMER");
            return false;
        }
        queue.addLast(packet);
        bytes += packet.message().getPayloadLength();
        return scheduleIfReady();
    }

    private boolean ready() {
        return !closed && !queue.isEmpty() && (!queue.getFirst().movement()
                || unacknowledged.size() < MAX_UNACKNOWLEDGED_FRAMES);
    }

    private boolean scheduleIfReady() {
        if (scheduled || !ready()) return true;
        scheduled = true;
        try {
            writers.execute(this::drain);
            return true;
        } catch (RejectedExecutionException error) {
            close();
            failure.accept("OVERLOADED");
            return false;
        }
    }

    private static boolean sameContext(Map<String, Object> previous, Map<String, Object> next) {
        return List.of("roomEpoch", "connectionGeneration", "layoutRevision", "controlSeq").stream()
                .allMatch(key -> Objects.equals(previous.get(key), next.get(key)));
    }

    private static Map<String, Object> copyMovement(Map<String, Object> value) {
        var copy = new LinkedHashMap<>(value);
        if (value.get("participants") instanceof List<?> participants) {
            copy.put("participants", participants.stream().map(actor -> Map.copyOf((Map<?, ?>) actor)).toList());
        }
        return Map.copyOf(copy);
    }

    private static Map<String, Object> mergeMovement(Map<String, Object> previous, Map<String, Object> next) {
        if (!(previous.get("participants") instanceof List<?> before)
                || !(next.get("participants") instanceof List<?> after)) return next;
        Map<Object, Object> participants = new LinkedHashMap<>();
        for (Object entry : before) participants.put(((Map<?, ?>) entry).get("memberId"), entry);
        for (Object entry : after) participants.put(((Map<?, ?>) entry).get("memberId"), entry);
        var merged = new LinkedHashMap<>(next);
        merged.put("participants", List.copyOf(participants.values()));
        return merged;
    }

    private void drain() {
        while (true) {
            Packet packet;
            synchronized (this) {
                if (!ready()) { scheduled = false; return; }
                packet = queue.removeFirst();
                if (movementAck && packet.movement()) {
                    unacknowledged.addLast(((Number) packet.value().get("frameSeq")).longValue());
                }
                bytes -= packet.message().getPayloadLength();
                sendingSince = System.currentTimeMillis();
            }
            try { socket.sendMessage(packet.message()); }
            catch (IOException | RuntimeException error) {
                failure.accept("TRANSPORT_ERROR");
                close();
                return;
            } finally { sendingSince = 0; }
        }
    }

    public synchronized boolean stalled(long now) {
        return sendingSince > 0 && now - sendingSince > 5000 || !queue.isEmpty() && now - queue.peekFirst().queuedAt() > 5000;
    }

    public synchronized long bufferedBytes() { return bytes; }
    public synchronized void close() { closed = true; queue.clear(); unacknowledged.clear(); bytes = 0; }
}

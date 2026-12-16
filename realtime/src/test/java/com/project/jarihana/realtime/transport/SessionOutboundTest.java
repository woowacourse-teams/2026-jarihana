package com.project.jarihana.realtime.transport;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.project.jarihana.realtime.transport.websocket.SessionOutbound;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class SessionOutboundTest {
    @Test
    void movementCoalescingNeverCrossesControlBarrier() throws Exception {
        var socket = mock(WebSocketSession.class);
        when(socket.isOpen()).thenReturn(true);
        List<Runnable> scheduled = new ArrayList<>();
        List<String> sent = new ArrayList<>();
        doAnswer(invocation -> { sent.add(((TextMessage) invocation.getArgument(0)).getPayload()); return null; }).when(socket).sendMessage(any());
        var outbound = new SessionOutbound(socket, JsonMapper.builder().build(), scheduled::add, 4096, reason -> { throw new AssertionError(reason); });
        outbound.enqueue(Map.of("seq", 1), true, 1000);
        outbound.enqueue(Map.of("seq", 2), true, 1000);
        outbound.enqueue(Map.of("type", "CONTROL"), false, 1000);
        outbound.enqueue(Map.of("seq", 3), true, 1000);
        outbound.enqueue(Map.of("seq", 4), true, 1000);
        assertThat(scheduled).hasSize(1);
        scheduled.getFirst().run();
        assertThat(sent).containsExactly("{\"seq\":2}", "{\"type\":\"CONTROL\"}", "{\"seq\":4}");
        assertThat(outbound.bufferedBytes()).isZero();
    }

    @Test
    void sparseMovementKeepsEachParticipantAndUsesTheLatestEnvelope() throws Exception {
        var socket = mock(WebSocketSession.class);
        when(socket.isOpen()).thenReturn(true);
        List<Runnable> scheduled = new ArrayList<>();
        List<String> sent = new ArrayList<>();
        doAnswer(invocation -> { sent.add(((TextMessage) invocation.getArgument(0)).getPayload()); return null; }).when(socket).sendMessage(any());
        var mapper = JsonMapper.builder().build();
        var outbound = new SessionOutbound(socket, mapper, scheduled::add, 4096, reason -> { throw new AssertionError(reason); });
        outbound.enqueue(frame(1, List.of(actor("A", 10), actor("B", 20))), true, 1000);
        outbound.enqueue(frame(2, List.of(actor("A", 11), actor("C", 30))), true, 2000);
        var expected = frame(2, List.of(actor("A", 11), actor("B", 20), actor("C", 30)));
        assertThat(outbound.bufferedBytes()).isEqualTo(mapper.writeValueAsBytes(expected).length);
        assertThat(outbound.stalled(6000)).isFalse();
        assertThat(outbound.stalled(6001)).isTrue();
        scheduled.getFirst().run();
        assertThat(sent).hasSize(1);
        assertThat(mapper.readTree(sent.getFirst())).isEqualTo(mapper.valueToTree(expected));
        assertThat(outbound.bufferedBytes()).isZero();
    }

    @Test
    void sparseMovementDoesNotCarryParticipantsAcrossControls() throws Exception {
        var socket = mock(WebSocketSession.class);
        when(socket.isOpen()).thenReturn(true);
        List<Runnable> scheduled = new ArrayList<>();
        List<String> sent = new ArrayList<>();
        doAnswer(invocation -> { sent.add(((TextMessage) invocation.getArgument(0)).getPayload()); return null; }).when(socket).sendMessage(any());
        var mapper = JsonMapper.builder().build();
        var outbound = new SessionOutbound(socket, mapper, scheduled::add, 4096, reason -> { throw new AssertionError(reason); });
        var before = frame(1, List.of(actor("A", 10)));
        Map<String, Object> control = Map.of("type", "ROOM_STATE");
        var after = frame(2, List.of(actor("B", 20)));
        outbound.enqueue(before, true, 1000);
        outbound.enqueue(control, false, 1000);
        outbound.enqueue(after, true, 1000);
        scheduled.getFirst().run();
        assertThat(sent.stream().map(mapper::readTree).toList()).containsExactly(
                mapper.valueToTree(before), mapper.valueToTree(control), mapper.valueToTree(after));
    }

    @Test
    void movementFromDifferentContextsIsNotMerged() throws Exception {
        for (String field : List.of("roomEpoch", "connectionGeneration", "layoutRevision", "controlSeq")) {
            var socket = mock(WebSocketSession.class);
            when(socket.isOpen()).thenReturn(true);
            List<Runnable> scheduled = new ArrayList<>();
            List<String> sent = new ArrayList<>();
            doAnswer(invocation -> { sent.add(((TextMessage) invocation.getArgument(0)).getPayload()); return null; }).when(socket).sendMessage(any());
            var mapper = JsonMapper.builder().build();
            var outbound = new SessionOutbound(socket, mapper, scheduled::add, 4096, reason -> { throw new AssertionError(reason); });
            var before = frame(1, List.of(actor("A", 10)));
            var after = new LinkedHashMap<>(frame(2, List.of(actor("B", 20))));
            after.put(field, "changed");
            outbound.enqueue(before, true, 1000);
            outbound.enqueue(after, true, 1000);
            scheduled.getFirst().run();
            assertThat(sent).as(field).hasSize(2);
        }
    }

    @Test
    void mergedMovementStillHonorsTheByteLimit() {
        var socket = mock(WebSocketSession.class);
        when(socket.isOpen()).thenReturn(true);
        var mapper = JsonMapper.builder().build();
        var before = frame(1, List.of(actor("A", 10)));
        var after = frame(2, List.of(actor("B", 20)));
        int limit = mapper.writeValueAsBytes(before).length;
        List<String> failures = new ArrayList<>();
        var outbound = new SessionOutbound(socket, mapper, ignored -> {}, limit, failures::add);
        assertThat(outbound.enqueue(before, true, 1000)).isTrue();
        assertThat(outbound.enqueue(after, true, 1000)).isFalse();
        assertThat(failures).containsExactly("SLOW_CONSUMER");
        assertThat(outbound.bufferedBytes()).isZero();
    }

    private Map<String, Object> actor(String memberId, int x) {
        return Map.of("memberId", memberId, "position", Map.of("x", x, "y", 0, "z", 0),
                "yaw", 0, "locomotion", "walking", "movedAt", x, "moveSeq", x);
    }

    private Map<String, Object> frame(int sequence, List<Map<String, Object>> participants) {
        return Map.of("type", "MOVEMENT_FRAME", "frameSeq", sequence, "serverTime", sequence * 25,
                "roomEpoch", "epoch", "connectionGeneration", "generation", "layoutRevision", 1,
                "controlSeq", 1, "participants", participants);
    }

    @Test
    void waitingForReceiptKeepsTheOriginalDeadlineAndNeverStartsASecondWriter() throws Exception {
        var socket = mock(WebSocketSession.class);
        when(socket.isOpen()).thenReturn(true);
        var mapper = JsonMapper.builder().build();
        List<JsonNode> sent = new ArrayList<>();
        doAnswer(call -> {
            sent.add(mapper.readTree(((TextMessage) call.getArgument(0)).getPayload()));
            return null;
        }).when(socket).sendMessage(any());
        List<Runnable> writers = new ArrayList<>();
        var outbound = new SessionOutbound(socket, mapper, writers::add, 8192, reason -> { throw new AssertionError(reason); });
        outbound.enableMovementAck();
        for (int i = 1; i <= 4; i++) {
            outbound.enqueue(frame(i * 10, List.of(actor("A", i))), true, i);
            writers.removeFirst().run();
        }
        outbound.enqueue(frame(50, List.of(actor("A", 5), actor("B", 1))), true, 1000);
        outbound.enqueue(frame(60, List.of(actor("A", 6))), true, 4000);
        assertThat(outbound.stalled(6001)).isTrue();
        outbound.acknowledge(25);
        assertThat(writers).isEmpty();
        outbound.acknowledge(20);
        outbound.acknowledge(20);
        outbound.acknowledge(30);
        assertThat(writers).hasSize(1);
        writers.removeFirst().run();
        assertThat(sent).hasSize(5);
        assertThat(sent.getLast()).isEqualTo(mapper.valueToTree(frame(60, List.of(actor("A", 6), actor("B", 1)))));
        assertThat(outbound.stalled(6001)).isFalse();
        outbound.close();
        outbound.acknowledge(60);
        assertThat(writers).isEmpty();
    }

    @Test
    void slowConsumerIsBoundedByBytesAndTime() {
        var socket = mock(WebSocketSession.class);
        when(socket.isOpen()).thenReturn(true);
        List<String> failures = new ArrayList<>();
        var outbound = new SessionOutbound(socket, JsonMapper.builder().build(), ignored -> {}, 40, failures::add);
        assertThat(outbound.enqueue(Map.of("text", "x".repeat(20)), false, 1000)).isTrue();
        assertThat(outbound.stalled(7000)).isTrue();
        assertThat(outbound.enqueue(Map.of("text", "x".repeat(20)), false, 1000)).isFalse();
        assertThat(failures).containsExactly("SLOW_CONSUMER");
        assertThat(outbound.bufferedBytes()).isZero();
    }

    @Test
    void concurrentProducersStillUseOnlyOneSocketWriter() throws Exception {
        var socket = mock(WebSocketSession.class);
        when(socket.isOpen()).thenReturn(true);
        AtomicInteger concurrent = new AtomicInteger(), max = new AtomicInteger();
        CountDownLatch sent = new CountDownLatch(100);
        doAnswer(invocation -> {
            int current = concurrent.incrementAndGet(); max.accumulateAndGet(current, Math::max);
            Thread.yield(); concurrent.decrementAndGet(); sent.countDown(); return null;
        }).when(socket).sendMessage(any());
        try (var workers = Executors.newFixedThreadPool(8)) {
            var outbound = new SessionOutbound(socket, JsonMapper.builder().build(), workers, 262144, reason -> { throw new AssertionError(reason); });
            for (int index = 0; index < 100; index++) {
                int seq = index; workers.submit(() -> outbound.enqueue(Map.of("seq", seq), false, 1000));
            }
            assertThat(sent.await(5, TimeUnit.SECONDS)).isTrue();
            assertThat(max).hasValue(1);
        }
    }
}

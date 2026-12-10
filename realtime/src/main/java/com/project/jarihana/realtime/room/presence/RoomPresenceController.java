package com.project.jarihana.realtime.room.presence;

import com.project.jarihana.realtime.room.runtime.RoomRegistry;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
public final class RoomPresenceController {
    private static final String QUERY = "realtime_room_presence";
    private final RoomRegistry rooms;
    private final Clock clock;
    private final byte[] authorization;

    public RoomPresenceController(RoomRegistry rooms, Clock clock, @Value("${REALTIME_PRESENCE_TOKEN:}") String token) {
        this.rooms = rooms;
        this.clock = clock;
        authorization = token.matches("[0-9a-fA-F]{64}") ? bytes("Bearer " + token) : null;
    }

    @GetMapping("/internal/room-presence/api/v1/query")
    public ResponseEntity<?> query(@RequestHeader(value = HttpHeaders.AUTHORIZATION, defaultValue = "") String credential,
            @RequestParam(name = "query", defaultValue = "") String query) {
        if (authorization == null) return ResponseEntity.notFound().build();
        if (!MessageDigest.isEqual(authorization, bytes(credential))) {
            return ResponseEntity.status(401).cacheControl(CacheControl.noStore()).build();
        }
        if (!QUERY.equals(query)) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore()).build();
        }
        double now = clock.millis() / 1000.0;
        List<Sample> result = rooms.connectedRooms().stream()
                .map(room -> new Sample(Map.of("environment", room.environment(), "room_id", room.roomId(),
                        "nicknames", String.join(", ", room.displayNames())),
                        List.of(now, Integer.toString(room.displayNames().size()))))
                .toList();
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new QueryResponse("success", new QueryData("vector", result)));
    }

    private static byte[] bytes(String value) {
        return value.getBytes(StandardCharsets.UTF_8);
    }

    private record Sample(Map<String, String> metric, List<Object> value) {}
    private record QueryData(String resultType, List<Sample> result) {}
    private record QueryResponse(String status, QueryData data) {}
}

package com.project.jarihana.realtime.media;

import com.project.jarihana.realtime.room.runtime.RoomRegistry;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import livekit.LivekitModels.TrackSource;
import livekit.LivekitWebhook.WebhookEvent;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public final class LiveKitWebhookController {
    private static final int MAX_BODY = 256 * 1024;
    private final ScreenShareMedia media;
    private final RoomRegistry rooms;

    public LiveKitWebhookController(ScreenShareMedia media, RoomRegistry rooms) {
        this.media = media;
        this.rooms = rooms;
    }

    @PostMapping("/internal/livekit/webhooks")
    public ResponseEntity<Void> receive(HttpServletRequest request) throws IOException {
        if (media.receiver() == null) return ResponseEntity.notFound().build();
        String authorization = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (authorization == null || authorization.isBlank()) return ResponseEntity.status(401).build();
        byte[] bytes = request.getInputStream().readNBytes(MAX_BODY + 1);
        if (bytes.length > MAX_BODY) return ResponseEntity.status(413).build();
        WebhookEvent event;
        try {
            event = media.receiver().receive(new String(bytes, StandardCharsets.UTF_8), authorization);
        } catch (RuntimeException invalidSignature) {
            return ResponseEntity.status(401).build();
        }
        var address = ScreenShareMedia.parseRoom(event.getRoom().getName());
        if (address != null && isScreenShareEvent(event)) {
            rooms.screenShareEvent(address.environment(), address.roomId(), address.shareId(),
                    event.getParticipant().getIdentity(), event.getEvent());
        }
        var nearby = ScreenShareMedia.parseNearbyRoom(event.getRoom().getName());
        if (nearby != null && isNearbyMediaEvent(event)) {
            rooms.nearbyMediaEvent(nearby.environment(), nearby.roomId(), nearby.shareId(),
                    event.getParticipant().getIdentity(), event.getEvent(), event.getTrack().getSid(),
                    event.getTrack().getSource().name());
        }
        return ResponseEntity.noContent().build();
    }

    private static boolean isScreenShareEvent(WebhookEvent event) {
        return switch (event.getEvent()) {
            case "room_finished" -> true;
            case "participant_joined", "participant_left" -> !event.getParticipant().getIdentity().isEmpty();
            case "track_published", "track_unpublished" -> event.getTrack().getSource() == TrackSource.SCREEN_SHARE
                    && !event.getParticipant().getIdentity().isEmpty();
            default -> false;
        };
    }

    private static boolean isNearbyMediaEvent(WebhookEvent event) {
        return switch (event.getEvent()) {
            case "room_finished" -> true;
            case "participant_joined", "participant_left" -> !event.getParticipant().getIdentity().isEmpty();
            case "track_published", "track_unpublished" -> !event.getParticipant().getIdentity().isEmpty()
                    && !event.getTrack().getSid().isEmpty()
                    && (event.getTrack().getSource() == TrackSource.CAMERA || event.getTrack().getSource() == TrackSource.MICROPHONE);
            default -> false;
        };
    }
}

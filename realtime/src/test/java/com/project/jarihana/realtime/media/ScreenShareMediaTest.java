package com.project.jarihana.realtime.media;

import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.runtime.RoomRegistry;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.List;
import java.util.Map;
import javax.crypto.SecretKey;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

class ScreenShareMediaTest {
    private static final String KEY = "test-key";
    private static final String SECRET = "test-key-with-thirty-two-or-more-characters";
    private static final String SHARE = "f802075b-f634-4182-8660-f87c51bd4fd5";
    private static final String ROOM = "jarihana.dev.3." + SHARE;
    private static final SecretKey SIGNING_KEY = Keys.hmacShaKeyFor(SECRET.getBytes(StandardCharsets.UTF_8));
    private final ScreenShareMedia media = new ScreenShareMedia("ws://localhost:7880", "", KEY, SECRET, false);

    @Test
    void presenterAndViewerHaveSeparateShortLivedGrantsScopedToOneShare() {
        Claims presenter = claims(media.grant(RealtimeEnvironment.DEV, "3", SHARE, "42", true));
        assertThat(presenter.getSubject()).isEqualTo("42");
        assertThat(presenter.getExpiration().toInstant()).isBetween(Instant.now().plusSeconds(55),
                Instant.now().plusSeconds(61));
        assertThat(presenter.get("video")).isEqualTo(Map.of("room", ROOM, "roomJoin", true, "canPublish", true,
                "canSubscribe", false, "canPublishData", false, "canPublishSources", List.of("screen_share")));

        Claims viewer = claims(media.grant(RealtimeEnvironment.PROD, "3", SHARE, "43", false));
        assertThat(viewer.get("video")).isEqualTo(Map.of("room", "jarihana.prod.3." + SHARE, "roomJoin", true,
                "canPublish", false, "canSubscribe", true, "canPublishData", false));
    }

    @Test
    void optInAddsOnlyDisplayAudioToThePresenterGrant() {
        var enabled = new ScreenShareMedia("ws://localhost:7880", "", KEY, SECRET, true);
        Claims presenter = claims(enabled.grant(RealtimeEnvironment.DEV, "3", SHARE, "42", true));
        assertThat(presenter.get("video")).isEqualTo(Map.of("room", ROOM, "roomJoin", true, "canPublish", true,
                "canSubscribe", false, "canPublishData", false, "canPublishSources", List.of("screen_share", "screen_share_audio")));
    }

    @Test
    void missingConfigurationDisablesSharingAndPartialConfigurationFailsStartup() {
        ScreenShareMedia disabled = new ScreenShareMedia("", "", "", "", false);
        assertThatThrownBy(() -> disabled.grant(RealtimeEnvironment.DEV, "1", SHARE, "42", true))
                .isInstanceOf(RuleViolation.class).hasMessage("SCREEN_SHARE_UNAVAILABLE");
        assertThatThrownBy(() -> new ScreenShareMedia("ws://localhost:7880", "", "", SECRET, false))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void acceptsRealSignedEnvelopeAndRoutesOnlyScreenVideoToItsRoom() throws Exception {
        RoomRegistry rooms = mock(RoomRegistry.class);
        var controller = new LiveKitWebhookController(media, rooms);
        String body = event(ROOM, "SCREEN_SHARE");
        assertThat(controller.receive(request(body, signature(body))).getStatusCode().value()).isEqualTo(204);
        verify(rooms).screenShareEvent(RealtimeEnvironment.DEV, "3", SHARE, "42", "track_published");

        RoomRegistry otherRooms = mock(RoomRegistry.class);
        var otherController = new LiveKitWebhookController(media, otherRooms);
        for (String ignored : List.of(event("other." + SHARE, "SCREEN_SHARE"), event(ROOM, "MICROPHONE"), event(ROOM, "SCREEN_SHARE_AUDIO"))) {
            assertThat(otherController.receive(request(ignored, signature(ignored))).getStatusCode().value()).isEqualTo(204);
        }
        verifyNoInteractions(otherRooms);
    }

    @Test
    void rejectsUnsignedOrTamperedWebhookBeforeUpdatingTheRoom() throws Exception {
        RoomRegistry rooms = mock(RoomRegistry.class);
        var controller = new LiveKitWebhookController(media, rooms);
        String body = event(ROOM, "SCREEN_SHARE");
        assertThat(controller.receive(request(body, null)).getStatusCode().value()).isEqualTo(401);
        assertThat(controller.receive(request(body + " ", signature(body))).getStatusCode().value()).isEqualTo(401);
        verifyNoInteractions(rooms);
    }

    @Test
    void nearbyGrantsUseSessionIdentityAndOnlyCameraAndMicrophoneInAnEpochScopedRoom() {
        var enabled = new ScreenShareMedia("ws://localhost:7880", "", KEY, SECRET, false, true);
        var grant = enabled.nearbyGrant(RealtimeEnvironment.DEV, "3", SHARE, "session-id");
        Claims claims = claims(grant);
        assertThat(claims.getSubject()).isEqualTo("session-id");
        assertThat(claims.getExpiration().toInstant()).isBetween(Instant.now().plusSeconds(55), Instant.now().plusSeconds(61));
        assertThat(claims.get("video")).isEqualTo(Map.of("room", "jarihana.nearby.dev.3." + SHARE,
                "roomJoin", true, "canPublish", true, "canSubscribe", true, "canPublishData", false,
                "canPublishSources", List.of("camera", "microphone")));
        assertThat(media.nearbyEnabled()).isFalse();
        assertThatThrownBy(() -> media.nearbyGrant(RealtimeEnvironment.DEV, "3", SHARE, "session-id"))
                .hasMessage("NEARBY_MEDIA_UNAVAILABLE");
        assertThat(ScreenShareMedia.parseRoom("jarihana.nearby.dev.3." + SHARE)).isNull();
        assertThat(ScreenShareMedia.parseNearbyRoom(ROOM)).isNull();
    }

    @Test
    void signedCameraAndMicrophoneEventsRouteOnlyToNearbyRoomAndIncludeTrackIdentity() throws Exception {
        RoomRegistry rooms = mock(RoomRegistry.class);
        var controller = new LiveKitWebhookController(media, rooms);
        for (String source : List.of("CAMERA", "MICROPHONE")) {
            String body = event("jarihana.nearby.dev.3." + SHARE, source).replace("\"source\":", "\"sid\":\"track-id\",\"source\":");
            assertThat(controller.receive(request(body, signature(body))).getStatusCode().value()).isEqualTo(204);
            verify(rooms).nearbyMediaEvent(RealtimeEnvironment.DEV, "3", SHARE, "42", "track_published", "track-id", source);
        }
        RoomRegistry other = mock(RoomRegistry.class);
        String body = event("jarihana.nearby.dev.3." + SHARE, "SCREEN_SHARE");
        new LiveKitWebhookController(media, other).receive(request(body, signature(body)));
        verifyNoInteractions(other);
    }

    private static Claims claims(Map<String, Object> data) {
        return Jwts.parser().requireIssuer(KEY).verifyWith(SIGNING_KEY).build()
                .parseSignedClaims((String) data.get("token")).getPayload();
    }

    private static String signature(String body) throws Exception {
        String hash = Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256")
                .digest(body.getBytes(StandardCharsets.UTF_8)));
        return Jwts.builder().issuer(KEY).expiration(Date.from(Instant.now().plusSeconds(60)))
                .claim("sha256", hash).signWith(SIGNING_KEY, Jwts.SIG.HS256).compact();
    }

    private static String event(String room, String source) {
        return """
                {"event":"track_published","room":{"name":"%s"},"participant":{"identity":"42"},"track":{"source":"%s"}}
                """.formatted(room, source);
    }

    private static MockHttpServletRequest request(String body, String signature) {
        var request = new MockHttpServletRequest("POST", "/internal/livekit/webhooks");
        request.setContentType("application/webhook+json");
        request.setContent(body.getBytes(StandardCharsets.UTF_8));
        if (signature != null) request.addHeader("Authorization", signature);
        return request;
    }
}

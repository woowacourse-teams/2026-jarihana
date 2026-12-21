package com.project.jarihana.realtime.media;

import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.room.domain.RuleViolation;
import io.livekit.server.AccessToken;
import io.livekit.server.CanPublish;
import io.livekit.server.CanPublishData;
import io.livekit.server.CanPublishSources;
import io.livekit.server.CanSubscribe;
import io.livekit.server.RoomJoin;
import io.livekit.server.RoomName;
import io.livekit.server.RoomServiceClient;
import io.livekit.server.WebhookReceiver;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

@Component
public class ScreenShareMedia {
    private static final Logger log = LoggerFactory.getLogger(ScreenShareMedia.class);
    private static final Pattern ROOM = Pattern.compile(
            "jarihana\\.(dev|prod)\\.([1-9][0-9]{0,18})\\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})");
    private final String url;
    private final String apiKey;
    private final String secret;
    private final boolean screenShareAudioEnabled;
    private final boolean nearbyMediaEnabled;
    private final RoomServiceClient service;
    private final WebhookReceiver receiver;

    public ScreenShareMedia(String url, String apiUrl, String apiKey, String secret, boolean screenShareAudioEnabled) {
        this(url, apiUrl, apiKey, secret, screenShareAudioEnabled, false);
    }

    @Autowired
    public ScreenShareMedia(@Value("${livekit.url}") String url, @Value("${livekit.api-url}") String apiUrl,
            @Value("${livekit.api-key}") String apiKey, @Value("${livekit.api-secret}") String secret,
            @Value("${livekit.screen-share-audio-enabled:true}") boolean screenShareAudioEnabled,
            @Value("${livekit.nearby-media-enabled:false}") boolean nearbyMediaEnabled) {
        this.url = url;
        this.apiKey = apiKey;
        this.secret = secret;
        this.screenShareAudioEnabled = screenShareAudioEnabled;
        this.nearbyMediaEnabled = nearbyMediaEnabled;
        if (url.isBlank() && apiUrl.isBlank() && apiKey.isBlank() && secret.isBlank()) {
            service = null;
            receiver = null;
            return;
        }
        if (apiKey.isBlank() || secret.isBlank() || !isEndpoint(url, List.of("ws", "wss"))) {
            throw new IllegalArgumentException("Set LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET together");
        }
        String managementUrl = apiUrl.isBlank() ? url.replaceFirst("^ws", "http") : apiUrl;
        if (!isEndpoint(managementUrl, List.of("http", "https"))) {
            throw new IllegalArgumentException("LIVEKIT_API_URL must be an HTTP(S) endpoint");
        }
        service = RoomServiceClient.createClient(managementUrl, apiKey, secret);
        receiver = new WebhookReceiver(apiKey, secret);
    }

    private static boolean isEndpoint(String value, List<String> schemes) {
        URI uri = URI.create(value);
        return uri.getHost() != null && schemes.contains(uri.getScheme()) && uri.getUserInfo() == null
                && uri.getQuery() == null && uri.getFragment() == null;
    }

    public Map<String, Object> grant(RealtimeEnvironment env, String roomId, String shareId,
            String memberId, boolean presenter) {
        if (service == null) throw new RuleViolation("SCREEN_SHARE_UNAVAILABLE");
        var token = token(roomName(env, roomId, shareId), memberId, presenter, !presenter);
        if (presenter) token.addGrants(new CanPublishSources(screenShareAudioEnabled
                ? List.of("screen_share", "screen_share_audio") : List.of("screen_share")));
        return Map.of("shareId", shareId, "livekitUrl", url, "token", token.toJwt(),
                "audioEnabled", presenter && screenShareAudioEnabled);
    }

    public void close(RealtimeEnvironment env, String roomId, String shareId) {
        if (service != null) submit(service.deleteRoom(roomName(env, roomId, shareId)), "delete room", 1);
    }

    public boolean nearbyEnabled() { return nearbyMediaEnabled && service != null; }

    public Map<String, Object> nearbyGrant(RealtimeEnvironment env, String roomId, String epoch, String sessionId) {
        if (!nearbyEnabled()) throw new RuleViolation("NEARBY_MEDIA_UNAVAILABLE");
        var token = token(nearbyRoomName(env, roomId, epoch), sessionId, true, true);
        token.addGrants(new CanPublishSources(List.of("camera", "microphone")));
        return Map.of("sessionId", sessionId, "livekitUrl", url, "token", token.toJwt());
    }

    public void removeNearby(RealtimeEnvironment env, String roomId, String epoch, String sessionId) {
        if (service != null) submit(service.removeParticipant(nearbyRoomName(env, roomId, epoch), sessionId),
                "remove nearby participant", 1);
    }

    public void closeNearby(RealtimeEnvironment env, String roomId, String epoch) {
        if (service != null) submit(service.deleteRoom(nearbyRoomName(env, roomId, epoch)), "delete nearby room", 1);
    }

    static String nearbyRoomName(RealtimeEnvironment env, String roomId, String epoch) {
        return "jarihana.nearby." + env.name().toLowerCase(Locale.ROOT) + "." + roomId + "." + epoch;
    }

    static Address parseNearbyRoom(String name) {
        return name.startsWith("jarihana.nearby.") ? parseRoom(name.replaceFirst("jarihana\\.nearby\\.", "jarihana.")) : null;
    }

    private AccessToken token(String roomName, String identity, boolean publish, boolean subscribe) {
        var token = new AccessToken(apiKey, secret);
        token.setIdentity(identity);
        token.setTtl(Duration.ofSeconds(60).toMillis());
        token.addGrants(new RoomJoin(true), new RoomName(roomName), new CanPublish(publish),
                new CanSubscribe(subscribe), new CanPublishData(false));
        return token;
    }

    public void remove(RealtimeEnvironment env, String roomId, String shareId, String memberId) {
        if (service != null) submit(service.removeParticipant(roomName(env, roomId, shareId), memberId),
                "remove participant", 1);
    }

    private static void submit(Call<Void> call, String operation, int retries) {
        Callback<Void> callback = new Callback<>() {
            @Override
            public void onResponse(Call<Void> sent, Response<Void> response) {
                try (var error = response.errorBody()) {
                    if (response.isSuccessful() || response.code() == 404) return;
                    if (response.code() >= 500 || response.code() == 429) retryOrLog("HTTP " + response.code());
                    else log.warn("LiveKit {} failed with HTTP {}", operation, response.code());
                }
            }

            @Override
            public void onFailure(Call<Void> sent, Throwable failure) {
                retryOrLog(failure.getClass().getSimpleName());
            }

            private void retryOrLog(String reason) {
                if (retries > 0) {
                    CompletableFuture.delayedExecutor(1, TimeUnit.SECONDS)
                            .execute(() -> submit(call.clone(), operation, retries - 1));
                } else {
                    log.warn("LiveKit {} failed: {}", operation, reason);
                }
            }
        };
        try {
            call.enqueue(callback);
        } catch (RejectedExecutionException rejected) {
            log.warn("LiveKit {} could not be enqueued", operation);
        }
    }

    WebhookReceiver receiver() { return receiver; }

    static String roomName(RealtimeEnvironment env, String roomId, String shareId) {
        return "jarihana." + env.name().toLowerCase(Locale.ROOT) + "." + roomId + "." + shareId;
    }

    record Address(RealtimeEnvironment environment, String roomId, String shareId) {}

    static Address parseRoom(String name) {
        var match = ROOM.matcher(name);
        if (!match.matches()) return null;
        return new Address(RealtimeEnvironment.valueOf(match.group(1).toUpperCase(Locale.ROOT)),
                match.group(2), match.group(3));
    }
}

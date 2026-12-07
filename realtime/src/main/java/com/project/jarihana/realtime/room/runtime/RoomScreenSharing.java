package com.project.jarihana.realtime.room.runtime;

import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.layout.RoomAsset;
import com.project.jarihana.realtime.media.ScreenShareMedia;
import com.project.jarihana.realtime.room.domain.ParticipantState;
import com.project.jarihana.realtime.room.domain.RoomState;
import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.domain.ScreenShare;
import com.project.jarihana.realtime.transport.protocol.Values;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Run on the room mailbox. shutdown can also be called by the registry's termination thread. */
final class RoomScreenSharing {
    private final RoomState room;
    private final RealtimeEnvironment environment;
    private final ScreenShareMedia media;
    private final Set<String> viewers = new HashSet<>();
    private boolean stopped;

    RoomScreenSharing(RoomState room, RealtimeEnvironment environment, ScreenShareMedia media) {
        this.room = room;
        this.environment = environment;
        this.media = media;
    }

    static boolean supports(String action) {
        return switch (action) {
            case "START_SCREEN_SHARE", "WATCH_SCREEN_SHARE", "STOP_SCREEN_SHARE" -> true;
            default -> false;
        };
    }

    synchronized Map<String, Object> command(String action, Map<String, Object> payload, ParticipantState actor, long now) {
        if (stopped) throw new RuleViolation("ROOM_CLOSED");
        boolean watching = action.equals("WATCH_SCREEN_SHARE");
        if (!(watching ? canWatch(actor.role()) : isMember(actor.role()))) {
            throw new RuleViolation("SCREEN_SHARE_FORBIDDEN");
        }
        if (action.equals("START_SCREEN_SHARE")) {
            RoomAsset asset = room.layout().asset(Values.text(payload, "assetId"), "screenShare");
            if (!asset.reachable(actor.position())) throw new RuleViolation("TOO_FAR");
            if (room.screenShare() != null) throw new RuleViolation("SCREEN_SHARE_BUSY");
            ScreenShare share = ScreenShare.reserve(asset.id(), actor.memberId(), now);
            var data = media.grant(environment, room.roomId(), share.shareId(), actor.memberId(), true);
            room.setScreenShare(share);
            return data;
        }

        ScreenShare share = room.screenShare();
        if (share == null || !share.shareId().equals(Values.text(payload, "shareId"))) {
            throw new RuleViolation("SCREEN_SHARE_NOT_FOUND");
        }
        if (action.equals("STOP_SCREEN_SHARE")) {
            if (!share.presenterMemberId().equals(actor.memberId())) throw new RuleViolation("SCREEN_SHARE_FORBIDDEN");
            finish(share);
            return Map.of();
        }
        if (!share.live()) throw new RuleViolation("SCREEN_SHARE_NOT_LIVE");
        if (share.presenterMemberId().equals(actor.memberId())) throw new RuleViolation("SCREEN_SHARE_FORBIDDEN");
        var data = media.grant(environment, room.roomId(), share.shareId(), actor.memberId(), false);
        viewers.add(actor.memberId());
        return data;
    }

    private static boolean isMember(String role) {
        return "MEMBER".equals(role) || "LEADER".equals(role);
    }

    private static boolean canWatch(String role) {
        return isMember(role) || "GUEST".equals(role);
    }

    boolean mayReplay(Object shareId, ParticipantState actor) {
        ScreenShare share = room.screenShare();
        if (share == null || !share.shareId().equals(shareId)) return false;
        return share.presenterMemberId().equals(actor.memberId())
                ? isMember(actor.role())
                : canWatch(actor.role()) && viewers.contains(actor.memberId());
    }

    boolean updateRole(String memberId, String role) {
        ScreenShare share = room.screenShare();
        if (share == null) return false;
        boolean presenting = share.presenterMemberId().equals(memberId);
        return !(presenting ? isMember(role) : canWatch(role)) && removeParticipant(memberId);
    }

    boolean removeParticipant(String memberId) {
        ScreenShare share = room.screenShare();
        if (share == null) return false;
        if (share.presenterMemberId().equals(memberId)) {
            finish(share);
            return true;
        }
        if (viewers.remove(memberId)) media.remove(environment, room.roomId(), share.shareId(), memberId);
        return false;
    }

    boolean expireOrRemoveInvalidAsset(long now) {
        ScreenShare share = room.screenShare();
        if (share == null) return false;
        RoomAsset asset = room.layout().assets().get(share.assetId());
        if (asset == null || !asset.has("screenShare") || !share.live() && now >= share.prepareUntil()) {
            finish(share);
            return true;
        }
        return false;
    }

    boolean onMediaEvent(String shareId, String memberId, String event, long now) {
        ScreenShare share = room.screenShare();
        if (share == null || !share.shareId().equals(shareId)) {
            if ("participant_joined".equals(event)) media.close(environment, room.roomId(), shareId);
            return false;
        }
        if (expireOrRemoveInvalidAsset(now)) return true;
        if ("room_finished".equals(event)) {
            finish(share);
            return true;
        }
        if (!share.presenterMemberId().equals(memberId)) {
            if ("participant_joined".equals(event) && !viewers.contains(memberId)) {
                media.remove(environment, room.roomId(), shareId, memberId);
            }
            return false;
        }
        if ("track_published".equals(event) && !share.live()) {
            room.setScreenShare(share.published());
            return true;
        }
        if ("track_unpublished".equals(event) || "participant_left".equals(event)) {
            finish(share);
            return true;
        }
        return false;
    }

    private synchronized void finish(ScreenShare share) {
        room.setScreenShare(null);
        viewers.clear();
        media.close(environment, room.roomId(), share.shareId());
    }

    synchronized void shutdown() {
        stopped = true;
        ScreenShare share = room.screenShare();
        if (share != null) media.close(environment, room.roomId(), share.shareId());
    }
}

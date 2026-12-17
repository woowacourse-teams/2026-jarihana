package com.project.jarihana.realtime.room.runtime;

import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.layout.RoomAsset;
import com.project.jarihana.realtime.media.ScreenShareMedia;
import com.project.jarihana.realtime.room.domain.ParticipantState;
import com.project.jarihana.realtime.room.domain.RoomState;
import com.project.jarihana.realtime.room.domain.RuleViolation;
import com.project.jarihana.realtime.room.domain.ScreenShare;
import com.project.jarihana.realtime.transport.protocol.Values;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Run on the room mailbox. shutdown can also be called by the registry's termination thread. */
final class RoomScreenSharing {
    private final RoomState room;
    private final RealtimeEnvironment environment;
    private final ScreenShareMedia media;
    private final Map<String, Set<String>> viewersByShare = new HashMap<>();
    private boolean stopped;

    RoomScreenSharing(RoomState room, RealtimeEnvironment environment, ScreenShareMedia media) {
        this.room = room;
        this.environment = environment;
        this.media = media;
    }

    static boolean supports(String action) {
        return switch (action) {
            case "START_SCREEN_SHARE", "WATCH_SCREEN_SHARE", "STOP_SCREEN_SHARE",
                    "START_YOUTUBE_WATCH", "UPDATE_YOUTUBE_WATCH" -> true;
            default -> false;
        };
    }

    synchronized Map<String, Object> command(String action, Map<String, Object> payload, ParticipantState actor, long now) {
        if (stopped) throw new RuleViolation("ROOM_CLOSED");
        boolean watching = action.equals("WATCH_SCREEN_SHARE");
        if (!(watching ? canWatch(actor.role()) : isMember(actor.role()))) {
            throw new RuleViolation("SCREEN_SHARE_FORBIDDEN");
        }
        boolean youtube = action.equals("START_YOUTUBE_WATCH");
        if (action.equals("START_SCREEN_SHARE") || youtube) {
            String assetId = Values.text(payload, "assetId");
            Integer seatSlot = !youtube && payload.containsKey("seatSlot") ? Values.slot(payload, "seatSlot") : null;
            if (seatSlot != null) {
                if (!room.occupiesSeat(actor.memberId(), assetId, seatSlot)) throw new RuleViolation("SCREEN_SHARE_FORBIDDEN");
            } else if (!room.layout().asset(assetId, "screenShare").reachable(actor.position())) {
                throw new RuleViolation("TOO_FAR");
            }
            for (ScreenShare active : room.screenShares()) {
                if (active.presenterMemberId().equals(actor.memberId()) || (seatSlot == null && active.seatSlot() == null)) {
                    throw new RuleViolation("SCREEN_SHARE_BUSY");
                }
            }
            if (youtube) {
                String videoId = Values.text(payload, "videoId");
                if (!videoId.matches("[A-Za-z0-9_-]{11}")) throw new RuleViolation("INVALID_MESSAGE");
                room.put(ScreenShare.youtube(assetId, actor.memberId(), videoId, now));
                return Map.of();
            }
            ScreenShare share = ScreenShare.reserve(assetId, seatSlot, actor.memberId(), now);
            var data = media.grant(environment, room.roomId(), share.shareId(), actor.memberId(), true);
            room.put(share);
            viewersByShare.put(share.shareId(), new HashSet<>());
            return data;
        }

        ScreenShare share = room.screenShare(Values.text(payload, "shareId"));
        if (share == null) throw new RuleViolation("SCREEN_SHARE_NOT_FOUND");
        if (action.equals("STOP_SCREEN_SHARE")) {
            if (!share.presenterMemberId().equals(actor.memberId())) throw new RuleViolation("SCREEN_SHARE_FORBIDDEN");
            finish(share);
            return Map.of();
        }
        if (action.equals("UPDATE_YOUTUBE_WATCH")) {
            if (share.youtube() == null) throw new RuleViolation("SCREEN_SHARE_NOT_FOUND");
            if (!share.presenterMemberId().equals(actor.memberId())) throw new RuleViolation("SCREEN_SHARE_FORBIDDEN");
            double position = Values.number(payload, "positionSeconds");
            if (position < 0 || !(payload.get("playing") instanceof Boolean playing)) {
                throw new RuleViolation("INVALID_MESSAGE");
            }
            room.put(share.withYoutubePlayback(playing, position, now));
            return Map.of();
        }
        if (share.youtube() != null) throw new RuleViolation("SCREEN_SHARE_NOT_FOUND");
        if (!share.live()) throw new RuleViolation("SCREEN_SHARE_NOT_LIVE");
        if (share.presenterMemberId().equals(actor.memberId())) throw new RuleViolation("SCREEN_SHARE_FORBIDDEN");
        var data = media.grant(environment, room.roomId(), share.shareId(), actor.memberId(), false);
        viewersByShare.get(share.shareId()).add(actor.memberId());
        return data;
    }

    private static boolean isMember(String role) {
        return "MEMBER".equals(role) || "LEADER".equals(role);
    }

    private static boolean canWatch(String role) {
        return isMember(role) || "GUEST".equals(role);
    }

    boolean mayReplay(Object shareId, ParticipantState actor) {
        if (!(shareId instanceof String id)) return false;
        ScreenShare share = room.screenShare(id);
        if (share == null || share.youtube() != null) return false;
        return share.presenterMemberId().equals(actor.memberId())
                ? isMember(actor.role())
                : canWatch(actor.role()) && viewersByShare.get(id).contains(actor.memberId());
    }

    boolean updateRole(String memberId, String role) {
        if (isMember(role)) return false;
        return revokeAccess(memberId, canWatch(role));
    }

    boolean removeParticipant(String memberId) {
        return revokeAccess(memberId, false);
    }

    private synchronized boolean revokeAccess(String memberId, boolean keepViewing) {
        boolean changed = false;
        for (ScreenShare share : room.screenShares()) {
            if (share.presenterMemberId().equals(memberId)) {
                finish(share);
                changed = true;
            } else if (share.youtube() == null && !keepViewing && viewersByShare.get(share.shareId()).remove(memberId)) {
                media.remove(environment, room.roomId(), share.shareId(), memberId);
            }
        }
        return changed;
    }

    synchronized boolean expireOrRemoveInvalidAsset(long now) {
        boolean changed = false;
        for (ScreenShare share : room.screenShares()) {
            if (unavailable(share, now)) {
                finish(share);
                changed = true;
            }
        }
        return changed;
    }

    private boolean unavailable(ScreenShare share, long now) {
        RoomAsset asset = room.layout().assets().get(share.assetId());
        boolean available = share.seatSlot() != null
                ? room.occupiesSeat(share.presenterMemberId(), share.assetId(), share.seatSlot())
                : asset != null && asset.has("screenShare");
        return !available || !share.live() && now >= share.prepareUntil();
    }

    synchronized boolean onMediaEvent(String shareId, String memberId, String event, long now) {
        ScreenShare share = room.screenShare(shareId);
        if (share == null) {
            if ("participant_joined".equals(event)) media.close(environment, room.roomId(), shareId);
            return false;
        }
        if (share.youtube() != null) return false;
        if (unavailable(share, now) || "room_finished".equals(event)) {
            finish(share);
            return true;
        }
        if (!share.presenterMemberId().equals(memberId)) {
            if ("participant_joined".equals(event) && !viewersByShare.get(shareId).contains(memberId)) {
                media.remove(environment, room.roomId(), shareId, memberId);
            }
            return false;
        }
        if ("track_published".equals(event) && !share.live()) {
            room.put(share.published());
            return true;
        }
        if ("track_unpublished".equals(event) || "participant_left".equals(event)) {
            finish(share);
            return true;
        }
        return false;
    }

    private void finish(ScreenShare share) {
        room.removeScreenShare(share.shareId());
        viewersByShare.remove(share.shareId());
        if (share.youtube() == null) media.close(environment, room.roomId(), share.shareId());
    }

    synchronized void shutdown() {
        stopped = true;
        for (ScreenShare share : room.screenShares()) {
            if (share.youtube() == null) media.close(environment, room.roomId(), share.shareId());
        }
    }
}

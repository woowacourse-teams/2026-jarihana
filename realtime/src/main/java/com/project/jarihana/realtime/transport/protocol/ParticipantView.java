package com.project.jarihana.realtime.transport.protocol;

import com.project.jarihana.realtime.layout.RoomAsset;
import com.project.jarihana.realtime.layout.RoomLayout;
import com.project.jarihana.realtime.room.domain.ParticipantState;
import com.project.jarihana.realtime.room.domain.Vec3;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

public final class ParticipantView {
    private ParticipantView() {}

    public static Map<String, Object> snapshot(ParticipantState actor, RoomLayout layout, boolean seatRefs) {
        LegacySeat legacy = legacySeat(actor, layout, seatRefs);
        Map<String, Object> result = movement(actor, legacy);
        result.put("displayName", actor.displayName());
        result.put("avatarColor", actor.avatarColor());
        result.put("avatarAppearance", actor.avatarAppearance());
        result.put("seat", legacy == null ? actor.seat() : legacy);
        result.put("heldItemId", actor.heldItemId());
        result.put("pose", actor.pose());
        result.put("emote", actor.emote());
        return result;
    }

    public static Map<String, Object> movement(ParticipantState actor, RoomLayout layout, boolean seatRefs) {
        return movement(actor, legacySeat(actor, layout, seatRefs));
    }

    private static Map<String, Object> movement(ParticipantState actor, LegacySeat legacy) {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("memberId", actor.memberId());
        result.put("position", legacy == null ? actor.position() : legacy.position());
        result.put("yaw", legacy == null ? actor.yaw() : legacy.yaw());
        result.put("locomotion", actor.locomotion());
        result.put("movedAt", actor.lastMovedAt());
        result.put("moveSeq", actor.lastMoveSeq());
        return result;
    }

    private static LegacySeat legacySeat(ParticipantState actor, RoomLayout layout, boolean seatRefs) {
        if (seatRefs || actor.seat() == null) return null;
        RoomAsset asset = layout.assets().get(actor.seat().assetId());
        if (asset.kind().equals("startrackFloorSeat")) {
            JsonNode anchor = layout.geometry().path("seatAnchors").path(asset.id());
            Vec3 position = new Vec3(asset.position().x(), anchor.path("surfaceY").asDouble() - 0.335, asset.position().z());
            return new LegacySeat(asset.id(), actor.seat().slot(), position, actor.position(), anchor.path("yaw").asDouble());
        }
        return LegacySeat.project(actor, asset);
    }

    /** Frozen presentation values required by v1 peers without seatRefs. */
    record LegacySeat(String assetId, int slot, Vec3 position, Vec3 approach, double yaw) {
        private static final JsonNode ANCHORS = readAnchors();

        private static LegacySeat project(ParticipantState actor, RoomAsset asset) {
            int slot = actor.seat().slot();
            if (asset.platformHeight() > 0 && slot < asset.seatPositions().size()) {
                Vec3 local = asset.seatPositions().get(slot);
                Vec3 center = asset.world(local);
                double scale = Math.min(1, Math.min(asset.scaleX(), asset.scaleZ()));
                Vec3 position = new Vec3(center.x(), asset.interactionFloor() - 0.34 * scale + 0.005, center.z());
                var footprint = asset.footprint();
                double slope = 8 * footprint.rise() * (local.x() * asset.scaleX() - footprint.centerX())
                        / (footprint.width() * footprint.width());
                double yaw = Math.PI + Math.atan(slope) - asset.rotation() * Math.PI / 2;
                return new LegacySeat(asset.id(), slot, position, actor.position(), yaw);
            }
            JsonNode anchor = ANCHORS.path(asset.kind()).path(slot);
            Vec3 local = new Vec3(anchor.path("x").asDouble(0), anchor.path("y").asDouble(asset.height() / 2)
                    + anchor.path("avatarOffsetY").asDouble(0) / asset.scaleY(), anchor.path("z").asDouble(0));
            double yaw = anchor.path("yaw").asDouble(Math.PI) - asset.rotation() * Math.PI / 2;
            return new LegacySeat(asset.id(), slot, asset.world(local), actor.position(), yaw);
        }

        private static JsonNode readAnchors() {
            try (var input = new ClassPathResource("contracts/legacy-seat-anchors.json").getInputStream()) {
                return new JsonMapper().readTree(input);
            } catch (IOException error) {
                throw new IllegalStateException("Legacy seat positions could not be loaded", error);
            }
        }
    }
}

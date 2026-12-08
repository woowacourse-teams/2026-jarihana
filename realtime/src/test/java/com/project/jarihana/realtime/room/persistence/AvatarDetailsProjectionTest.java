package com.project.jarihana.realtime.room.persistence;

import static org.assertj.core.api.Assertions.assertThat;

import com.project.jarihana.realtime.auth.Admission;
import com.project.jarihana.realtime.layout.BlueprintRef;
import com.project.jarihana.realtime.room.TestRooms;
import com.project.jarihana.realtime.room.domain.AvatarAppearance;
import com.project.jarihana.realtime.room.domain.RoomState;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class AvatarDetailsProjectionTest {
    private final JsonMapper mapper = JsonMapper.builder().build();

    @Test
    void keepsShortDrawingsExactly() {
        String saved = """
                {"face":{"strokes":[{"color":"#0f001f","width":0.0225,"points":[[0.1234,0.5678],[0.3,0.5]]}]}}
                """;
        assertThat(mapper.<JsonNode>valueToTree(AvatarDetailsProjection.read(saved, mapper)))
                .isEqualTo(mapper.readTree(saved));
    }

    @Test
    void fullRoomSnapshotFitsExistingOutboundLimitWithMaximumBrushDrawings() {
        var saved = mapper.createObjectNode();
        var strokes = saved.putObject("face").putArray("strokes");
        for (int index = 0; index < 80; index++) {
            var stroke = strokes.addObject().put("color", "#0032aa").put("width", 0.0123).put("erase", false);
            var points = stroke.putArray("points");
            for (int point = 0; point < (index < 48 ? 26 : 25); point++) {
                points.addArray().add(0.7234 + point / 10_000.0).add(0.8375);
            }
        }
        var items = saved.putArray("items");
        for (String anchor : new String[] {
                "head", "hairLeft", "hairCenter", "hairRight", "back", "chest", "leftHand", "rightHand", "ground", "groundSide"
        }) {
            items.addObject().put("id", anchor + "x".repeat(64 - anchor.length())).put("anchor", anchor)
                    .put("kind", "pointed-hat").put("hatStyle", "plain-cone").put("color", "#0032aa")
                    .put("size", 1.2345).put("length", 1.4321);
        }
        saved.putObject("colors").put("top", "#228451");
        var details = AvatarDetailsProjection.read(mapper.writeValueAsString(saved), mapper);
        JsonNode projected = mapper.valueToTree(details);
        var projectedStrokes = projected.path("face").path("strokes");
        int total = 0;
        for (JsonNode stroke : projectedStrokes) {
            total += stroke.path("points").size();
        }
        assertThat(total).isPositive().isLessThanOrEqualTo(256);
        assertThat(mapper.writeValueAsBytes(projected)).hasSizeLessThanOrEqualTo(6_000);
        var originalPoints = strokes.path(strokes.size() - 1).path("points");
        var projectedPoints = projectedStrokes.path(projectedStrokes.size() - 1).path("points");
        assertThat(projectedPoints.path(0)).isEqualTo(originalPoints.path(0));
        assertThat(projectedPoints.path(projectedPoints.size() - 1)).isEqualTo(originalPoints.path(originalPoints.size() - 1));
        assertThat(projected.get("items")).isEqualTo(items);
        assertThat(projected.get("colors")).isEqualTo(saved.get("colors"));

        var appearance = new AvatarAppearance(1, "bob", "warm", "ink", "round", "dot", "straight", "small",
                "smile", "none", "mint", "sneakers", "white", "none", "ink", "none", "ink", "none", details);
        var room = new RoomState("7", TestRooms.layout(1, 0), 24, 256);
        for (int index = 1; index <= 24; index++) {
            var id = String.valueOf(index);
            room.join(new Admission("7", id, "사용자 " + id, "#536bd6", appearance, "MEMBER", 1, null,
                    BlueprintRef.UNSAVED_ROOM), "connection-" + id, 1000);
        }
        assertThat(mapper.writeValueAsBytes(room.snapshot("ROOM_SNAPSHOT", "1", "connection-1", 1000, true)))
                .hasSizeLessThan(262_144);
    }
}

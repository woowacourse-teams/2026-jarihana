package com.project.jarihana.realtime.room.persistence;

import java.util.Map;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

final class AvatarDetailsProjection {
    private static final TypeReference<Map<String, Object>> DETAILS_TYPE = new TypeReference<>() {};
    private static final int MAX_POINTS = 256;
    private static final int DETAILS_BYTE_BUDGET = 6_000;

    private AvatarDetailsProjection() {}

    static Map<String, Object> read(String json, ObjectMapper mapper) {
        if (json == null) return null;
        JsonNode details = mapper.readTree(json);
        if (details.path("face") instanceof ObjectNode face && face.path("strokes") instanceof ArrayNode strokes) {
            limitPoints(strokes);
            limitBrushBytes(mapper, details, face, strokes);
        }
        return mapper.convertValue(details, DETAILS_TYPE);
    }

    private static void limitPoints(ArrayNode strokes) {
        int total = 0;
        int endpoints = 0;
        for (JsonNode stroke : strokes) {
            int count = stroke.path("points").size();
            total += count;
            endpoints += Math.min(2, count);
        }
        if (total <= MAX_POINTS) return;

        int remaining = MAX_POINTS - endpoints;
        int sourceRemaining = total - endpoints;
        for (JsonNode stroke : strokes) {
            if (!(stroke instanceof ObjectNode object) || !(stroke.path("points") instanceof ArrayNode points)) continue;
            int extras = points.size() - 2;
            if (extras <= 0) continue;
            int retained = remaining * extras / sourceRemaining;
            remaining -= retained;
            sourceRemaining -= extras;
            ArrayNode sampled = object.arrayNode();
            for (int i = 0; i < retained + 2; i++) {
                sampled.add(points.get(i * (points.size() - 1) / (retained + 1)));
            }
            object.set("points", sampled);
        }
    }

    private static void limitBrushBytes(ObjectMapper mapper, JsonNode details, ObjectNode face, ArrayNode strokes) {
        // Each room snapshot carries every participant. Preserve non-brush settings and fit the drawing into its share.
        int bytes = mapper.writeValueAsBytes(details).length;
        if (bytes <= DETAILS_BYTE_BUDGET) return;
        int removeCount = 0;
        while (removeCount < strokes.size() && bytes > DETAILS_BYTE_BUDGET) {
            bytes -= mapper.writeValueAsBytes(strokes.get(removeCount++)).length + 1;
        }
        ArrayNode retained = face.arrayNode();
        for (int i = removeCount; i < strokes.size(); i++) {
            retained.add(strokes.get(i));
        }
        face.set("strokes", retained);
    }
}

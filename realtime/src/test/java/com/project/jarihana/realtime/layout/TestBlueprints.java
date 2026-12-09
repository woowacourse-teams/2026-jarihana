package com.project.jarihana.realtime.layout;

import com.project.jarihana.realtime.room.domain.Vec3;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.regex.Pattern;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

public final class TestBlueprints {
    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final String CURVED_MIGRATION = "curved_startrack_grandstand.sql";
    private static final String WING_MIGRATION = "extended_startrack_grandstand.sql";
    private static final String PLANK_MIGRATION = "walkable_startrack_planks.sql";
    private static final String STAIR_MIGRATION = "connected_startrack_stairs.sql";
    private static final String SCREEN_MIGRATION = "freestanding_startrack_screen.sql";
    private static final String STARTRACK_MIGRATION = "startrack_clubhouse.sql";
    private static final String FLOOR_MIGRATION = "replace_startrack_with_thirteenth_floor.sql";
    private static final Set<String> GRANDSTAND_KINDS = seedArray("fixed_startrack_grandstand.sql", "$grandstand_kinds$")
            .valueStream().map(JsonNode::asString).collect(Collectors.toSet());
    private static final Map<String, JsonNode> SEED = loadSeed();
    public static final JsonNode FURNITURE = furniture();
    public static final JsonNode PORTABLE_ITEMS = seedArray("space_portable_item_catalog.sql", "$portable_items$");
    private static final JsonNode DEFAULTS = seedArray("space_blueprint_runtime.sql", "$defaults$");

    public static BlueprintRuntime runtime(String key) {
        if ("19:startrack".equals(key)) {
            JsonNode spawn = seedArray(FLOOR_MIGRATION, "$floor_spawn$");
            return new BlueprintRuntime(geometry(key),
                    new Vec3(spawn.path("x").asDouble(), spawn.path("y").asDouble(), spawn.path("z").asDouble()),
                    seedArray(FLOOR_MIGRATION, "$floor_room$"));
        }
        if (key.endsWith(":startrack")) {
            ObjectNode room = (ObjectNode) seedArray(STARTRACK_MIGRATION, "$room$");
            if ("12:startrack".equals(key)) room.set("items", seedArray(CURVED_MIGRATION, "$curved_items$"));
            if ("13:startrack".equals(key) || "14:startrack".equals(key)) room.set("items", seedArray(WING_MIGRATION, "$wing_items$"));
            if ("15:startrack".equals(key)) room.set("items", seedArray(PLANK_MIGRATION, "$plank_items$"));
            if ("16:startrack".equals(key) || "17:startrack".equals(key)) {
                var items = room.putArray("items");
                geometry(key).path("fixedItems").forEach(items::add);
                var priorFixed = geometry("15:startrack").path("fixedItems").valueStream()
                        .map(item -> item.path("id").asString()).collect(Collectors.toSet());
                seedArray(PLANK_MIGRATION, "$plank_items$").valueStream()
                        .filter(item -> !priorFixed.contains(item.path("id").asString())).forEach(items::add);
                if ("17:startrack".equals(key)) {
                    for (JsonNode item : items) {
                        if ("planter-bench".equals(item.path("id").asString())) {
                            ((ObjectNode) item).setAll((ObjectNode) seedArray(SCREEN_MIGRATION, "$planter_position$"));
                        }
                    }
                }
            }
            JsonNode spawn = seedArray(STARTRACK_MIGRATION, "$spawn$");
            return new BlueprintRuntime(geometry(key), new Vec3(spawn.path("x").asDouble(), 0, spawn.path("z").asDouble()),
                    room);
        }
        JsonNode defaultRoom = null;
        for (JsonNode room : DEFAULTS) {
            if (key.equals(room.path("version").asInt() + ":" + room.path("template").asString())) defaultRoom = room;
        }
        return new BlueprintRuntime(geometry(key), new Vec3(-2, 0, 6.8), defaultRoom);
    }

    private static JsonNode furniture() {
        var definitions = MAPPER.createObjectNode();
        for (JsonNode item : seedArray("space_furniture_catalog.sql", "$catalog$")) {
            definitions.set(item.path("kind").asString(), item);
        }
        for (JsonNode item : seedArray(STARTRACK_MIGRATION, "$startrack_furniture$")) {
            definitions.set(item.path("kind").asString(), item);
        }
        for (JsonNode item : seedArray(CURVED_MIGRATION, "$curved_furniture$")) {
            definitions.set(item.path("kind").asString(), item);
        }
        for (JsonNode item : seedArray(WING_MIGRATION, "$wing_furniture$")) {
            definitions.set(item.path("kind").asString(), item);
        }
        for (JsonNode item : seedArray(PLANK_MIGRATION, "$plank_furniture$")) {
            definitions.set(item.path("kind").asString(), item);
        }
        for (JsonNode item : seedArray(STAIR_MIGRATION, "$stair_furniture$")) {
            definitions.set(item.path("kind").asString(), item);
        }
        for (var step : seedArray("space_movement_geometry.sql", "$plank_steps$").properties()) {
            ((ObjectNode) definitions.get(step.getKey()).get("interaction")).set("maxStepHeight", step.getValue());
        }
        for (String kind : GRANDSTAND_KINDS) {
            ((ObjectNode) definitions.get(kind)).put("placeable", false);
        }
        definitions.set("room-general-light-switch", MAPPER.readTree("""
                {"width":0.3,"depth":0.3,"height":1.2,"surfaces":[],"placeable":false}
                """));
        var interactions = seedArray("space_furniture_interactions.sql", "$interactions$");
        for (var entry : interactions.properties()) {
            ((ObjectNode) definitions.get(entry.getKey())).set("interaction", entry.getValue());
        }
        definitions.set("startrackFloorSeat", seedArray(FLOOR_MIGRATION, "$floor_seat$"));
        return definitions;
    }

    private static JsonNode seedArray(String migration, String delimiter) {
        try {
            String sql = new ClassPathResource(migration).getContentAsString(StandardCharsets.UTF_8);
            int start = sql.indexOf(delimiter) + delimiter.length();
            return MAPPER.readTree(sql.substring(start, sql.indexOf(delimiter, start)));
        } catch (IOException error) {
            throw new IllegalStateException(error);
        }
    }

    private TestBlueprints() {}

    public static JsonNode geometry(String key) {
        JsonNode geometry = SEED.get(key);
        if (geometry == null) throw new IllegalArgumentException("Missing migration fixture " + key);
        return geometry;
    }

    private static Map<String, JsonNode> loadSeed() {
        var source = new ClassPathResource("versioned_space_blueprints.sql");
        var entry = Pattern.compile("^\\s*\\('([a-z]+)', (\\d+), 1, '(.*)'::jsonb\\)[,;]$");
        var mapper = JsonMapper.builder().build();
        Map<String, JsonNode> geometries = new HashMap<>();
        try (var reader = new BufferedReader(new InputStreamReader(source.getInputStream(), StandardCharsets.UTF_8))) {
            reader.lines().map(entry::matcher).filter(matcher -> matcher.matches()).forEach(matcher ->
                    geometries.put(matcher.group(2) + ":" + matcher.group(1), mapper.readTree(matcher.group(3).replace("''", "'"))));
        } catch (IOException error) {
            throw new IllegalStateException(error);
        }
        geometries.put("11:startrack", seedArray(STARTRACK_MIGRATION, "$geometry$"));
        JsonNode curved = patchedGeometry(geometries.get("11:startrack"), CURVED_MIGRATION, "$curved_geometry$");
        geometries.put("12:startrack", curved);
        geometries.put("13:startrack", patchedGeometry(curved, WING_MIGRATION, "$wing_geometry$"));
        ObjectNode fixed = (ObjectNode) geometries.get("13:startrack").deepCopy();
        var fixedItems = fixed.putArray("fixedItems");
        for (JsonNode item : seedArray(WING_MIGRATION, "$wing_items$")) {
            if (GRANDSTAND_KINDS.contains(item.path("kind").asString())) fixedItems.add(item);
        }
        geometries.put("14:startrack", fixed);
        ObjectNode planks = fixed.deepCopy();
        var plankItems = planks.putArray("fixedItems");
        Set<String> fixedIds = fixedItems.valueStream().map(item -> item.path("id").asString()).collect(Collectors.toSet());
        for (JsonNode item : seedArray(PLANK_MIGRATION, "$plank_items$")) {
            if (fixedIds.contains(item.path("id").asString())) plankItems.add(item);
        }
        geometries.put("15:startrack", planks);
        ObjectNode stairs = planks.deepCopy();
        var rails = seedArray(STAIR_MIGRATION, "$stair_rails$");
        stairs.set("fixedItems", seedArray(STAIR_MIGRATION, "$stair_fixed$"));
        stairs.set("handrails", rails);
        var retainedAreas = stairs.putArray("facilityWalk");
        planks.path("facilityWalk").valueStream().filter(area -> rails.valueStream()
                .noneMatch(rail -> rail.path("id").equals(area.path("id")))).forEach(retainedAreas::add);
        stairs.set("facilityPlacement", retainedAreas);
        geometries.put("16:startrack", stairs);
        ObjectNode screen = stairs.deepCopy();
        var facilities = screen.putArray("facilityWalk");
        var plinth = (ObjectNode) seedArray(SCREEN_MIGRATION, "$screen_plinth$");
        var walkablePlinth = plinth.deepCopy().setAll((ObjectNode) seedArray("space_movement_geometry.sql", "$surface$"));
        var placements = screen.putArray("facilityPlacement");
        for (JsonNode area : retainedAreas) {
            boolean isScreen = "screen-plinth".equals(area.path("id").asString());
            placements.add(isScreen ? plinth : area);
            facilities.add(isScreen ? walkablePlinth : area);
        }
        geometries.put("17:startrack", screen);
        geometries.put("19:startrack", seedArray(FLOOR_MIGRATION, "$floor_geometry$"));
        return Map.copyOf(geometries);
    }

    private static ObjectNode patchedGeometry(JsonNode base, String migration, String tag) {
        ObjectNode result = (ObjectNode) base.deepCopy();
        ObjectNode patch = (ObjectNode) seedArray(migration, tag);
        result.setAll(patch);
        result.set("facilityPlacement", patch.path("facilityWalk"));
        return result;
    }
}

package com.project.jarihana.groupspace.domain;

import com.project.jarihana.common.exception.BusinessException;
import com.project.jarihana.common.exception.ErrorCode;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Component
@RequiredArgsConstructor
public class RoomDocumentValidator {
    public static final int MAX_BYTES = 2_097_152;
    public static final int MAX_NAME_LENGTH = 30;
    private static final Pattern COLOR = Pattern.compile("#[0-9a-fA-F]{6}");
    private static final Pattern PHOTO = Pattern.compile("data:image/(?:jpeg|png);base64,[A-Za-z0-9+/]+={0,2}");
    private static final Set<String> COLORS = Set.of("#536bd6", "#7b9b6d", "#d99559", "#c991ba", "#7d8b9d");
    private final ObjectMapper mapper;

    @Value("${jarihana.group-space.store-fixed-seats:true}")
    private boolean storeFixedSeats;

    public JsonNode readRoom(String document) {
        return mapper.readTree(document);
    }

    public String validateAndSerialize(JsonNode room, JsonNode previousRoom, List<FurnitureType> catalog,
                                       SpaceBlueprint blueprint) {
        require(room != null && room.isObject());
        fields(room, Set.of("version", "name", "template", "theme", "avatarColor", "accentColor", "matColor",
                "food", "coverPhoto", "notice", "atmosphere", "items"));
        integer(room.get("version"), 8, 12);
        int version = room.get("version").intValue();
        int blueprintRoomVersion = blueprint.defaultRoom() == null
                ? blueprint.ref().version() : blueprint.defaultRoom().path("version").asInt();
        require(version == blueprintRoomVersion);
        require(!text(room.get("name"), MAX_NAME_LENGTH).isBlank());
        String template = text(room.get("template"), 32);
        require(template.equals(blueprint.ref().templateKey()));
        choice(room.get("theme"), version >= 9
                ? Set.of("blue", "sage", "rose", "wood", "chalk", "walnut", "rehearsal", "studio", "gallery")
                : Set.of("blue", "sage", "rose", "wood", "chalk", "walnut"));
        choice(room.get("avatarColor"), Set.of("#536bd6", "#7b9b6d", "#d99559", "#c991ba"));
        choice(room.get("accentColor"), COLORS);
        choice(room.get("matColor"), COLORS);
        choice(room.get("food"), Set.of("pizza", "ramen", "dessert"));
        photo(room.get("coverPhoto"));
        text(room.get("notice"), 100);
        atmosphere(room.get("atmosphere"));
        JsonNode items = room.get("items");
        Map<String, JsonNode> fixedItems = blueprint.fixedItemsById();
        // Geometry-owned seat markers do not consume the user's furniture or photo budget.
        boolean hasSeatAnchors = blueprint.geometry().has("seatAnchors");
        int itemLimit = version >= 10 ? 400 : version == 9 ? 160 : 64;
        require(items != null && items.isArray() && items.size() <= itemLimit + (hasSeatAnchors ? fixedItems.size() : 0));
        if (hasSeatAnchors) {
            ObjectNode editableRoom = mapper.createObjectNode().setAll((ObjectNode) room);
            var editableItems = editableRoom.putArray("items");
            for (JsonNode item : items) {
                if (!fixedItems.containsKey(item.path("id").asString())) editableItems.add(item);
            }
            require(editableItems.size() <= itemLimit);
            validateSize(mapper.writeValueAsString(editableRoom));
        }
        String document = mapper.writeValueAsString(room);
        if (!hasSeatAnchors) validateSize(document);
        Map<String, JsonNode> byId = new HashMap<>();
        Map<String, FurnitureType> types = new HashMap<>();
        catalog.forEach(type -> types.put(type.kind(), type));
        Map<String, String> previousKinds = new HashMap<>();
        if (previousRoom != null) {
            for (JsonNode item : previousRoom.path("items")) {
                previousKinds.put(item.path("id").asString(), item.path("kind").asString());
            }
        }
        boolean editingLegacyTemplate = fixedItems.isEmpty() && previousRoom != null
                && template.equals(previousRoom.path("template").asString());
        boolean mezzanine = blueprint.geometry().hasNonNull("mezzanine");
        for (JsonNode item : items) {
            fields(item, Set.of("id", "kind", "x", "z", "rotation", "level", "color", "title", "note", "photo", "link",
                    "scaleX", "scaleY", "scaleZ", "elevation", "finish", "variant", "parentId", "surfaceIndex"));
            String id = text(item.get("id"), 80);
            require(!id.isEmpty() && byId.putIfAbsent(id, item) == null);
            JsonNode fixed = fixedItems.get(id);
            require(fixed == null || fixed.equals(RoomDocumentValidator::compareValues, item));
            String kind = text(item.get("kind"), 80);
            FurnitureType type = types.get(kind);
            require(type != null && version >= type.minRoomVersion());
            boolean retained = kind.equals(previousKinds.get(id))
                    && (editingLegacyTemplate || !type.blueprintOnly());
            require(type.placeable() || fixed != null || retained);
            number(item.get("x"), -64, 64);
            number(item.get("z"), -64, 64);
            integer(item.get("rotation"), 0, 3);
            if (item.has("level")) {
                integer(item.get("level"), 0, mezzanine ? 1 : 0);
            }
            for (String axis : Set.of("scaleX", "scaleY", "scaleZ")) if (item.has(axis)) number(item.get(axis), 0.25, 3);
            if (item.has("elevation")) number(item.get("elevation"), 0, 14);
            if (item.has("variant")) integer(item.get("variant"), 0, 5);
            if (item.has("finish")) choice(item.get("finish"), Set.of("auto", "oak", "walnut", "stone", "fabric", "metal"));
            if (item.has("parentId")) require(!text(item.get("parentId"), 80).equals(id) && type.isProp());
            if (item.has("surfaceIndex")) require(item.has("parentId"));
            if (item.has("color")) color(item.get("color"), false);
            if (item.has("title")) text(item.get("title"), 40);
            if (item.has("note")) text(item.get("note"), 500);
            if (item.has("photo")) { require(kind.equals("memory")); photo(item.get("photo")); }
            if (item.has("link")) { require(kind.equals("memory")); link(item.get("link")); }
        }
        require(byId.keySet().containsAll(fixedItems.keySet()));
        for (JsonNode item : items) {
            if (!item.has("parentId")) continue;
            JsonNode parent = byId.get(item.get("parentId").asString());
            require(parent != null && !parent.has("parentId"));
            int slots = types.get(parent.get("kind").asString()).surfaceCount();
            require(slots > 0);
            int level = item.has("level") ? item.get("level").intValue() : 0;
            int parentLevel = parent.has("level") ? parent.get("level").intValue() : 0;
            require(level == parentLevel && (!item.has("elevation") || item.get("elevation").doubleValue() == 0));
            if (item.has("surfaceIndex")) integer(item.get("surfaceIndex"), 0, slots - 1);
        }
        if (storeFixedSeats) return document;
        Set<String> fixedSeatIds = blueprint.fixedSeatIds();
        if (fixedSeatIds.isEmpty()) return document;

        ObjectNode storedRoom = mapper.createObjectNode().setAll((ObjectNode) room);
        var storedItems = storedRoom.putArray("items");
        items.valueStream()
                .filter(item -> !fixedSeatIds.contains(item.path("id").asString()))
                .forEach(storedItems::add);
        return mapper.writeValueAsString(storedRoom);
    }

    private void validateSize(String document) {
        if (document.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "공간과 사진의 전체 용량은 2MB 이하여야 합니다.");
        }
    }

    private static int compareValues(JsonNode left, JsonNode right) {
        if (left.isNumber() && right.isNumber()) return left.decimalValue().compareTo(right.decimalValue());
        return left.equals(right) ? 0 : 1;
    }

    private void atmosphere(JsonNode value) {
        fields(value, Set.of("backgroundColor", "backgroundStyle", "ambient", "sunlight", "warmth", "sunAngle",
                "lamps", "shadowSoftness", "shadows", "wallColor", "floorColor",
                "wallMaterial", "floorMaterial", "wallPatternScale", "floorPatternScale", "outdoors"));
        color(value.get("backgroundColor"), false);
        choice(value.get("backgroundStyle"), Set.of("gradient", "solid"));
        number(value.get("ambient"), 0, 150);
        number(value.get("sunlight"), 0, 150);
        number(value.get("warmth"), 0, 100);
        number(value.get("sunAngle"), 0, 360);
        number(value.get("lamps"), 0, 150);
        number(value.get("shadowSoftness"), 0, 100);
        require(value.has("shadows") && value.get("shadows").isBoolean());
        color(value.get("wallColor"), true);
        color(value.get("floorColor"), true);
        if (value.has("wallMaterial")) choice(value.get("wallMaterial"),
                Set.of("auto", "plaster", "limewash", "brick", "wallpaper", "woodpanel", "acoustic"));
        if (value.has("floorMaterial")) choice(value.get("floorMaterial"),
                Set.of("auto", "oak", "walnut", "herringbone", "concrete", "stone", "terrazzo", "checker"));
        if (value.has("wallPatternScale")) number(value.get("wallPatternScale"), 0.5, 2);
        if (value.has("floorPatternScale")) number(value.get("floorPatternScale"), 0.5, 2);
        if (value.has("outdoors")) {
            JsonNode outdoors = value.get("outdoors");
            fields(outdoors, Set.of("mode", "phase", "weather"));
            choice(outdoors.get("mode"), Set.of("live", "fixed", "custom"));
            choice(outdoors.get("phase"), Set.of("dawn", "day", "dusk", "night"));
            choice(outdoors.get("weather"), Set.of("clear", "cloudy", "rain", "snow"));
        }
    }

    private void fields(JsonNode node, Set<String> allowed) {
        require(node != null && node.isObject());
        require(allowed.containsAll(node.propertyNames()));
    }

    private String text(JsonNode value, int max) {
        require(value != null && value.isString());
        String text = value.asString();
        require(text.length() <= max);
        return text;
    }

    private String choice(JsonNode node, Set<String> allowed) {
        String value = text(node, 80);
        require(allowed.contains(value));
        return value;
    }

    private void color(JsonNode node, boolean emptyAllowed) {
        String value = text(node, 7);
        require((emptyAllowed && value.isEmpty()) || COLOR.matcher(value).matches());
    }

    private void photo(JsonNode node) {
        String value = text(node, 220_000);
        require(value.isEmpty() || PHOTO.matcher(value).matches());
    }

    private void link(JsonNode node) {
        String value = text(node, 1_000);
        if (value.isEmpty()) return;
        try {
            URI uri = new URI(value);
            require(("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                    && uri.getHost() != null && uri.getRawUserInfo() == null);
        } catch (URISyntaxException exception) {
            throw invalid();
        }
    }

    private void integer(JsonNode node, int min, int max) {
        require(node != null && node.isIntegralNumber());
        number(node, min, max);
    }

    private void number(JsonNode node, double min, double max) {
        require(node != null && node.isNumber());
        double value = node.doubleValue();
        require(Double.isFinite(value) && value >= min && value <= max);
    }

    private void require(boolean condition) { if (!condition) throw invalid(); }
    private BusinessException invalid() {
        return new BusinessException(ErrorCode.INVALID_PARAMETER, "공간 데이터 형식 또는 허용 범위를 확인해 주세요.");
    }
}

package com.project.jarihana.groupspace.domain;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;

public record SpaceBlueprint(BlueprintRef ref, JsonNode geometry, JsonNode spawn, JsonNode defaultRoom) {
    public JsonNode defaultAtmosphere() {
        return defaultRoom == null ? null : defaultRoom.get("atmosphere");
    }

    public Map<String, JsonNode> fixedItemsById() {
        return geometry.path("fixedItems").valueStream()
                .collect(Collectors.toMap(item -> item.get("id").asString(), Function.identity()));
    }

    public JsonNode withFixedSeats(JsonNode room) {
        if (!(room instanceof ObjectNode document) || !room.path("items").isArray()) return room;
        List<JsonNode> seats = fixedSeats();
        if (seats.isEmpty()) return room;

        Set<String> seatIds = seatIds(seats);
        ObjectNode resolved = document.objectNode().setAll(document);
        var items = resolved.putArray("items");
        items.addAll(seats);
        room.path("items").valueStream()
                .filter(item -> !seatIds.contains(item.path("id").asString()))
                .forEach(items::add);
        return resolved;
    }

    public Set<String> fixedSeatIds() {
        return seatIds(fixedSeats());
    }

    private List<JsonNode> fixedSeats() {
        return geometry.path("fixedItems").valueStream()
                .filter(item -> "startrackFloorSeat".equals(item.path("kind").asString()))
                .toList();
    }

    private static Set<String> seatIds(List<JsonNode> seats) {
        return seats.stream().map(item -> item.path("id").asString()).collect(Collectors.toSet());
    }
}

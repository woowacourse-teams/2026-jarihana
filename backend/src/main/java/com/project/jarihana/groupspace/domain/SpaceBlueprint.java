package com.project.jarihana.groupspace.domain;

import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import tools.jackson.databind.JsonNode;

public record SpaceBlueprint(BlueprintRef ref, JsonNode geometry, JsonNode spawn, JsonNode defaultRoom) {
    public JsonNode defaultAtmosphere() {
        return defaultRoom == null ? null : defaultRoom.get("atmosphere");
    }

    public Map<String, JsonNode> fixedItemsById() {
        return geometry.path("fixedItems").valueStream()
                .collect(Collectors.toMap(item -> item.get("id").asString(), Function.identity()));
    }
}

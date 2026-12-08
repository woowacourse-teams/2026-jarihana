package com.project.jarihana.groupspace.domain;

import java.util.List;
import tools.jackson.databind.JsonNode;

public final class StartrackCrewDisplay {

    public static final String KIND = "startrackCrewBench";

    private StartrackCrewDisplay() {}

    public static boolean canPlace(String githubId) {
        return "RealTake".equalsIgnoreCase(githubId);
    }

    public static List<JsonNode> exhibits(JsonNode room) {
        return room == null ? List.of() : room.path("items").valueStream()
                .filter(item -> KIND.equals(item.path("kind").asString()))
                .toList();
    }

}

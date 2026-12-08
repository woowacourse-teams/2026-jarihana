package com.project.jarihana.groupspace.command.controller.dto;

import com.project.jarihana.groupspace.command.service.dto.SaveGroupSpaceResult;
import com.project.jarihana.groupspace.domain.BlueprintRef;
import java.time.LocalDateTime;
import tools.jackson.databind.JsonNode;

public record SaveGroupSpaceResponse(JsonNode room, long revision, boolean canEdit, LocalDateTime updatedAt,
                                boolean canPlaceStartrackCrewDisplay, BlueprintRef blueprintRef, JsonNode geometry, JsonNode spawn, JsonNode defaultAtmosphere) {
    public static SaveGroupSpaceResponse from(SaveGroupSpaceResult result) {
        return new SaveGroupSpaceResponse(result.room(), result.revision(), result.canEdit(), result.updatedAt(),
                result.canPlaceStartrackCrewDisplay(), result.blueprintRef(), result.geometry(), result.spawn(), result.defaultAtmosphere());
    }
}

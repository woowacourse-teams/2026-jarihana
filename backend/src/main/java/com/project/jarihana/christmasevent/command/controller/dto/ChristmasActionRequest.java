package com.project.jarihana.christmasevent.command.controller.dto;

import com.project.jarihana.christmasevent.command.service.dto.ChristmasActionCommand;
import com.project.jarihana.christmasevent.domain.ChristmasActionType;
import com.project.jarihana.christmasevent.domain.ChristmasOrnament;
import jakarta.validation.constraints.NotNull;

public record ChristmasActionRequest(@NotNull ChristmasActionType type, String targetId, OrnamentRequest ornament) {
    public ChristmasActionCommand toCommand() {
        return new ChristmasActionCommand(type, targetId, ornament == null ? null
                : new ChristmasOrnament(ornament.slot(), ornament.type(), ornament.message()));
    }

    public record OrnamentRequest(String slot, String type, String message) {}
}

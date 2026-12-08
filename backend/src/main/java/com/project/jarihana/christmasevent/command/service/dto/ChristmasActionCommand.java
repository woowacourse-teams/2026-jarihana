package com.project.jarihana.christmasevent.command.service.dto;

import com.project.jarihana.christmasevent.domain.ChristmasActionType;
import com.project.jarihana.christmasevent.domain.ChristmasOrnament;

public record ChristmasActionCommand(ChristmasActionType type, String targetId, ChristmasOrnament ornament) {}

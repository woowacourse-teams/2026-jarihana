package com.project.jarihana.christmasevent.command.controller.dto;

import com.project.jarihana.christmasevent.query.controller.dto.ChristmasEventResponse;

public record ChristmasActionResponse(ChristmasEventResponse state, String outcome) {}

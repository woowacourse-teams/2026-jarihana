package com.project.jarihana.groupmusic.command.controller.dto;

import com.project.jarihana.groupmusic.command.service.dto.AddMusicQueueCommand;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@JsonIgnoreProperties("title")
public record AddMusicQueueRequest(@NotBlank @Size(max = 500) String url) {
    public AddMusicQueueCommand toCommand() {
        return new AddMusicQueueCommand(url);
    }
}

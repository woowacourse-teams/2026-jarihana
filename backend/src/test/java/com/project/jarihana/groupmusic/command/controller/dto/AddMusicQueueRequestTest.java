package com.project.jarihana.groupmusic.command.controller.dto;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.Validation;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class AddMusicQueueRequestTest {
    @Test
    @DisplayName("영상 링크만 보내거나 이전 제목 필드를 포함해도 같은 명령으로 변환한다")
    void readsUrlOnlyAndIgnoresLegacyTitle() {
        // Given
        ObjectMapper mapper = new ObjectMapper();
        String url = "https://youtu.be/abcdefghijk";
        var request = mapper.readValue("{\"url\":\"" + url + "\"}", AddMusicQueueRequest.class);
        var legacy = mapper.readValue("{\"url\":\"" + url + "\",\"title\":\"옛 이름\"}", AddMusicQueueRequest.class);

        // When / Then
        assertThat(request.toCommand().url()).isEqualTo(url);
        assertThat(legacy.toCommand()).isEqualTo(request.toCommand());
        try (var factory = Validation.buildDefaultValidatorFactory()) {
            assertThat(factory.getValidator().validate(request)).isEmpty();
            assertThat(factory.getValidator().validate(new AddMusicQueueRequest(" "))).isNotEmpty();
        }
    }
}

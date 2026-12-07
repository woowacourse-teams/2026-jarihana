package com.project.jarihana.member.command.controller.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import tools.jackson.databind.JsonNode;

public record CustomizeAvatarRequest(
        JsonNode expectedMemberId,
        @NotNull @Valid AvatarAppearanceRequest appearance
) {
    public CustomizeAvatarRequest {
        if (expectedMemberId == null || !expectedMemberId.isIntegralNumber()
                || !expectedMemberId.canConvertToLong() || expectedMemberId.longValue() <= 0) {
            throw new IllegalArgumentException("편집을 시작한 회원 ID는 양의 정수여야 합니다.");
        }
    }

    public long editorMemberId() {
        return expectedMemberId.longValue();
    }
}

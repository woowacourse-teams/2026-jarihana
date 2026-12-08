package com.project.jarihana.member.query.controller.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.project.jarihana.common.exception.BusinessException;
import com.project.jarihana.member.command.controller.dto.AvatarAppearanceRequest;
import com.project.jarihana.member.query.controller.dto.MemberAvatarResponse.AppearanceResponse;
import lombok.extern.slf4j.Slf4j;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@Slf4j
public record SignupAvatarResponse(@JsonInclude(JsonInclude.Include.ALWAYS) AppearanceResponse appearance) {

    public static SignupAvatarResponse fromStoredPreset(String json, ObjectMapper objectMapper) {
        try {
            AvatarAppearanceRequest request = objectMapper.readValue(json, AvatarAppearanceRequest.class);
            return new SignupAvatarResponse(AppearanceResponse.from(request.toAppearance()));
        } catch (JacksonException | BusinessException exception) {
            log.warn("가입 아바타 추천에 지원하지 않는 외형 설정이 있습니다.");
            return new SignupAvatarResponse(null);
        }
    }
}

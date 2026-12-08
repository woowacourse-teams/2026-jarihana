package com.project.jarihana.christmasevent.query.repository;

import com.project.jarihana.christmasevent.domain.ChristmasActionType;
import java.time.LocalDateTime;

public record ChristmasActionProjection(long id, long memberId, String nickname, ChristmasActionType actionType,
                                        String targetId, String slot, String ornamentType, String message,
                                        LocalDateTime createdAt) {}

package com.project.jarihana.christmasevent.domain;

import com.project.jarihana.common.exception.BusinessException;
import com.project.jarihana.common.exception.ErrorCode;
import java.util.Set;

public record ChristmasOrnament(String slot, String type, String message) {
    private static final int[] SLOTS_PER_ROW = {18, 17, 16, 14, 12, 9, 7, 3};
    private static final Set<String> TYPES = Set.of(
            "bell", "cane", "lantern", "gift", "light", "bauble", "star", "gingerbread", "wreath", "stocking", "snowflake",
            "letter"
    );

    public ChristmasOrnament {
        if (slot == null || !slot.matches("r[1-8]-[0-9]{2}") || type == null || !TYPES.contains(type)) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "장식과 가지를 다시 선택해 주세요.");
        }
        int row = slot.charAt(1) - '1';
        int position = Integer.parseInt(slot.substring(3));
        if (position < 1 || position > SLOTS_PER_ROW[row]) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "장식을 걸 수 없는 가지입니다.");
        }
        message = message == null ? "" : message.strip();
        if ("letter".equals(type) && message.isEmpty()) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "편지에 남길 글을 작성해 주세요.");
        }
        if (message.length() > 120) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "편지는 120자까지 작성할 수 있습니다.");
        }
    }
}

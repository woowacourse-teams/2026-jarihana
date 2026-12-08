package com.project.jarihana.realtime.room.domain;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public record AvatarAppearance(int version, String hair, String skin, String hairColor,
        String face, String eyes, String eyebrows, String nose, String mouth, String glasses,
        String outfit, String shoes, String shoeColor, String hat, String hatColor, String bag,
        String bagColor, String handheld, @JsonInclude(JsonInclude.Include.NON_NULL) Map<String, Object> details) {

    public AvatarAppearance {
        if (details != null) details = immutableMap(details);
    }

    private static Map<String, Object> immutableMap(Map<?, ?> source) {
        Map<String, Object> result = new LinkedHashMap<>();
        source.forEach((key, value) -> result.put((String) key, immutableValue(value)));
        return Collections.unmodifiableMap(result);
    }

    private static Object immutableValue(Object value) {
        if (value instanceof Map<?, ?> object) return immutableMap(object);
        if (value instanceof List<?> array) return array.stream().map(AvatarAppearance::immutableValue).toList();
        return value;
    }
}

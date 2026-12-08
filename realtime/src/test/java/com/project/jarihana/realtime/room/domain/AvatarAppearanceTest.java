package com.project.jarihana.realtime.room.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class AvatarAppearanceTest {
    @Test
    void copiesNestedDetailsAndSerializesOnlyPresentDetails() {
        var points = new ArrayList<>(List.of(0.25, 0.5));
        var input = new LinkedHashMap<String, Object>();
        input.put("face", Map.of("strokes", List.of(Map.of("points", List.of(points)))));
        var detailed = appearance(input);

        points.set(0, 1.0);
        input.clear();

        var mapper = JsonMapper.builder().build();
        var output = mapper.valueToTree(detailed);
        assertThat(output.at("/details/face/strokes/0/points/0/0").doubleValue()).isEqualTo(0.25);
        assertThatThrownBy(() -> detailed.details().clear()).isInstanceOf(UnsupportedOperationException.class);
        assertThatThrownBy(() -> ((Map<?, ?>) detailed.details().get("face")).clear())
                .isInstanceOf(UnsupportedOperationException.class);
        assertThat(mapper.valueToTree(appearance(null)).has("details")).isFalse();
    }

    private static AvatarAppearance appearance(Map<String, Object> details) {
        return new AvatarAppearance(1, "bob", "warm", "ink", "round", "dot", "straight", "small",
                "smile", "none", "mint", "sneakers", "white", "none", "ink", "none", "ink", "none", details);
    }
}

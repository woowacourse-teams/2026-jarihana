package com.project.jarihana.member.domain;

import com.project.jarihana.common.exception.BusinessException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

import java.util.EnumMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class AvatarAppearanceTest {
    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Test
    @DisplayName("기본 아바타는 머리와 안경 없이 작은 눈과 코를 가진다.")
    void createsMinimalDefaultAvatar() {
        // Given / When
        AvatarAppearance appearance = AvatarAppearance.basic();
        // Then
        assertThat(appearance.getHair()).isEqualTo("bald");
        assertThat(appearance.getGlasses()).isEqualTo("none");
        assertThat(appearance.getEyes()).isEqualTo("dot");
        assertThat(appearance.getNose()).isEqualTo("small");
        assertThat(appearance.getShoes()).isEqualTo("sneakers");
        assertThat(appearance.getShoeColor()).isEqualTo("white");
        assertThat(appearance.getHat()).isEqualTo("none");
        assertThat(appearance.getHatColor()).isEqualTo("ink");
        assertThat(appearance.getBag()).isEqualTo("none");
        assertThat(appearance.getHandheld()).isEqualTo("none");
    }

    @Test
    @DisplayName("허용하지 않은 버전·파츠와 필수 파츠 누락은 저장하지 않는다.")
    void rejectsUnknownPartsAndVersion() {
        // Given
        var selections = new EnumMap<>(AvatarCatalog.basicSelections());
        // When / Then
        assertThatThrownBy(() -> AvatarAppearance.of(2, selections)).isInstanceOf(BusinessException.class);
        for (AvatarCatalog slot : AvatarCatalog.values()) {
            var invalid = new EnumMap<>(selections);
            invalid.put(slot, "unknown");
            assertThatThrownBy(() -> AvatarAppearance.of(1, invalid)).isInstanceOf(BusinessException.class);
        }
        selections.remove(AvatarCatalog.SKIN);
        assertThatThrownBy(() -> AvatarAppearance.of(1, selections)).isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("누락된 확장 파츠는 도메인에서 기본값을 채운다.")
    void defaultsMissingExtensionPartsInDomain() {
        // Given
        var selections = new EnumMap<>(AvatarCatalog.basicSelections());
        for (AvatarCatalog slot : AvatarCatalog.values()) {
            if (slot.isOptional()) selections.put(slot, null);
        }
        // When
        AvatarAppearance appearance = AvatarAppearance.of(1, selections);
        // Then
        assertThat(appearance).usingRecursiveComparison().isEqualTo(AvatarAppearance.basic());
    }

    @Test
    @DisplayName("같은 허용 값을 쓰는 색상도 종류별로 저장하고 입력 변경에 영향받지 않는다.")
    void preservesNamedColorsAndCopiesSelections() {
        // Given
        var selections = new EnumMap<>(AvatarCatalog.basicSelections());
        selections.put(AvatarCatalog.HAT_COLOR, "coral");
        selections.put(AvatarCatalog.BAG_COLOR, "navy");
        // When
        AvatarAppearance appearance = AvatarAppearance.of(1, selections);
        selections.put(AvatarCatalog.HAT_COLOR, "mint");
        // Then
        assertThat(appearance.getHatColor()).isEqualTo("coral");
        assertThat(appearance.getBagColor()).isEqualTo("navy");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"colors\":{\"skin\":\"red\"}}",
            "{\"items\":[{\"id\":\"a\",\"kind\":\"charm\"},{\"id\":\"b\",\"kind\":\"cape\"}]}",
            "{\"items\":[{\"id\":\"a\",\"kind\":\"charm\",\"url\":\"/image.png\"}]}",
            "{\"face\":{\"strokes\":[{\"points\":[[0.1,1.1]]}]}}",
            "{\"face\":{\"strokes\":[{\"width\":0.02}]}}",
            "{\"face\":{\"browShape\":\"unknown\"}}",
            "{\"outfit\":{\"buttonCount\":2.5}}",
            "{\"outfit\":{\"print\":{\"size\":1}}}",
            "{\"hairDesign\":{\"hemCurl\":0.5}}"
    })
    @DisplayName("상세 파츠는 허용 필드와 범위, 장착 위치 및 머리 모양의 제약을 검증한다.")
    void rejectsInvalidAvatarDetails(String details) {
        // Given
        var selections = AvatarCatalog.basicSelections();
        // When / Then
        assertThatThrownBy(() -> AvatarAppearance.of(1, selections, JSON.readTree(details)))
                .isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("2D 표정의 눈썹 모양은 눈 모양과 독립적으로 저장한다.")
    void preservesIndependentBrowShape() {
        // Given
        var details = JSON.readTree("""
                {"face":{"preset":"simple","eyeShape":"dots","browShape":"block-brows"}}
                """);
        // When
        var appearance = AvatarAppearance.of(1, AvatarCatalog.basicSelections(), details);
        // Then
        assertThat(appearance.getDetails())
                .containsEntry("face", Map.of("preset", "simple", "eyeShape", "dots", "browShape", "block-brows"));
    }

    @Test
    @DisplayName("얼굴 브러시 전체는 2,048점을 넘길 수 없다.")
    void limitsTotalBrushPoints() {
        // Given
        var details = JSON.createObjectNode();
        var strokes = details.putObject("face").putArray("strokes");
        for (int stroke = 0; stroke < 8; stroke++) {
            var points = strokes.addObject().putArray("points");
            for (int point = 0; point < 240; point++) {
                points.addArray().add(0.2).add(0.4);
            }
        }
        var last = strokes.addObject().putArray("points");
        for (int point = 0; point < 128; point++) {
            last.addArray().add(0.2).add(0.4);
        }
        var selections = AvatarCatalog.basicSelections();

        // When / Then
        assertThat(AvatarAppearance.of(1, selections, details).getDetails()).isNotEmpty();
        last.addArray().add(0.2).add(0.4);
        assertThatThrownBy(() -> AvatarAppearance.of(1, selections, details))
                .isInstanceOf(BusinessException.class);
    }
}

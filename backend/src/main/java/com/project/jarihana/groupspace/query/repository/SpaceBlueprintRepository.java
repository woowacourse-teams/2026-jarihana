package com.project.jarihana.groupspace.query.repository;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.project.jarihana.common.exception.BusinessException;
import com.project.jarihana.common.exception.ErrorCode;
import com.project.jarihana.groupspace.domain.BlueprintRef;
import com.project.jarihana.groupspace.domain.SpaceBlueprint;
import com.project.jarihana.groupspace.query.service.dto.BlueprintTheme;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Repository
@RequiredArgsConstructor
public class SpaceBlueprintRepository {
    private final JdbcClient jdbc;
    private final ObjectMapper mapper;
    private final Cache<BlueprintRef, SpaceBlueprint> published = Caffeine.newBuilder().maximumSize(256).build();
    private final Cache<String, Optional<JsonNode>> proximityHighlights = Caffeine.newBuilder()
            .maximumSize(64).expireAfterWrite(Duration.ofSeconds(30)).build();

    public SpaceBlueprint get(BlueprintRef ref) {
        SpaceBlueprint blueprint = published.get(ref, this::loadPublished);
        return proximityHighlights.get(ref.templateKey(), this::loadProximityHighlights)
                .map(settings -> withProximityHighlights(blueprint, settings))
                .orElse(blueprint);
    }

    private Optional<JsonNode> loadProximityHighlights(String templateKey) {
        return jdbc.sql("SELECT settings FROM space_proximity_highlight WHERE template_key = ?")
                .param(templateKey).query((row, index) -> mapper.readTree(row.getString("settings"))).optional();
    }

    private SpaceBlueprint withProximityHighlights(SpaceBlueprint blueprint, JsonNode settings) {
        ObjectNode geometry = mapper.createObjectNode().setAll((ObjectNode) blueprint.geometry());
        geometry.set("proximityHighlights", settings);
        return new SpaceBlueprint(blueprint.ref(), geometry, blueprint.spawn(), blueprint.defaultRoom());
    }

    private SpaceBlueprint loadPublished(BlueprintRef ref) {
        return jdbc.sql("""
                SELECT template_key, blueprint_version, geometry, geometry_schema_version, spawn, default_room
                FROM space_blueprint_geometry JOIN space_blueprint_runtime USING (template_key, blueprint_version)
                WHERE template_key = ? AND blueprint_version = ?
                """)
                .params(ref.templateKey(), ref.version()).query(this::read).optional()
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_PARAMETER, "요청한 도면 버전이 없습니다."));
    }

    public List<BlueprintTheme> findThemes() {
        return jdbc.sql("""
                SELECT template_key AS id,
                       COALESCE(NULLIF(btrim(display_name), ''), NULLIF(btrim(geometry->>'displayName'), ''), template_key) AS name,
                       COALESCE(description, '') AS description, COALESCE(facility, '') AS facility,
                       NULLIF(btrim(image_url), '') AS image_url
                FROM space_blueprint_default JOIN space_blueprint USING (template_key, blueprint_version)
                JOIN space_blueprint_runtime USING (template_key, blueprint_version)
                WHERE geometry_schema_version = 1 AND default_room IS NOT NULL
                ORDER BY display_order NULLS LAST, template_key
                """).query((row, index) -> new BlueprintTheme(row.getString("id"), row.getString("name"),
                        row.getString("description"), row.getString("facility"), row.getString("image_url"))).list();
    }

    public SpaceBlueprint getForUnpinnedDocument(BlueprintRef historical) {
        boolean legacy = jdbc.sql("""
                SELECT EXISTS (SELECT FROM space_blueprint_legacy_document
                               WHERE template_key = ? AND blueprint_version = ?)
                """).params(historical.templateKey(), historical.version()).query(Boolean.class).single();
        return legacy ? get(historical) : getDefault(historical.templateKey());
    }

    public SpaceBlueprint getDefault(String templateKey) {
        int version = jdbc.sql("SELECT blueprint_version FROM space_blueprint_default WHERE template_key = ?")
                .param(templateKey).query(Integer.class).optional()
                .orElseThrow(() -> new BusinessException(ErrorCode.INVALID_PARAMETER, "선택할 수 없는 도면입니다."));
        SpaceBlueprint blueprint = get(new BlueprintRef(templateKey, version));
        if (blueprint.defaultRoom() == null) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "초기 배치가 없는 도면입니다.");
        }
        return blueprint;
    }

    private SpaceBlueprint read(ResultSet row, int index) throws SQLException {
        if (row.getInt("geometry_schema_version") != 1) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "지원하지 않는 도면 형식입니다.");
        }
        String defaultRoom = row.getString("default_room");
        var blueprint = new SpaceBlueprint(new BlueprintRef(row.getString("template_key"), row.getInt("blueprint_version")),
                mapper.readTree(row.getString("geometry")), mapper.readTree(row.getString("spawn")),
                defaultRoom == null ? null : mapper.readTree(defaultRoom));
        return new SpaceBlueprint(blueprint.ref(), blueprint.geometry(), blueprint.spawn(),
                blueprint.withFixedSeats(blueprint.defaultRoom()));
    }
}

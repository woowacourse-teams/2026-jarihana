package com.project.jarihana.groupspace;

import com.project.jarihana.support.WorkerPostgres;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;

class StartrackStageMigrationTest {

    @DisplayName("스타트랙 13층과 크리스마스 아지트의 무대를 갱신하고 저장한 방과 이벤트를 보존한다.")
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void updatesPublishedStageVariantsAndPinnedRooms(boolean expanded) throws Exception {
        // Given
        try (var database = WorkerPostgres.createDatabase("startrack_stage_" + expanded)) {
            var jdbc = new JdbcTemplate(database.dataSource());
            flyway(database.dataSource(), "76").migrate();
            if (expanded) {
                insertSpace(jdbc, 40, "startrack-christmas", 21);
                jdbc.execute(Files.readString(Path.of("db/operations/christmas-group-40-expansion.sql")));
            }
            flyway(database.dataSource(), "77").migrate();
            insertSpace(jdbc, 41, "startrack", 19);
            insertSpace(jdbc, 42, "startrack", 18);
            insertSpace(jdbc, 43, "startrack-christmas", 24);
            insertSpace(jdbc, 44, "startrack-christmas", 25);
            insertSpace(jdbc, 45, "startrack-christmas", 26);
            insertSpace(jdbc, 46, "startrack-christmas", 19);
            jdbc.update("""
                    INSERT INTO member (id, crew_name, generation, github_id, member_type, course, created_at, updated_at)
                    VALUES (1, '크루', 8, 'stage-test', 'CREW', 'BACKEND', LOCALTIMESTAMP, LOCALTIMESTAMP)
                    """);
            jdbc.update("""
                    INSERT INTO group_christmas_action
                        (group_id, member_id, event_key, action_type, target_id, slot, ornament_type, message, created_at, updated_at)
                    VALUES (45, 1, 'christmas-2026', 'FIND_GIFT', 'gift-20', NULL, NULL, NULL, LOCALTIMESTAMP, LOCALTIMESTAMP),
                           (46, 1, 'christmas-2026', 'SAVE_ORNAMENT', 'tree', '1', 'letter', '메리 크리스마스',
                            LOCALTIMESTAMP, LOCALTIMESTAMP)
                    """);
            var actions = jdbc.queryForList("SELECT * FROM group_christmas_action ORDER BY id");
            var rooms = jdbc.queryForList("SELECT group_id, room_json FROM group_space ORDER BY group_id");
            var olderRoom = jdbc.queryForMap("SELECT * FROM group_space WHERE group_id = 42");

            // When
            var migration = flyway(database.dataSource(), "78");
            assertThat(migration.migrate().migrationsExecuted).isEqualTo(1);

            // Then
            assertPin(jdbc, 41, "startrack", 20, 8);
            assertPin(jdbc, 43, "startrack-christmas", 28, 8);
            assertPin(jdbc, 44, "startrack-christmas", 29, 8);
            assertPin(jdbc, 45, "startrack-christmas", 30, 8);
            assertPin(jdbc, 46, "startrack-christmas", 28, 8);
            assertLayout(jdbc, "startrack", 19, 20);
            assertLayout(jdbc, "startrack-christmas", 24, 28);
            assertLayout(jdbc, "startrack-christmas", 25, 29);
            assertLayout(jdbc, "startrack-christmas", 26, 30);
            if (expanded) {
                assertPin(jdbc, 40, "startrack-christmas", 27, 10);
                assertLayout(jdbc, "startrack-christmas", 23, 27);
            } else {
                assertThat(jdbc.queryForObject("""
                        SELECT EXISTS (
                            SELECT FROM space_blueprint WHERE template_key = 'startrack-christmas' AND blueprint_version = 27
                        )
                        """, Boolean.class)).isFalse();
            }
            assertThat(jdbc.queryForList("""
                    SELECT blueprint_version FROM space_blueprint_default
                    WHERE template_key IN ('startrack', 'startrack-christmas') ORDER BY template_key
                    """, Integer.class)).containsExactly(20, 30);
            assertThat(jdbc.queryForMap("SELECT * FROM group_space WHERE group_id = 42")).isEqualTo(olderRoom);
            assertThat(jdbc.queryForList("SELECT group_id, room_json FROM group_space ORDER BY group_id")).isEqualTo(rooms);
            assertThat(jdbc.queryForList("SELECT * FROM group_christmas_action ORDER BY id")).isEqualTo(actions);
            assertThat(migration.migrate().migrationsExecuted).isZero();
        }
    }

    @DisplayName("무대 옆 의자의 위치와 착석 높이를 기본 도면과 저장한 공간에 함께 반영한다.")
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void alignsSeatsWithTheResizedStage(boolean expanded) throws Exception {
        // Given
        try (var database = WorkerPostgres.createDatabase("startrack_seats_" + expanded)) {
            var jdbc = new JdbcTemplate(database.dataSource());
            flyway(database.dataSource(), "76").migrate();
            if (expanded) {
                insertSpace(jdbc, 40, "startrack-christmas", 21);
                jdbc.execute(Files.readString(Path.of("db/operations/christmas-group-40-expansion.sql")));
            }
            flyway(database.dataSource(), "79").migrate();
            insertSpace(jdbc, 41, "startrack", 20);
            insertSpace(jdbc, 42, "startrack", 19);
            insertSpace(jdbc, 43, "startrack-christmas", 28);
            insertSpace(jdbc, 44, "startrack-christmas", 29);
            insertSpace(jdbc, 45, "startrack-christmas", 30);
            var unchangedRoom = jdbc.queryForMap("SELECT * FROM group_space WHERE group_id = 42");

            String geometryWithoutSeats = """
                    SELECT template_key, blueprint_version, geometry - ARRAY['fixedItems', 'seatAnchors'] AS geometry
                    FROM space_blueprint_geometry WHERE geometry @> '{"compactStage":true}'::jsonb
                    ORDER BY template_key, blueprint_version
                    """;
            var previousGeometry = jdbc.queryForList(geometryWithoutSeats);

            // When
            var migration = flyway(database.dataSource(), "80");
            assertThat(migration.migrate().migrationsExecuted).isEqualTo(1);

            // Then
            assertPin(jdbc, 41, "startrack", 20, 8);
            assertPin(jdbc, 43, "startrack-christmas", 28, 8);
            assertPin(jdbc, 44, "startrack-christmas", 29, 8);
            assertPin(jdbc, 45, "startrack-christmas", 30, 8);
            if (expanded) {
                assertPin(jdbc, 40, "startrack-christmas", 27, 11);
            }
            assertThat(jdbc.queryForMap("SELECT * FROM group_space WHERE group_id = 42")).isEqualTo(unchangedRoom);
            assertThat(jdbc.queryForList("""
                    SELECT blueprint_version FROM space_blueprint_default
                    WHERE template_key IN ('startrack', 'startrack-christmas') ORDER BY template_key
                    """, Integer.class)).containsExactly(20, 30);
            assertThat(jdbc.queryForObject("""
                    SELECT bool_and(
                        fixed.item = saved.item AND fixed.item = preset.item
                        AND abs((fixed.item->>'z')::numeric - 3.1381421356421355) < 0.00001
                        AND b.geometry#>'{seatAnchors,floor-seat-182,floor}' = '0'::jsonb
                        AND b.geometry#>'{seatAnchors,floor-seat-182,surfaceY}' = '0.48'::jsonb
                        AND s.room_json::jsonb->>'name' = '저장한 실내 배치'
                    )
                    FROM group_space AS s
                    JOIN space_blueprint_geometry AS b ON
                        (b.template_key, b.blueprint_version) = (s.blueprint_template_key, s.blueprint_version)
                    JOIN space_blueprint_runtime AS r ON
                        (r.template_key, r.blueprint_version) = (b.template_key, b.blueprint_version)
                    CROSS JOIN LATERAL jsonb_path_query(b.geometry, '$.fixedItems[*] ? (@.id == "floor-seat-182")') AS fixed(item)
                    CROSS JOIN LATERAL jsonb_path_query(s.room_json::jsonb, '$.items[*] ? (@.id == "floor-seat-182")') AS saved(item)
                    CROSS JOIN LATERAL jsonb_path_query(r.default_room, '$.items[*] ? (@.id == "floor-seat-182")') AS preset(item)
                    WHERE s.group_id IN (41, 43, 44, 45)
                    HAVING count(*) = 4
                    """, Boolean.class)).isTrue();
            assertThat(jdbc.queryForList(geometryWithoutSeats)).isEqualTo(previousGeometry);
            assertThat(migration.migrate().migrationsExecuted).isZero();
        }
    }

    private Flyway flyway(DataSource dataSource, String target) {
        return Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target(target).load();
    }

    private void insertSpace(JdbcTemplate jdbc, long groupId, String template, int version) {
        jdbc.update("""
                INSERT INTO groups (id, name, introduction, status, type, meeting_type, created_at, updated_at)
                VALUES (?, ?, '소개', 'ACTIVE', 'STUDY', 'ONLINE', LOCALTIMESTAMP, LOCALTIMESTAMP)
                """, groupId, "스타트랙 테스트 " + groupId);
        jdbc.update("""
                INSERT INTO group_space (group_id, room_json, revision, created_at, updated_at,
                                         blueprint_template_key, blueprint_version)
                SELECT ?, (default_room || '{"name":"저장한 실내 배치"}'::jsonb)::text, 7, LOCALTIMESTAMP, LOCALTIMESTAMP,
                       template_key, blueprint_version
                FROM space_blueprint_runtime WHERE template_key = ? AND blueprint_version = ?
                """, groupId, template, version);
    }

    private void assertPin(JdbcTemplate jdbc, long groupId, String template, int version, int revision) {
        assertThat(jdbc.queryForObject("""
                SELECT blueprint_version = ? AND revision = ? AND blueprint_template_key = ?
                FROM group_space WHERE group_id = ?
                """, Boolean.class, version, revision, template, groupId)).isTrue();
    }

    private void assertLayout(JdbcTemplate jdbc, String template, int previousVersion, int nextVersion) {
        assertThat(jdbc.queryForObject("""
                WITH source AS (
                    SELECT b.geometry, b.geometry_schema_version, r.spawn, r.default_room
                    FROM space_blueprint_geometry AS b
                    JOIN space_blueprint_runtime AS r USING (template_key, blueprint_version)
                    WHERE b.template_key = ? AND b.blueprint_version = ?
                ), resized AS (
                    SELECT b.geometry, b.geometry_schema_version, r.spawn, r.default_room
                    FROM space_blueprint_geometry AS b
                    JOIN space_blueprint_runtime AS r USING (template_key, blueprint_version)
                    WHERE b.template_key = ? AND b.blueprint_version = ?
                ), stage AS (
                    SELECT area
                    FROM resized, jsonb_array_elements(geometry->'facilityWalk') AS entries(area)
                    WHERE area @> '{"level":1,"walkSurface":{"shape":"rect"}}'::jsonb
                      AND abs((area#>>'{walkSurface,height}')::numeric - 0.22) < 0.0001
                )
                SELECT source.geometry - ARRAY['building', 'walls', 'facilityWalk', 'facilityPlacement']
                      = resized.geometry - ARRAY['building', 'walls', 'facilityWalk', 'facilityPlacement', 'compactStage']
                   AND (source.geometry_schema_version, source.spawn, source.default_room)
                       IS NOT DISTINCT FROM (resized.geometry_schema_version, resized.spawn, resized.default_room)
                   AND source.geometry->'compactStage' IS NULL
                   AND resized.geometry->'compactStage' = 'true'::jsonb
                   AND resized.geometry#>'{building,height}' = '6.65'::jsonb
                   AND (SELECT abs(max((area#>>'{walkSurface,maxZ}')::numeric)
                                     - min((area#>>'{walkSurface,minZ}')::numeric) - 10.5) < 0.001 FROM stage)
                   AND NOT EXISTS (SELECT FROM stage
                       WHERE NOT resized.geometry->'facilityPlacement' @>
                           jsonb_build_array((area - 'walkSurface') || ((area->'walkSurface') - 'shape' - 'height')))
                   AND EXISTS (
                       SELECT FROM jsonb_array_elements(resized.geometry->'facilityWalk') AS entries(area)
                       WHERE abs(((area->>'minX')::numeric + (area->>'maxX')::numeric) / 2
                                 - ((resized.geometry#>>'{grandstandCamera,x}')::numeric + 0.55)) < 0.001
                         AND abs((area->>'maxZ')::numeric - (area->>'minZ')::numeric - 9.75) < 0.001
                         AND resized.geometry->'facilityPlacement' @> jsonb_build_array(area)
                   )
                FROM source, resized
                """, Boolean.class, template, previousVersion, template, nextVersion)).isTrue();
    }
}

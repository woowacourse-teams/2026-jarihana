package com.project.jarihana.christmasevent;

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

class ChristmasEntranceMigrationTest {

    @DisplayName("크리스마스 아지트와 기본 도면의 입구를 갱신하고 기존 배치와 이벤트 기록을 보존한다.")
    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void updatesAllChristmasSpacesWithOrWithoutTheExpandedBlueprint(boolean expanded) throws Exception {
        // Given
        try (var database = WorkerPostgres.createDatabase("christmas_entrance_" + expanded)) {
            flyway(database.dataSource(), "76").migrate();
            var jdbc = new JdbcTemplate(database.dataSource());

            insertSpace(jdbc, 40, "startrack-christmas", 21);
            insertSpace(jdbc, 41, "startrack-christmas", 21);
            insertSpace(jdbc, 42, "startrack-christmas", 19);
            insertSpace(jdbc, 43, "startrack-christmas", 20);
            insertSpace(jdbc, 44, "startrack", 19);
            if (expanded) {
                jdbc.execute(Files.readString(Path.of("db/operations/christmas-group-40-expansion.sql")));
                insertSpace(jdbc, 45, "startrack-christmas", 22);
            }

            jdbc.update("""
                    INSERT INTO member (id, crew_name, generation, github_id, member_type, course, created_at, updated_at)
                    VALUES (1, '크루', 8, 'entrance-test', 'CREW', 'BACKEND', LOCALTIMESTAMP, LOCALTIMESTAMP)
                    """);
            jdbc.update("""
                    INSERT INTO group_christmas_action
                        (group_id, member_id, event_key, action_type, target_id, slot, ornament_type, message, created_at, updated_at)
                    VALUES (40, 1, 'christmas-2026', 'FIND_GIFT', ?, NULL, NULL, NULL, LOCALTIMESTAMP, LOCALTIMESTAMP),
                           (41, 1, 'christmas-2026', 'SAVE_ORNAMENT', 'tree', '1', 'letter', '메리 크리스마스',
                            LOCALTIMESTAMP, LOCALTIMESTAMP)
                    """, expanded ? "gift-40" : "gift-20");
            var actions = jdbc.queryForList("SELECT * FROM group_christmas_action ORDER BY id");
            var rooms = jdbc.queryForList("SELECT group_id, room_json FROM group_space ORDER BY group_id");
            var unrelatedRoom = jdbc.queryForMap("SELECT * FROM group_space WHERE group_id = 44");

            // When
            var upgraded = flyway(database.dataSource(), "77");
            assertThat(upgraded.migrate().migrationsExecuted).isEqualTo(1);

            // Then
            assertPin(jdbc, 40, expanded ? 23 : 26, expanded ? 9 : 8);
            assertPin(jdbc, 41, 26, 8);
            assertPin(jdbc, 42, 24, 8);
            assertPin(jdbc, 43, 25, 8);
            if (expanded) {
                assertPin(jdbc, 45, 23, 8);
                assertLayout(jdbc, 22, 23);
            } else {
                assertThat(jdbc.queryForObject("""
                        SELECT COUNT(*) FROM space_blueprint WHERE template_key = 'startrack-christmas' AND blueprint_version = 23
                        """, Integer.class)).isZero();
            }
            assertLayout(jdbc, 19, 24);
            assertLayout(jdbc, 20, 25);
            assertLayout(jdbc, 21, 26);
            assertThat(jdbc.queryForObject("""
                    SELECT blueprint_version FROM space_blueprint_default WHERE template_key = 'startrack-christmas'
                    """, Integer.class)).isEqualTo(26);
            assertThat(jdbc.queryForList("SELECT group_id, room_json FROM group_space ORDER BY group_id")).isEqualTo(rooms);
            assertThat(jdbc.queryForMap("SELECT * FROM group_space WHERE group_id = 44")).isEqualTo(unrelatedRoom);
            assertThat(jdbc.queryForList("SELECT * FROM group_christmas_action ORDER BY id")).isEqualTo(actions);
            assertThat(upgraded.migrate().migrationsExecuted).isZero();
            assertPin(jdbc, 41, 26, 8);
        }
    }

    private Flyway flyway(DataSource dataSource, String target) {
        return Flyway.configure().dataSource(dataSource).locations("classpath:db/migration").target(target).load();
    }

    private void insertSpace(JdbcTemplate jdbc, long groupId, String template, int version) {
        jdbc.update("""
                INSERT INTO groups (id, name, introduction, status, type, meeting_type, created_at, updated_at)
                VALUES (?, ?, '소개', 'ACTIVE', 'STUDY', 'ONLINE', LOCALTIMESTAMP, LOCALTIMESTAMP)
                """, groupId, "크리스마스 테스트 " + groupId);
        jdbc.update("""
                INSERT INTO group_space (group_id, room_json, revision, created_at, updated_at,
                                         blueprint_template_key, blueprint_version)
                SELECT ?, (default_room || '{"name":"저장한 실내 배치"}'::jsonb)::text, 7, LOCALTIMESTAMP, LOCALTIMESTAMP,
                       template_key, blueprint_version
                FROM space_blueprint_runtime WHERE template_key = ? AND blueprint_version = ?
                """, groupId, template, version);
    }

    private void assertPin(JdbcTemplate jdbc, long groupId, int version, int revision) {
        assertThat(jdbc.queryForObject("""
                SELECT blueprint_version = ? AND revision = ?
                FROM group_space WHERE group_id = ? AND blueprint_template_key = 'startrack-christmas'
                """, Boolean.class, version, revision, groupId)).isTrue();
    }

    private void assertLayout(JdbcTemplate jdbc, int oldVersion, int newVersion) {
        assertThat(jdbc.queryForObject("""
                SELECT old.geometry - 'christmasEvent' = upgraded.geometry - 'christmasEvent'
                       AND old.geometry #> '{christmasEvent,gifts}' = upgraded.geometry #> '{christmasEvent,gifts}'
                       AND old.geometry #> '{christmasEvent,snowmen}' = upgraded.geometry #> '{christmasEvent,snowmen}'
                       AND (old.geometry_schema_version, old_runtime.spawn, old_runtime.default_room)
                           IS NOT DISTINCT FROM (upgraded.geometry_schema_version, new_runtime.spawn, new_runtime.default_room)
                       AND upgraded.geometry #> '{christmasEvent,tree,x}' = '-6.4'::jsonb
                       AND upgraded.geometry #> '{christmasEvent,noticeBoard,x}' = '0.5'::jsonb
                       AND upgraded.geometry #> '{christmasEvent,treeSign,x}' = '-3.6'::jsonb
                       AND jsonb_array_length(upgraded.geometry #> '{christmasEvent,treeGifts}') = 7
                FROM space_blueprint_geometry old
                JOIN space_blueprint_geometry upgraded USING (template_key)
                JOIN space_blueprint_runtime old_runtime
                    ON old_runtime.template_key = old.template_key AND old_runtime.blueprint_version = old.blueprint_version
                JOIN space_blueprint_runtime new_runtime
                    ON new_runtime.template_key = upgraded.template_key AND new_runtime.blueprint_version = upgraded.blueprint_version
                WHERE old.template_key = 'startrack-christmas' AND old.blueprint_version = ? AND upgraded.blueprint_version = ?
                """, Boolean.class, oldVersion, newVersion)).isTrue();
    }
}

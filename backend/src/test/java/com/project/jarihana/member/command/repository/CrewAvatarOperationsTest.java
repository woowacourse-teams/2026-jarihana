package com.project.jarihana.member.command.repository;

import com.project.jarihana.support.WorkerPostgres;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.utility.MountableFile;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CrewAvatarOperationsTest {
    private static final String CREW_AVATAR_MIGRATION_VERSION = "66";
    private static final String CAMPAIGN = "crew-avatars-2026";
    private static final Pattern MAPPING_ROW = Pattern.compile("(?m)^\\s*\\('([0-9]+)',\\s*'([^']+)',\\s*\\$avatar\\$");
    private static final String UNMAPPED_GITHUB_ID = "999999999999999999999";

    private WorkerPostgres.Database database;
    private JdbcTemplate jdbc;
    private List<Mapping> mappings;

    private record Mapping(String githubId, String characterId) {}

    @BeforeEach
    void prepareDatabase() throws Exception {
        database = WorkerPostgres.createDatabase("jarihana_prod");
        migrateThroughV65(database.dataSource());
        jdbc = new JdbcTemplate(database.dataSource());
        database.container().copyFileToContainer(
                MountableFile.forHostPath(Path.of("db", "operations", "crew-avatar-rollback.sql")),
                "/tmp/crew-avatar-rollback.sql"
        );

        String sql = new ClassPathResource("db/migration/V66__apply_crew_avatars.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        mappings = MAPPING_ROW.matcher(sql).results()
                .map(row -> new Mapping(row.group(1), row.group(2))).toList();
        assertThat(mappings).hasSize(72);
        for (Mapping mapping : mappings) {
            jdbc.update("insert into crew_roster (github_id, generation, course) values (?, 8, 'BACKEND')",
                    mapping.githubId());
        }
    }

    @AfterEach
    void closeDatabase() throws Exception {
        if (database != null) {
            database.close();
        }
    }

    @Test
    void refusesMissingRosterEntryOrReassignedMatchWithoutInstallingMigration() {
        Mapping first = mappings.getFirst();
        jdbc.update("delete from crew_roster where github_id = ?", first.githubId());
        assertThatThrownBy(() -> flyway().migrate()).isInstanceOf(FlywayException.class);
        assertThat(count("crew_avatar_preset")).isZero();

        jdbc.update("insert into crew_roster (github_id, generation, course) values (?, 8, 'BACKEND')", first.githubId());
        jdbc.update("insert into crew_avatar_preset values (?, 'other-character', '{}')", first.githubId());
        assertThatThrownBy(() -> flyway().migrate()).isInstanceOf(FlywayException.class);
        assertThat(jdbc.queryForList("select character_id from crew_avatar_preset", String.class))
                .containsExactly("other-character");
        assertThat(jdbc.queryForObject("select count(*) from flyway_schema_history where version = '66'", Integer.class))
                .isZero();
    }

    @Test
    void migrationRegistersSignupPresetsAndBacksUpActiveMemberAvatars() throws Exception {
        long first = insertMember("도담", mappings.get(0).githubId());
        long second = insertMember("바다", mappings.get(1).githubId());
        long withdrawn = insertMember("다온", mappings.get(2).githubId());
        insertMember("라온", UNMAPPED_GITHUB_ID);
        jdbc.update("update member set withdrawn_at = localtimestamp where id = ?", withdrawn);
        insertPreviousAvatar(first);
        String before = avatar(first);

        assertThat(flyway().migrate().migrationsExecuted).isOne();
        assertThat(jdbc.queryForList("select character_id from crew_avatar_preset order by character_id", String.class))
                .containsExactlyElementsOf(mappings.stream().map(Mapping::characterId).sorted().toList());
        assertThat(count("member_avatar")).isEqualTo(2);
        assertThat(count("crew_avatar_assignment")).isEqualTo(2);
        assertThat(avatar(first)).isNotEqualTo(before);
        assertThat(avatar(first)).isEqualTo(assignmentAvatar(first, "applied_avatar"));
        assertThat(avatar(second)).isEqualTo(assignmentAvatar(second, "applied_avatar"));
        assertThat(assignmentAvatar(first, "previous_avatar")).isEqualTo(before);
        assertThat(assignmentAvatar(second, "previous_avatar")).isNull();

        assertSuccess(rollback(false));
        assertThat(count("member_avatar")).isEqualTo(2);
        assertSuccess(rollback(true));
        assertThat(avatar(first)).isEqualTo(before);
        assertThat(count("member_avatar")).isOne();
        assertThat(flyway().migrate().migrationsExecuted).isZero();
        assertThat(count("member_avatar")).isOne();
    }

    @Test
    void retryAndRollbackKeepLaterEditsAndDoNotApplyToLaterSignup() throws Exception {
        long first = insertMember("도담", mappings.get(0).githubId());
        long second = insertMember("바다", mappings.get(1).githubId());
        flyway().migrate();
        insertMember("다온", mappings.get(2).githubId());
        jdbc.update("update member_avatar set mouth = 'smile', updated_at = updated_at + interval '1 second' where member_id = ?", first);
        jdbc.update("update member_avatar set updated_at = updated_at + interval '1 second' where member_id = ?", second);
        String changed = avatar(first);
        String sameAppearanceNewRevision = avatar(second);

        assertThat(flyway().migrate().migrationsExecuted).isZero();
        assertThat(count("member_avatar")).isEqualTo(2);
        assertThat(count("crew_avatar_assignment")).isEqualTo(2);
        assertSuccess(rollback(true));
        assertThat(avatar(first)).isEqualTo(changed);
        assertThat(avatar(second)).isEqualTo(sameAppearanceNewRevision);
    }

    @Test
    void databaseWriteFailureRollsBackPresetsBackupsAndEveryAvatarChange() {
        long first = insertMember("도담", mappings.get(0).githubId());
        long second = insertMember("바다", mappings.get(1).githubId());
        insertPreviousAvatar(first);
        String before = avatar(first);
        jdbc.execute("alter table member_avatar add constraint test_reject_second_avatar check (member_id <> " + second + ")");

        assertThatThrownBy(() -> flyway().migrate()).isInstanceOf(FlywayException.class);
        assertThat(count("crew_avatar_preset")).isZero();
        assertThat(avatar(first)).isEqualTo(before);
        assertThat(count("member_avatar")).isOne();
        assertThat(count("crew_avatar_campaign")).isZero();
        assertThat(count("crew_avatar_assignment")).isZero();
    }

    @Test
    void migrationRegistersSignupOnlyWhenThereAreNoActiveMatches() {
        assertThat(flyway().migrate().migrationsExecuted).isOne();
        assertThat(count("crew_avatar_preset")).isEqualTo(mappings.size());
        assertThat(count("crew_avatar_campaign")).isZero();
        assertThat(count("member_avatar")).isZero();
    }

    @Test
    void migrationDoesNotApplyProductionMappingInDevelopmentDatabase() throws Exception {
        try (var development = WorkerPostgres.createDatabase("jarihana_dev")) {
            assertThat(crewAvatarFlyway(development.dataSource()).migrate().targetSchemaVersion)
                    .isEqualTo(CREW_AVATAR_MIGRATION_VERSION);
            var devJdbc = new JdbcTemplate(development.dataSource());
            assertThat(devJdbc.queryForObject("select count(*) from crew_avatar_preset", Integer.class)).isZero();
            assertThat(devJdbc.queryForObject("select count(*) from member_avatar", Integer.class)).isZero();
        }
    }

    private static void migrateThroughV65(DataSource dataSource) {
        Flyway.configure().dataSource(dataSource).target("65").load().migrate();
    }

    private Flyway flyway() {
        return crewAvatarFlyway(database.dataSource());
    }

    private static Flyway crewAvatarFlyway(DataSource dataSource) {
        return Flyway.configure().dataSource(dataSource).target(CREW_AVATAR_MIGRATION_VERSION).load();
    }

    private ExecResult rollback(boolean apply) throws Exception {
        return database.container().execInContainer("psql", "-X", "-U", database.container().getUsername(),
                "-d", database.name(), "-v", "campaign=" + CAMPAIGN, "-v", "apply=" + apply,
                "-f", "/tmp/crew-avatar-rollback.sql");
    }

    private static void assertSuccess(ExecResult result) {
        assertThat(result.getExitCode()).as(result.getStderr()).isZero();
    }

    private int count(String table) {
        return jdbc.queryForObject("select count(*) from " + table, Integer.class);
    }

    private long insertMember(String name, String githubId) {
        return jdbc.queryForObject("""
                insert into member (crew_name, github_id, member_type, created_at, updated_at)
                values (?, ?, 'MEMBER', localtimestamp, localtimestamp) returning id
                """, Long.class, name, githubId);
    }

    private String avatar(long memberId) {
        return jdbc.queryForObject("select to_jsonb(a)::text from member_avatar a where member_id = ?", String.class, memberId);
    }

    private String assignmentAvatar(long memberId, String column) {
        return jdbc.queryForObject("select " + column + "::text from crew_avatar_assignment where member_id = ?",
                String.class, memberId);
    }

    private void insertPreviousAvatar(long memberId) {
        jdbc.update("""
                insert into member_avatar (member_id, version, hair, skin, hair_color, face, eyes, eyebrows,
                    nose, mouth, glasses, outfit, shoes, shoe_color, hat, hat_color, bag, bag_color, handheld, created_at, updated_at)
                values (?, 1, 'bald', 'warm', 'ink', 'round', 'dot', 'straight', 'small', 'flat',
                    'none', 'mint', 'sneakers', 'white', 'none', 'ink', 'none', 'ink', 'none', '2025-01-01', '2025-01-02')
                """, memberId);
    }
}

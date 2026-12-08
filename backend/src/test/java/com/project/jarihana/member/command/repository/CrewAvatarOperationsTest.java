package com.project.jarihana.member.command.repository;

import com.project.jarihana.support.WorkerPostgres;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.utility.MountableFile;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Base64;
import java.util.zip.GZIPOutputStream;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CrewAvatarOperationsTest {
    private static final String CAMPAIGN = "crew-avatars-2026";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Map<String, Object> APPEARANCE = Map.ofEntries(
            Map.entry("version", 1), Map.entry("hair", "archedLeaf"), Map.entry("skin", "warm"),
            Map.entry("hairColor", "ink"), Map.entry("face", "round"), Map.entry("eyes", "dot"),
            Map.entry("eyebrows", "straight"), Map.entry("nose", "small"), Map.entry("mouth", "flat"),
            Map.entry("glasses", "none"), Map.entry("outfit", "cream"), Map.entry("shoes", "sneakers"),
            Map.entry("shoeColor", "white"), Map.entry("hat", "none"), Map.entry("hatColor", "ink"),
            Map.entry("bag", "none"), Map.entry("bagColor", "ink"), Map.entry("handheld", "none"),
            Map.entry("details", Map.of("scar", Map.of("style", "stitched")))
    );

    private WorkerPostgres.Database database;
    private JdbcTemplate jdbc;

    @BeforeEach
    void prepareDatabase() throws Exception {
        database = WorkerPostgres.createDatabase("crew_avatar_operations_test");
        Flyway.configure().dataSource(database.dataSource()).locations("classpath:db/migration").target("65").load().migrate();
        jdbc = new JdbcTemplate(database.dataSource());
        database.container().copyFileToContainer(
                MountableFile.forHostPath(Path.of("db", "operations", "crew-avatar-rollback.sql")),
                "/tmp/crew-avatar-rollback.sql"
        );
        for (String githubId : List.of("1001", "1002", "1003", "1004")) {
            jdbc.update("insert into crew_roster (github_id, generation, course) values (?, 8, 'BACKEND')", githubId);
        }
    }

    @AfterEach
    void closeDatabase() throws Exception {
        if (database != null) {
            database.close();
        }
    }

    @Test
    void refusesMissingInvalidAndReassignedMatchesWithoutInstallingMigration() throws Exception {
        jdbc.update("insert into crew_avatar_preset values ('1001', 'A01', '{}')");
        assertThatThrownBy(() -> flyway("").migrate())
                .isInstanceOf(FlywayException.class).hasStackTraceContaining("CREW_AVATAR_PRESETS_GZIP");
        assertThatThrownBy(() -> flyway("invalid").migrate()).isInstanceOf(FlywayException.class);
        assertThatThrownBy(() -> migrate(line("1001", "A02"), line("1002", "A03")))
                .isInstanceOf(FlywayException.class);
        assertThatThrownBy(() -> migrate(line("9999", "A04"))).isInstanceOf(FlywayException.class);
        assertThatThrownBy(() -> migrate(line("1002", "A01"))).isInstanceOf(FlywayException.class);
        assertThatThrownBy(() -> migrate(line("1002", "A02"), line("1002", "A03")))
                .isInstanceOf(FlywayException.class);
        assertThatThrownBy(() -> migrate("""
                {"github_id":"1002","character_id":"A02","appearance":{"version":1}}
                """.strip())).isInstanceOf(FlywayException.class);
        assertThat(jdbc.queryForList("select character_id from crew_avatar_preset", String.class)).containsExactly("A01");
        assertThat(jdbc.queryForObject("select count(*) from flyway_schema_history where version = '66'", Integer.class))
                .isZero();
    }

    @Test
    void migrationRegistersSignupPresetsAndBacksUpActiveMemberAvatars() throws Exception {
        long first = insertMember("도담", "1001");
        long second = insertMember("바다", "1002");
        long withdrawn = insertMember("다온", "1003");
        insertMember("라온", "9999");
        jdbc.update("update member set withdrawn_at = localtimestamp where id = ?", withdrawn);
        insertPreviousAvatar(first);
        String before = avatar(first);

        assertThat(migrate(line("1001", "A01"), line("1002", "A02"),
                line("1003", "A03"), line("1004", "A04"))).isOne();
        assertThat(count("crew_avatar_preset")).isEqualTo(4);
        assertThat(count("member_avatar")).isEqualTo(2);
        assertThat(avatar(first)).contains("archedLeaf", "stitched");
        assertThat(avatar(second)).contains("archedLeaf", "stitched");
        assertThat(count("crew_avatar_assignment")).isEqualTo(2);
        assertThat(jdbc.queryForObject("select previous_avatar::text from crew_avatar_assignment where member_id = ?", String.class, first))
                .isEqualTo(before);
        assertThat(jdbc.queryForObject("select previous_avatar::text from crew_avatar_assignment where member_id = ?", String.class, second))
                .isNull();

        assertSuccess(rollback(false));
        assertThat(count("member_avatar")).isEqualTo(2);
        assertSuccess(rollback(true));
        assertThat(avatar(first)).isEqualTo(before);
        assertThat(count("member_avatar")).isOne();
        assertSuccess(rollback(true));
        assertThat(flyway("").migrate().migrationsExecuted).isZero();
        assertThat(count("member_avatar")).isOne();
    }

    @Test
    void retryAndRollbackKeepLaterEditsAndDoNotApplyToLaterSignup() throws Exception {
        long first = insertMember("도담", "1001");
        long second = insertMember("바다", "1002");
        migrate(line("1001", "A01"), line("1002", "A02"), line("1003", "A03"));
        insertMember("다온", "1003");
        jdbc.update("update member_avatar set mouth = 'smile', updated_at = localtimestamp where member_id = ?", first);
        jdbc.update("update member_avatar set updated_at = updated_at + interval '1 second' where member_id = ?", second);
        String changed = avatar(first);
        String sameAppearanceNewRevision = avatar(second);

        assertThat(flyway("").migrate().migrationsExecuted).isZero();
        assertThat(count("member_avatar")).isEqualTo(2);
        assertThat(count("crew_avatar_assignment")).isEqualTo(2);
        assertSuccess(rollback(true));
        assertThat(avatar(first)).isEqualTo(changed);
        assertThat(avatar(second)).isEqualTo(sameAppearanceNewRevision);
        assertThat(count("member_avatar")).isEqualTo(2);
    }

    @Test
    void databaseWriteFailureRollsBackBackupsAndEveryAvatarChange() throws Exception {
        long first = insertMember("도담", "1001");
        insertMember("바다", "1002");
        insertPreviousAvatar(first);
        String before = avatar(first);
        jdbc.execute("alter table member_avatar add constraint test_reject_campaign_hair check (hair <> 'archedLeaf')");

        assertThatThrownBy(() -> migrate(line("1001", "A01"), line("1002", "A02")))
                .isInstanceOf(FlywayException.class);
        assertThat(count("crew_avatar_preset")).isZero();
        assertThat(avatar(first)).isEqualTo(before);
        assertThat(count("member_avatar")).isOne();
        assertThat(count("crew_avatar_campaign")).isZero();
        assertThat(count("crew_avatar_assignment")).isZero();
    }

    @Test
    void migrationRegistersSignupOnlyWhenThereAreNoActiveMatches() throws Exception {
        assertThat(migrate(line("1001", "A01"))).isOne();
        assertThat(count("crew_avatar_preset")).isOne();
        assertThat(count("crew_avatar_campaign")).isZero();
        assertThat(count("member_avatar")).isZero();
    }

    private int migrate(String... lines) throws IOException {
        var compressed = new ByteArrayOutputStream();
        try (var gzip = new GZIPOutputStream(compressed)) {
            gzip.write(String.join("\n", lines).getBytes(StandardCharsets.UTF_8));
        }
        return flyway(Base64.getEncoder().encodeToString(compressed.toByteArray())).migrate().migrationsExecuted;
    }

    private Flyway flyway(String manifest) {
        return Flyway.configure().dataSource(database.dataSource()).locations("classpath:db/migration")
                .placeholders(Map.of("crewAvatarRequired", "true", "crewAvatarManifest", manifest)).load();
    }

    private ExecResult rollback(boolean apply) throws Exception {
        return database.container().execInContainer("psql", "-X", "-U", database.container().getUsername(),
                "-d", database.name(), "-v", "campaign=" + CAMPAIGN, "-v", "apply=" + apply,
                "-f", "/tmp/crew-avatar-rollback.sql");
    }

    private String line(String githubId, String characterId) {
        return JSON.writeValueAsString(Map.of("github_id", githubId, "character_id", characterId, "appearance", APPEARANCE));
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

    private void insertPreviousAvatar(long memberId) {
        jdbc.update("""
                insert into member_avatar (member_id, version, hair, skin, hair_color, face, eyes, eyebrows,
                    nose, mouth, glasses, outfit, shoes, shoe_color, hat, hat_color, bag, bag_color, handheld, created_at, updated_at)
                values (?, 1, 'bald', 'warm', 'ink', 'round', 'dot', 'straight', 'small', 'flat',
                    'none', 'mint', 'sneakers', 'white', 'none', 'ink', 'none', 'ink', 'none', '2025-01-01', '2025-01-02')
                """, memberId);
    }
}

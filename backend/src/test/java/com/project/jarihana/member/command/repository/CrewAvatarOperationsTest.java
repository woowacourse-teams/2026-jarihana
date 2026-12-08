package com.project.jarihana.member.command.repository;

import com.project.jarihana.support.WorkerPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AutoClose;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.utility.MountableFile;
import tools.jackson.databind.ObjectMapper;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class CrewAvatarOperationsTest {
    private static final String CAMPAIGN = "crew-photo-1";
    private static final List<String> SCRIPTS = List.of(
            "crew-avatar-presets-import.sql", "crew-avatar-apply.sql", "crew-avatar-rollback.sql",
            "crew-avatar-options.sql", "crew-avatar-write.sql"
    );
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

    @AutoClose
    private static WorkerPostgres.Database database;
    private static JdbcTemplate jdbc;

    @BeforeAll
    static void prepareDatabase() throws Exception {
        database = WorkerPostgres.createDatabase("crew_avatar_operations_test");
        Flyway.configure().dataSource(database.dataSource()).locations("classpath:db/migration").load().migrate();
        jdbc = new JdbcTemplate(database.dataSource());
        for (String script : SCRIPTS) {
            database.container().copyFileToContainer(
                    MountableFile.forHostPath(Path.of("db", "operations", script)), "/tmp/" + script
            );
        }
    }

    @BeforeEach
    void clean() {
        jdbc.execute("truncate table crew_avatar_campaign, crew_roster, member restart identity cascade");
        for (String githubId : List.of("1001", "1002", "1003", "1004")) {
            jdbc.update("insert into crew_roster (github_id, generation, course) values (?, 8, 'BACKEND')", githubId);
        }
    }

    @Test
    void importDryRunsByDefaultAndRefusesInvalidOrReassignedMatches() throws Exception {
        assertSuccess(importPresets(false, line("1001", "A01")));
        assertThat(count("crew_avatar_preset")).isZero();
        assertSuccess(importPresets(true, line("1001", "A01")));

        assertThat(importPresets(true, line("1001", "A02"), line("1002", "A03")).getExitCode()).isNotZero();
        assertThat(importPresets(true, line("9999", "A04")).getExitCode()).isNotZero();
        assertThat(importPresets(true, line("1002", "A01")).getExitCode()).isNotZero();
        assertThat(importPresets(true, line("1002", "A02"), line("1002", "A03")).getExitCode()).isNotZero();
        assertThat(importPresets(true, """
                {"github_id":"1002","character_id":"A02","appearance":{"version":1}}
                """.strip()).getExitCode()).isNotZero();
        assertThat(jdbc.queryForList("select character_id from crew_avatar_preset", String.class)).containsExactly("A01");
    }

    @Test
    void dryRunsAndRollbacksPreserveExistingAvatarAndRemoveOnlyNewAvatar() throws Exception {
        long first = insertMember("도담", "1001");
        long second = insertMember("바다", "1002");
        long withdrawn = insertMember("다온", "1003");
        insertMember("라온", "9999");
        jdbc.update("update member set withdrawn_at = localtimestamp where id = ?", withdrawn);
        assertSuccess(importPresets(true, line("1001", "A01"), line("1002", "A02"), line("1003", "A03"), line("1004", "A04")));
        insertPreviousAvatar(first);
        String before = avatar(first);

        ExecResult dryRun = campaign("apply", false);
        assertSuccess(dryRun);
        assertThat(dryRun.getStdout()).contains("would_apply", "has_previous_avatar", "without_active_member");
        assertThat(count("member_avatar")).isOne();
        assertThat(count("crew_avatar_assignment")).isZero();
        assertThat(count("crew_avatar_campaign")).isZero();

        assertSuccess(campaign("apply", true));
        assertThat(count("member_avatar")).isEqualTo(2);
        assertThat(avatar(first)).contains("archedLeaf", "stitched");
        assertThat(avatar(second)).contains("archedLeaf", "stitched");
        assertThat(count("crew_avatar_assignment")).isEqualTo(2);
        assertThat(jdbc.queryForObject("select previous_avatar::text from crew_avatar_assignment where member_id = ?", String.class, first))
                .isEqualTo(before);
        assertThat(jdbc.queryForObject("select previous_avatar::text from crew_avatar_assignment where member_id = ?", String.class, second))
                .isNull();

        assertSuccess(campaign("rollback", false));
        assertThat(count("member_avatar")).isEqualTo(2);
        assertSuccess(campaign("rollback", true));
        assertThat(avatar(first)).isEqualTo(before);
        assertThat(count("member_avatar")).isOne();
        assertSuccess(campaign("rollback", true));
        assertSuccess(campaign("apply", true));
        assertThat(count("member_avatar")).isOne();
    }

    @Test
    void retryAndRollbackKeepLaterEditsAndDoNotApplyToLaterSignup() throws Exception {
        long first = insertMember("도담", "1001");
        long second = insertMember("바다", "1002");
        assertSuccess(importPresets(true, line("1001", "A01"), line("1002", "A02"), line("1003", "A03")));
        assertSuccess(campaign("apply", true));
        insertMember("다온", "1003");
        jdbc.update("update member_avatar set mouth = 'smile', updated_at = localtimestamp where member_id = ?", first);
        jdbc.update("update member_avatar set updated_at = updated_at + interval '1 second' where member_id = ?", second);
        String changed = avatar(first);
        String sameAppearanceNewRevision = avatar(second);

        assertSuccess(campaign("apply", true));
        assertThat(count("member_avatar")).isEqualTo(2);
        assertThat(count("crew_avatar_assignment")).isEqualTo(2);
        assertSuccess(campaign("rollback", true));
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
        assertSuccess(importPresets(true, line("1001", "A01"), line("1002", "A02")));
        jdbc.update("update crew_avatar_preset set appearance = appearance - 'hair' where github_id = '1002'");

        assertThat(campaign("apply", true).getExitCode()).isNotZero();
        assertThat(avatar(first)).isEqualTo(before);
        assertThat(count("member_avatar")).isOne();
        assertThat(count("crew_avatar_campaign")).isZero();
        assertThat(count("crew_avatar_assignment")).isZero();
    }

    private ExecResult importPresets(boolean apply, String... lines) throws Exception {
        return database.container().execInContainer("sh", "-c",
                "printf '%s\\n' \"$@\" | psql -X -U " + database.container().getUsername() + " -d " + database.name()
                        + (apply ? " -v apply=true" : "") + " -f /tmp/crew-avatar-presets-import.sql", "crew-avatar-import",
                String.join("\n", lines));
    }

    private ExecResult campaign(String operation, boolean apply) throws Exception {
        return database.container().execInContainer("psql", "-X", "-U", database.container().getUsername(),
                "-d", database.name(), "-v", "campaign=" + CAMPAIGN, "-v", "apply=" + apply,
                "-f", "/tmp/crew-avatar-" + operation + ".sql");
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

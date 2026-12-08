package com.project.jarihana.common.migration;

import com.project.jarihana.support.IntegrationTestSupport;
import db.migration.V66__apply_crew_avatars;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.test.context.ActiveProfiles;

import javax.sql.DataSource;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@ActiveProfiles("dev")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "jarihana.image.bucket=techcourse-project-2026",
        "jarihana.image.region=ap-northeast-2",
        "jarihana.image.key-prefix=jarihana-dev/images",
        "management.server.port=0",
        "management.server.address=127.0.0.1",
        "spring.application.name=jarihana"
})
class FlywayBaselineTest extends IntegrationTestSupport {

    @Autowired
    private DataSource dataSource;

    @Autowired
    private Flyway flyway;

    private record Migration(MigrationVersion version, String script) {
    }

    // SQL은 classpath에서 찾고 Java 마이그레이션은 등록된 클래스 이름을 이력과 대조한다.
    private static List<Migration> migrations() {
        try {
            Resource[] resources = new PathMatchingResourcePatternResolver()
                    .getResources("classpath*:db/migration/V*__*.sql");
            var sqlMigrations = Arrays.stream(resources)
                    .map(Resource::getFilename)
                    .map(script -> new Migration(MigrationVersion.fromVersion(
                            script.substring(1, script.indexOf("__")).replace('_', '.')), script));
            var crewAvatarMigration = new V66__apply_crew_avatars();
            var javaMigration = new Migration(crewAvatarMigration.getVersion(), crewAvatarMigration.getClass().getName());
            return Stream.concat(sqlMigrations, Stream.of(javaMigration))
                    .sorted(Comparator.comparing(Migration::version))
                    .toList();
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }

    private static int migrationCountAfter(String appliedVersion) {
        MigrationVersion applied = MigrationVersion.fromVersion(appliedVersion);
        return (int) migrations().stream()
                .filter(migration -> migration.version().isNewerThan(applied))
                .count();
    }

    private static int migrationCountBetween(String appliedVersion, String targetVersion) {
        MigrationVersion applied = MigrationVersion.fromVersion(appliedVersion);
        MigrationVersion target = MigrationVersion.fromVersion(targetVersion);
        return (int) migrations().stream()
                .filter(migration -> migration.version().isNewerThan(applied))
                .filter(migration -> !migration.version().isNewerThan(target))
                .count();
    }

    private static List<String> migrationScripts() {
        return migrations().stream().map(Migration::script).toList();
    }

    // 업그레이드 전 이력 행이 바뀌지 않았는지 비교하려고, 새로 추가된 행을 제외한 이력을 읽는다.
    private static List<Map<String, Object>> historyThrough(JdbcTemplate jdbc, List<Map<String, Object>> previous) {
        return jdbc.queryForList("select * from flyway_schema_history where installed_rank <= ? order by installed_rank",
                previous.getLast().get("installed_rank"));
    }

    @Test
    @DisplayName("아바타 마이그레이션은 기존 회원과 이력을 보존하고 아바타 저장 후에도 구버전 회원 조회·저장·삭제를 허용한다.")
    void addAvatarPreservesOldMemberOperations() throws SQLException {
        // Given
        String schema = "avatar_upgrade_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                var migrationFiles = migrations();
                var avatarMigration = migrationFiles.stream()
                        .filter(migration -> migration.script().endsWith("__member_avatar.sql"))
                        .findFirst()
                        .orElseThrow();
                var precedingVersion = migrationFiles.stream()
                        .map(Migration::version)
                        .filter(version -> version.compareTo(avatarMigration.version()) < 0)
                        .max(MigrationVersion::compareTo)
                        .orElseThrow();
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target(avatarMigration.version()).load();
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target(precedingVersion).load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                String oldInsert = """
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values (?, 8, ?, 'CREW', 'BACKEND', localtimestamp, localtimestamp) returning id
                        """;
                long ownerId = jdbc.queryForObject(oldInsert, Long.class, "바다", "avatar-upgrade-owner");
                var members = jdbc.queryForList("select * from member order by id");
                var columns = jdbc.queryForList("""
                        select column_name, data_type, is_nullable from information_schema.columns
                        where table_schema = current_schema() and table_name = 'member' order by ordinal_position
                        """);
                var history = jdbc.queryForList("select * from flyway_schema_history order by installed_rank");

                // When
                var result = upgraded.migrate();

                // Then
                assertThat(result.migrationsExecuted).isEqualTo(1);
                assertThat(result.targetSchemaVersion).isEqualTo(avatarMigration.version().getVersion());
                assertThat(jdbc.queryForList("select * from member order by id")).isEqualTo(members);
                assertThat(jdbc.queryForList("""
                        select column_name, data_type, is_nullable from information_schema.columns
                        where table_schema = current_schema() and table_name = 'member' order by ordinal_position
                        """)).isEqualTo(columns);
                assertThat(historyThrough(jdbc, history)).isEqualTo(history);
                assertThat(jdbc.queryForObject("select count(*) from member_avatar", Long.class)).isZero();
                long newMemberId = jdbc.queryForObject(oldInsert, Long.class, "하늘", "avatar-upgrade-old-app");
                jdbc.update("""
                        insert into member_avatar (member_id, version, hair, skin, hair_color, face, eyes,
                            eyebrows, nose, mouth, glasses, outfit, shoes, shoe_color, hat, hat_color, bag, bag_color, handheld, created_at, updated_at)
                        values (?, 1, 'flowing', 'warm', 'ink', 'round', 'dot', 'straight', 'small', 'flat',
                            'sunglasses', 'cream', 'highTop', 'white', 'bucket', 'ink', 'backpack', 'mint', 'laptop', localtimestamp, localtimestamp)
                        """, ownerId);
                assertThat(jdbc.queryForObject("select github_id from member where id = ?", String.class, ownerId))
                        .isEqualTo("avatar-upgrade-owner");
                jdbc.update("update member set crew_name = '파도' where id = ?", ownerId);
                assertThat(jdbc.queryForObject("select hair from member_avatar where member_id = ?", String.class, ownerId))
                        .isEqualTo("flowing");
                // Part values evolve in the domain without changing database CHECK constraints.
                jdbc.update("update member_avatar set handheld = 'futureItem' where member_id = ?", ownerId);
                assertThatThrownBy(() -> jdbc.update("update member_avatar set hair = null where member_id = ?", ownerId))
                        .isInstanceOf(DataIntegrityViolationException.class);
                upgraded.validate();
                assertThat(upgraded.migrate().migrationsExecuted).isZero();

                var avatarDetailsMigration = migrationFiles.stream()
                        .filter(migration -> migration.script().endsWith("__member_avatar_details.sql"))
                        .findFirst()
                        .orElseThrow();
                var oldAppearance = jdbc.queryForMap("select * from member_avatar where member_id = ?", ownerId);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target(avatarDetailsMigration.version()).load().migrate();
                assertThat(jdbc.queryForMap("select * from member_avatar where member_id = ?", ownerId))
                        .containsAllEntriesOf(oldAppearance).containsEntry("details", null);
                jdbc.update("""
                        update member_avatar set hair = 'sparseRadialStrands', details = '{"earExposure":"both"}'::jsonb
                        where member_id = ?
                        """, ownerId);
                jdbc.update("update member_avatar set hair = 'bob' where member_id = ?", ownerId);
                assertThat(jdbc.queryForObject(
                        "select details->>'earExposure' from member_avatar where member_id = ?", String.class, ownerId))
                        .isEqualTo("both");
                jdbc.update("delete from member where id = ?", ownerId);
                assertThat(jdbc.queryForObject("select count(*) from member_avatar", Long.class)).isZero();
                assertThat(jdbc.queryForObject("select crew_name from member where id = ?", String.class, newMemberId))
                        .isEqualTo("하늘");
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("V22는 기존 채팅과 구버전 INSERT를 참가자 메시지로 보존한다")
    void preservesChatReadsAndWritesAfterObservationUpgrade() throws SQLException {
        // Given
        String schema = "observation_upgrade_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("21").load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                long memberId = jdbc.queryForObject("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('관전', 8, 'observation-upgrade', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        returning id
                        """, Long.class);
                long roomId = jdbc.queryForObject("""
                        insert into gomoku_room (host_member_id, host_name, visibility, rule, status,
                            host_ready, guest_ready, game_number, black_member_id, board, ply, revision,
                            touched_at, created_at, updated_at)
                        values (?, '관전', 'PUBLIC', 'RENJU', 'WAITING', false, false, 0, 0,
                            repeat('0', 225), 0, 1, localtimestamp, localtimestamp, localtimestamp)
                        returning id
                        """, Long.class, memberId);
                jdbc.update("insert into gomoku_chat_room (room_id) values (?)", roomId);
                String oldInsert = """
                        insert into gomoku_chat_message (room_id, sequence, sender_id, participation_id,
                            client_message_id, author, content, created_at, updated_at)
                        values (?, ?, ?, ?, ?, '관전', '보존할 대화', localtimestamp, localtimestamp)
                        """;
                UUID participation = UUID.randomUUID();
                jdbc.update(oldInsert, roomId, 1, memberId, participation, UUID.randomUUID());
                var oldRows = jdbc.queryForList("select sequence, sender_id, author, content from gomoku_chat_message");

                // When
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("22").load();
                assertThat(upgraded.migrate().migrationsExecuted).isEqualTo(1);

                // Then
                assertThat(jdbc.queryForList("select sequence, sender_id, author, content from gomoku_chat_message"))
                        .isEqualTo(oldRows);
                jdbc.update(oldInsert, roomId, 2, memberId, participation, UUID.randomUUID());
                assertThat(jdbc.queryForList("select sender_role from gomoku_chat_message order by sequence", String.class))
                        .containsExactly("PARTICIPANT", "PARTICIPANT");
                jdbc.update("update gomoku_chat_message set sender_role='SPECTATOR' where sequence=2");
                assertThat(jdbc.queryForList("select author, content from gomoku_chat_message")).hasSize(2);
                upgraded.validate();
                assertThat(upgraded.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("V12는 기존 구독과 구버전 INSERT를 미지원 버전으로 보존하고 기존 스키마 이력을 유지한다.")
    void addWorkerClientVersionAfterV10() throws SQLException {
        // Given
        String schema = "subscription_upgrade_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("10").load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                jdbc.update("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('우주', 8, 'subscription-upgrade', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        """);
                String oldInsert = """
                        insert into push_subscriptions (member_id, endpoint, p256dh, auth, enabled, generation,
                            last_seen_at, created_at, updated_at)
                        select id, ?, 'public-key', 'auth-key', true, 1, localtimestamp, localtimestamp, localtimestamp from member
                        """;
                jdbc.update(oldInsert, "https://fcm.googleapis.com/existing");
                var history = jdbc.queryForList("select * from flyway_schema_history order by installed_rank");
                var oldRows = jdbc.queryForList("select id, member_id, endpoint, generation from push_subscriptions");
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("12").load();
                // When
                int applied = upgraded.migrate().migrationsExecuted;
                jdbc.update(oldInsert, "https://fcm.googleapis.com/old-app-insert");
                // Then
                assertThat(applied).isEqualTo(migrationCountBetween("10", "12"));
                assertThat(jdbc.queryForList("select * from flyway_schema_history where version not in ('11', '12') order by installed_rank"))
                        .isEqualTo(history);
                assertThat(jdbc.queryForList("select id, member_id, endpoint, generation from push_subscriptions where endpoint like '%/existing'"))
                        .isEqualTo(oldRows);
                assertThat(jdbc.queryForList("select client_version from push_subscriptions", Integer.class)).containsExactly(1, 1);
                upgraded.validate();
                assertThat(upgraded.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("V14 이후 마이그레이션은 기존 이미지와 공지, 구버전 INSERT, 스키마 이력을 보존하고 오목 제약을 생성한다.")
    void addSparringAfterV13PreservesGroupImages() throws SQLException {
        // Given
        String schema = "sparring_upgrade_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("13").load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                jdbc.update("""
                        insert into groups (id, name, introduction, status, type, meeting_type, created_at, updated_at)
                        values (1, '이미지 모임', '기존 이미지 보존', 'ACTIVE', 'STUDY', 'ONLINE', localtimestamp, localtimestamp)
                        """);
                long announcementAuthorId = jdbc.queryForObject("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('바다', 8, 'announcement-upgrade', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        returning id
                        """, Long.class);
                jdbc.update("""
                        insert into announcements (group_id, author_member_id, title, content, scope, created_at, updated_at)
                        values (1, ?, '기존 공지', '마이그레이션 뒤에도 유지', 'MEMBERS', localtimestamp, localtimestamp)
                        """, announcementAuthorId);
                var existingAnnouncements = jdbc.queryForList("""
                        select id, group_id, author_member_id, title, content, scope, created_at, updated_at
                        from announcements
                        """);
                String oldUploadInsert = """
                        insert into image_upload (id, file_name, content_type, file_size, image_key, expires_at,
                            status, attached_group_id, created_at, updated_at)
                        values (?, 'photo.png', 'image/png', 100, ?, localtimestamp + interval '1 day',
                            'ATTACHED', 1, localtimestamp, localtimestamp)
                        """;
                String oldReferenceInsert = """
                        insert into image_reference (image_upload_id, reference_type, owner_id, group_id, created_at, updated_at)
                        values (?, 'GROUP_REPRESENTATIVE', 1, 1, localtimestamp, localtimestamp)
                        """;
                UUID existingUpload = UUID.randomUUID();
                jdbc.update(oldUploadInsert, existingUpload, "groups/1/existing.png");
                jdbc.update(oldReferenceInsert, existingUpload);
                var uploads = jdbc.queryForList("select id, image_key, status, attached_group_id from image_upload");
                var references = jdbc.queryForList("select * from image_reference");
                var history = jdbc.queryForList("select * from flyway_schema_history order by installed_rank");
                Flyway throughChatCompatibility = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("20").load();
                assertThat(throughChatCompatibility.migrate().migrationsExecuted).isEqualTo(migrationCountBetween("13", "20"));
                var chatMigration = jdbc.queryForMap("select * from flyway_schema_history where version = '20'");
                assertThat(chatMigration).containsEntry("script", "V20__chat_message_notifications.sql");
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").load();

                // When
                int applied = upgraded.migrate().migrationsExecuted;

                // Then
                assertThat(applied).isEqualTo(migrationCountAfter("20"));
                assertThat(jdbc.queryForList("select script from flyway_schema_history where type in ('SQL', 'JDBC') "
                        + "and success order by installed_rank", String.class))
                        .containsExactlyElementsOf(migrationScripts());
                assertThat(jdbc.queryForList("""
                        select id || ':' || (definition->>'price') from shop_product
                        where available order by id
                        """, String.class)).containsExactly("frame:1800", "sleepy-bear-frame:600");
                assertThat(jdbc.queryForMap("select * from flyway_schema_history where version = '20'"))
                        .isEqualTo(chatMigration);
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '20.1' and success", String.class))
                        .isEqualTo("V20_1__gomoku_game_history.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '24' and success", String.class))
                        .isEqualTo("V24__sparring_post_side_index.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '27' and success", String.class))
                        .isEqualTo("V27__rhythm_harpoon_challenge.sql");
                assertThat(jdbc.queryForList("select id, image_key, status, attached_group_id from image_upload"))
                        .isEqualTo(uploads);
                assertThat(jdbc.queryForList("select * from image_reference")).isEqualTo(references);
                assertThat(jdbc.queryForList("""
                        select id, group_id, author_member_id, title, content, scope, created_at, updated_at
                        from announcements
                        """)).isEqualTo(existingAnnouncements);
                assertThat(historyThrough(jdbc, history)).isEqualTo(history);
                jdbc.update("""
                        insert into announcements (group_id, author_member_id, title, content, scope, created_at, updated_at)
                        values (1, ?, '구버전 공지', '새 컬럼 없이 기록', 'PUBLIC', localtimestamp, localtimestamp)
                        """, announcementAuthorId);
                assertThat(jdbc.queryForObject("select count(*) from announcements where deleted_at is null", Long.class))
                        .isEqualTo(2L);
                UUID oldAppUpload = UUID.randomUUID();
                jdbc.update(oldUploadInsert, oldAppUpload, "groups/1/old-app.png");
                jdbc.update(oldReferenceInsert, oldAppUpload);
                assertThat(jdbc.queryForObject("select count(*) from image_upload where attached_group_id = 1 and attached_sparring_id is null", Long.class))
                        .isEqualTo(2L);
                assertThat(jdbc.queryForObject("select count(*) from image_reference where reference_type = 'GROUP_REPRESENTATIVE' and group_id = 1", Long.class))
                        .isEqualTo(2L);
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '17' and success", String.class))
                        .isEqualTo("V17__gomoku.sql");
                assertThat(jdbc.queryForList("select tablename from pg_tables where schemaname = current_schema()", String.class))
                        .contains("gomoku_room", "gomoku_seat", "gomoku_move", "gomoku_game", "gomoku_posthog_outbox",
                                "rhythm_challenge", "rhythm_challenge_batch");
                long memberId = jdbc.queryForObject("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('오목', 8, 'gomoku-upgrade', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        returning id
                        """, Long.class);
                long roomId = jdbc.queryForObject("""
                        insert into gomoku_room (host_member_id, host_name, visibility, rule, status,
                            host_ready, guest_ready, game_number, black_member_id, board, ply, revision,
                            touched_at, created_at, updated_at)
                        values (?, '오목', 'PUBLIC', 'RENJU', 'WAITING', false, false, 0, 0,
                            repeat('0', 225), 0, 1, localtimestamp, localtimestamp, localtimestamp)
                        returning id
                        """, Long.class, memberId);
                jdbc.update("insert into gomoku_seat (member_id, room_id) values (?, ?)", memberId, roomId);
                assertThatThrownBy(() -> jdbc.update(
                        "insert into gomoku_seat (member_id, room_id) values (?, ?)", memberId, roomId))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.update("update gomoku_room set board = repeat('0', 224) where id = ?", roomId))
                        .isInstanceOf(DataIntegrityViolationException.class);
                String moveInsert = """
                        insert into gomoku_move (room_id, game_number, member_id, ply, x, y, request_id, created_at, updated_at)
                        values (?, 1, ?, ?, 7, 7, ?, localtimestamp, localtimestamp)
                        """;
                UUID requestId = UUID.randomUUID();
                jdbc.update(moveInsert, roomId, memberId, 1, requestId);
                assertThatThrownBy(() -> jdbc.update(moveInsert, roomId, memberId, 2, requestId))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.update(moveInsert, roomId, memberId, 1, UUID.randomUUID()))
                        .isInstanceOf(DataIntegrityViolationException.class);
                upgraded.validate();
                assertThat(upgraded.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("V20은 기존 알림·구독·이력을 보존하고 채팅 사건과 계약 3만 추가로 허용한다.")
    void addChatReadCompatibilityAfterV19PreservesExistingDataAndDefaults() throws SQLException {
        // Given
        String schema = "chat_compatibility_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("19").load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                long memberId = jdbc.queryForObject("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('바다', 8, 'chat-compatibility', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        returning id
                        """, Long.class);
                String notificationInsert = """
                        insert into notifications (member_id, event_key, event_type, payload_version, payload, created_at, updated_at)
                        values (?, ?, ?, 1, '{"groupId":123}'::jsonb, localtimestamp, localtimestamp)
                        """;
                jdbc.update(notificationInsert, memberId, "existing-group", "GROUP_CREATED");
                String oldSubscriptionInsert = """
                        insert into push_subscriptions (member_id, endpoint, p256dh, auth, enabled, generation,
                            last_seen_at, created_at, updated_at)
                        values (?, ?, 'public-key', 'auth-key', true, 1, localtimestamp, localtimestamp, localtimestamp)
                        """;
                jdbc.update(oldSubscriptionInsert, memberId, "https://fcm.googleapis.com/legacy");
                jdbc.update(oldSubscriptionInsert, memberId, "https://fcm.googleapis.com/announcements");
                jdbc.update("update push_subscriptions set client_version = 2 where endpoint like '%/announcements'");
                var history = jdbc.queryForList("select * from flyway_schema_history order by installed_rank");
                var oldNotifications = jdbc.queryForList("select * from notifications order by id");
                var oldSubscriptions = jdbc.queryForList("select * from push_subscriptions order by id");
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("20").load();

                // When
                int applied = upgraded.migrate().migrationsExecuted;

                // Then
                assertThat(applied).isEqualTo(1);
                assertThat(jdbc.queryForList("select * from flyway_schema_history where version <> '20' order by installed_rank"))
                        .isEqualTo(history);
                assertThat(jdbc.queryForList("select * from notifications order by id")).isEqualTo(oldNotifications);
                assertThat(jdbc.queryForList("select * from push_subscriptions order by id")).isEqualTo(oldSubscriptions);
                jdbc.update(oldSubscriptionInsert, memberId, "https://fcm.googleapis.com/old-app");
                assertThat(jdbc.queryForObject("select client_version from push_subscriptions where endpoint like '%/old-app'", Integer.class))
                        .isEqualTo(1);
                jdbc.update("update push_subscriptions set client_version = 3 where endpoint like '%/old-app'");
                jdbc.update(notificationInsert, memberId, "chat-message:123:created", "CHAT_MESSAGE_RECEIVED");
                assertThat(jdbc.queryForObject("select count(*) from notifications where event_type = 'CHAT_MESSAGE_RECEIVED'", Long.class))
                        .isEqualTo(1);
                assertThatThrownBy(() -> jdbc.update("update push_subscriptions set client_version = 4 where endpoint like '%/old-app'"))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.update(notificationInsert, memberId, "unknown", "UNKNOWN_EVENT"))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThat(jdbc.queryForList("select tablename from pg_tables where schemaname = current_schema()", String.class))
                        .doesNotContain("chat_views", "member_activity");
                upgraded.validate();
                assertThat(upgraded.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("V31은 V30의 회원·채팅·알림과 적용 이력을 보존하며 계정별 활성 상태로 전환한다.")
    void replaceChatViewsAfterV30PreservesDurableData() throws SQLException {
        // Given
        String schema = "activity_upgrade_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("30").load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                long memberId = jdbc.queryForObject("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('바다', 8, 'activity-upgrade', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        returning id
                        """, Long.class);
                long groupId = jdbc.queryForObject("""
                        insert into groups (name, introduction, status, type, meeting_type, created_at, updated_at)
                        values ('채팅 보존', '활성 상태 전환', 'ACTIVE', 'STUDY', 'ONLINE', localtimestamp, localtimestamp)
                        returning id
                        """, Long.class);
                jdbc.update("insert into chat_room (group_id, last_sequence) values (?, 1)", groupId);
                long messageId = jdbc.queryForObject("""
                        insert into chat_message (group_id, sequence, sender_id, client_message_id, content, created_at)
                        values (?, 1, ?, ?, '기존 채팅', localtimestamp) returning id
                        """, Long.class, groupId, memberId, UUID.randomUUID());
                jdbc.update("insert into chat_read_state (group_id, member_id, last_read_sequence) values (?, ?, 0)",
                        groupId, memberId);
                jdbc.update("""
                        insert into notifications (member_id, event_key, event_type, payload_version, payload, created_at, updated_at)
                        values (?, ?, 'CHAT_MESSAGE_RECEIVED', 1, jsonb_build_object('groupId', cast(? as bigint)),
                            localtimestamp, localtimestamp)
                        """, memberId, "chat-message:" + messageId + ":created", groupId);
                jdbc.update("""
                        insert into chat_views (member_id, view_id, revision, group_id, expires_at)
                        values (?, ?, 1, ?, localtimestamp + interval '30 seconds')
                        """, memberId, UUID.randomUUID(), groupId);
                var members = jdbc.queryForList("select * from member");
                var groups = jdbc.queryForList("select * from groups");
                var rooms = jdbc.queryForList("select * from chat_room");
                var messages = jdbc.queryForList("select * from chat_message");
                var reads = jdbc.queryForList("select * from chat_read_state");
                var notifications = jdbc.queryForList("select * from notifications");
                var history = jdbc.queryForList("select * from flyway_schema_history order by installed_rank");
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("31").load();

                // When
                int applied = upgraded.migrate().migrationsExecuted;

                // Then
                assertThat(applied).isEqualTo(1);
                assertThat(jdbc.queryForList("select * from member")).isEqualTo(members);
                assertThat(jdbc.queryForList("select * from groups")).isEqualTo(groups);
                assertThat(jdbc.queryForList("select * from chat_room")).isEqualTo(rooms);
                assertThat(jdbc.queryForList("select * from chat_message")).isEqualTo(messages);
                assertThat(jdbc.queryForList("select * from chat_read_state")).isEqualTo(reads);
                assertThat(jdbc.queryForList("select * from notifications")).isEqualTo(notifications);
                assertThat(jdbc.queryForList("select * from flyway_schema_history where version <> '31' order by installed_rank"))
                        .isEqualTo(history);
                assertThat(jdbc.queryForList("select tablename from pg_tables where schemaname = current_schema()", String.class))
                        .contains("member_activity").doesNotContain("chat_views");
                assertThat(jdbc.queryForList("select indexname from pg_indexes where schemaname = current_schema()", String.class))
                        .contains("idx_notifications_chat_room");
                assertThat(jdbc.queryForObject("select count(*) from member_activity", Long.class)).isZero();
                jdbc.update("insert into member_activity (member_id, last_active_at) values (?, localtimestamp)", memberId);
                assertThatThrownBy(() -> jdbc.update(
                        "insert into member_activity (member_id, last_active_at) values (?, localtimestamp)", memberId))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.update(
                        "update member_activity set last_active_at = null where member_id = ?", memberId))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.update(
                        "insert into member_activity (member_id, last_active_at) values (?, localtimestamp)", Long.MAX_VALUE))
                        .isInstanceOf(DataIntegrityViolationException.class);
                long removableMember = jdbc.queryForObject("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('하늘', 8, 'activity-cascade', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        returning id
                        """, Long.class);
                jdbc.update("insert into member_activity (member_id, last_active_at) values (?, localtimestamp)", removableMember);
                jdbc.update("delete from member where id = ?", removableMember);
                assertThat(jdbc.queryForList("select member_id from member_activity", Long.class)).containsExactly(memberId);
                upgraded.validate();
                assertThat(upgraded.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("V32은 활성 상태와 제약·기존 이력을 보존하며 활성 테이블과 인덱스만 UNLOGGED로 전환한다.")
    void makeMemberActivityUnloggedAfterV31PreservesRowsAndConstraints() throws SQLException {
        // Given
        String schema = "unlogged_upgrade_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("31").load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                long memberId = jdbc.queryForObject("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('바다', 8, 'unlogged-upgrade', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        returning id
                        """, Long.class);
                jdbc.update("insert into member_activity (member_id, last_active_at) values (?, localtimestamp)", memberId);
                var members = jdbc.queryForList("select * from member");
                var activity = jdbc.queryForList("select * from member_activity");
                var history = jdbc.queryForList("select * from flyway_schema_history order by installed_rank");
                String durableRelations = """
                        select relname, relpersistence::text from pg_class
                        where relnamespace = current_schema()::regnamespace
                            and relkind in ('r', 'i') and relname not in ('member_activity', 'member_activity_pkey')
                        order by relname
                        """;
                var durablePersistence = jdbc.queryForList(durableRelations);
                assertThat(jdbc.queryForObject("select relpersistence::text from pg_class where oid = 'member_activity'::regclass", String.class))
                        .isEqualTo("p");
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("32").load();

                // When
                int applied = upgraded.migrate().migrationsExecuted;

                // Then
                assertThat(applied).isEqualTo(1);
                assertThat(jdbc.queryForList("select * from member")).isEqualTo(members);
                assertThat(jdbc.queryForList("select * from member_activity")).isEqualTo(activity);
                assertThat(jdbc.queryForList("select * from flyway_schema_history where version <> '32' order by installed_rank"))
                        .isEqualTo(history);
                assertThat(jdbc.queryForList(durableRelations)).isEqualTo(durablePersistence);
                assertThat(jdbc.queryForList("""
                        select relpersistence::text from pg_class
                        where oid in ('member_activity'::regclass, 'member_activity_pkey'::regclass)
                        """, String.class)).containsExactly("u", "u");
                assertThatThrownBy(() -> jdbc.update(
                        "insert into member_activity (member_id, last_active_at) values (?, localtimestamp)", memberId))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.update(
                        "update member_activity set last_active_at = null where member_id = ?", memberId))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.update(
                        "insert into member_activity (member_id, last_active_at) values (?, localtimestamp)", Long.MAX_VALUE))
                        .isInstanceOf(DataIntegrityViolationException.class);
                upgraded.validate();
                assertThat(upgraded.migrate().migrationsExecuted).isZero();
                jdbc.update("delete from member where id = ?", memberId);
                assertThat(jdbc.queryForObject("select count(*) from member_activity", Long.class)).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("V33은 V32까지의 적용 이력을 보존하고 포인트 적립 제약을 만든다.")
    void addsPointRewardConstraintsAfterV32() throws SQLException {
        String schema = "point_constraints_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("32").load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                jdbc.update("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('우주', 8, 'group-reward-upgrade', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        """);
                var history = jdbc.queryForList("select * from flyway_schema_history order by installed_rank");
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("33").load();
                assertThat(upgraded.migrate().migrationsExecuted).isEqualTo(1);
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '33' and success",
                        String.class)).isEqualTo("V33__points.sql");
                assertThat(jdbc.queryForList("""
                        select * from flyway_schema_history where version is distinct from '33' order by installed_rank
                        """)).isEqualTo(history);

                jdbc.update("insert into point_wallet (member_id, balance) select id, 0 from member");
                String pendingInsert = """
                        insert into point_reward (member_id, reason, source_key, scope_key, policy_version, amount,
                            occurred_at, status, next_attempt_at)
                        select member_id, ?, ?, ?, 1, 200, localtimestamp, 'PENDING', localtimestamp from point_wallet
                        """;
                jdbc.update(pendingInsert, "GROUP_CREATED", "group:1", null);
                jdbc.update(pendingInsert, "GROUP_FIRST_MEMBER", "group:1", "once");
                jdbc.update(pendingInsert, "FIRST_GROUP_JOIN", "membership:1", "once");
                assertThat(jdbc.update(pendingInsert, "GROUP_CREATED", "group:2", null)).isEqualTo(1);
                assertThatThrownBy(() -> jdbc.update(pendingInsert, "GROUP_CREATED", "group:2", null))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.update(pendingInsert, "GROUP_FIRST_MEMBER", "group:2", null))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThatThrownBy(() -> jdbc.update(pendingInsert, "FIRST_GROUP_JOIN", "membership:2", null))
                        .isInstanceOf(DataIntegrityViolationException.class);
                assertThat(jdbc.update(pendingInsert, "CHALLENGE_CLEAR", "challenge:1", null)).isEqualTo(1);
                assertThatThrownBy(() -> jdbc.update(pendingInsert, "invalid-reason", "challenge:2", null))
                        .isInstanceOf(DataIntegrityViolationException.class);
                upgraded.validate();
                assertThat(upgraded.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("애플리케이션은 V1으로 스키마와 세션 테이블을 만들고 재기동 시 다시 적용하지 않는다.")
    void applicationMigratesBaselineOnlyOnce() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);

        // When
        int appliedMigrations = flyway.migrate().migrationsExecuted;

        // Then
        assertThat(appliedMigrations).isZero();
        assertThat(jdbc.queryForObject("""
                select type from flyway_schema_history where version = '1' and success
                """, String.class)).isEqualTo("SQL");
        assertThat(jdbc.queryForList("select tablename from pg_tables where schemaname = current_schema()", String.class))
                .contains("spring_session", "spring_session_attributes", "group_event", "group_recurring_series",
                        "invitation", "invitation_acceptance", "group_space", "group_music");
        assertThat(jdbc.queryForList("select indexname from pg_indexes where schemaname = current_schema()", String.class))
                .contains("uk_member_coach_name", "idx_notifications_inbox", "uk_group_recurring_current_group",
                        "uk_group_event_recurring_occurrence", "idx_activity_post_date_id",
                        "idx_invitation_group_created", "idx_invitation_target_created", "idx_invitation_acceptance_member");
        assertThat(jdbc.queryForObject("""
                select indexdef from pg_indexes
                where schemaname = current_schema() and indexname = 'idx_sparring_post_topic_side_id'
                """, String.class)).endsWith("USING btree (topic_id, side, id)");
        assertThat(jdbc.queryForList("""
                select conname from pg_constraint where connamespace = current_schema()::regnamespace
                """, String.class)).contains("ck_member_profile_fields", "ck_notifications_payload",
                        "ck_notifications_event_type", "ck_group_event_recurring_reference",
                        "ck_registration_approval_origin", "ck_invitation_type", "ck_invitation_status");
    }

    @Test
    @DisplayName("Flyway는 활동 기록 댓글과 반응 테이블, 인덱스와 하트 전용 제약을 생성한다.")
    void applicationMigratesActivityPostInteractions() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);

        // When
        int appliedMigrations = flyway.migrate().migrationsExecuted;

        // Then
        assertThat(appliedMigrations).isZero();
        assertThat(jdbc.queryForObject("""
                select type from flyway_schema_history where version = '2' and success
                """, String.class)).isEqualTo("SQL");
        assertThat(jdbc.queryForList("select tablename from pg_tables where schemaname = current_schema()", String.class))
                .contains("activity_post_comment", "activity_post_reaction", "activity_post_comment_reaction");
        assertThat(jdbc.queryForList("select indexname from pg_indexes where schemaname = current_schema()", String.class))
                .contains("idx_activity_post_comment_post_created_id", "uk_activity_post_reaction_post_member_emoji",
                        "uk_activity_post_comment_reaction_comment_member_emoji");
        assertThat(jdbc.queryForObject("""
                select type from flyway_schema_history where version = '3' and success
                """, String.class)).isEqualTo("SQL");
        assertThat(jdbc.queryForList("""
                select conname from pg_constraint where connamespace = current_schema()::regnamespace
                """, String.class)).contains("ck_activity_post_reaction_emoji",
                        "ck_activity_post_comment_reaction_emoji");
    }

    @Test
    @DisplayName("Flyway는 기존 알림 사건 종류를 유지한 채 활동 기록 댓글과 좋아요 알림을 허용한다.")
    void applicationMigratesActivityPostCommentNotificationType() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);

        // When
        int appliedMigrations = flyway.migrate().migrationsExecuted;

        // Then
        assertThat(appliedMigrations).isZero();
        assertThat(jdbc.queryForObject("""
                select type from flyway_schema_history where version = '6' and success
                """, String.class)).isEqualTo("SQL");
        assertThat(jdbc.queryForObject("""
                select pg_get_constraintdef(oid) from pg_constraint
                where conname = 'ck_notifications_event_type' and connamespace = current_schema()::regnamespace
                """, String.class)).contains("GROUP_CREATED", "REGISTRATION_SUBMITTED", "PARTICIPANT_JOINED",
                "REGISTRATION_APPROVED", "REGISTRATION_REJECTED", "REGISTRATION_SYSTEM_REJECTED", "INVITATION_RECEIVED",
                "ACTIVITY_POST_COMMENTED", "ACTIVITY_POST_REACTED");
    }

    @Test
    @DisplayName("Flyway는 인프라가 관리하는 SQL 통계 확장을 설치하지 않는다.")
    void applicationDoesNotInstallQueryStatistics() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);

        // When
        int appliedMigrations = flyway.migrate().migrationsExecuted;

        // Then
        assertThat(appliedMigrations).isZero();
        assertThat(jdbc.queryForObject("""
                select count(*) from pg_extension
                where extname = 'pg_stat_statements' and extnamespace = 'public'::regnamespace
                """, Integer.class)).isZero();
        assertThat(jdbc.queryForObject("""
                select count(*) from flyway_schema_history where version = '5'
                """, Integer.class)).isZero();
    }

    @Test
    @DisplayName("실제 운영 스키마처럼 허용되지 않은 회원 과정은 DB에서 거절한다.")
    void rejectMemberCourseOutsideLiveSchemaValues() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);

        // When / Then
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                values ('우주', 8, 'invalid-course', 'CREW', 'INVALID', localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("Flyway는 부트캠프와 현직자 회원의 소속 정보를 저장하고 기존 크루, 코치 저장 방식은 그대로 허용한다.")
    void applicationMigratesMemberAffiliation() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);

        // When
        jdbc.update("""
                insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                values ('우주', 8, 'legacy-crew', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                """);
        jdbc.update("""
                insert into member (crew_name, github_id, member_type, created_at, updated_at)
                values ('코치', 'legacy-coach', 'COACH', localtimestamp, localtimestamp)
                """);
        jdbc.update("""
                insert into member (crew_name, github_id, member_type, bootcamp_name, bootcamp_status,
                                    bootcamp_cohort, field, created_at, updated_at)
                values ('도담', 'bootcamp-member', 'BOOTCAMP', 'SSAFY', 'IN_PROGRESS', '12기', 'BACKEND',
                        localtimestamp, localtimestamp)
                """);
        jdbc.update("""
                insert into member (crew_name, github_id, member_type, field, career, company_name,
                                    company_visible, created_at, updated_at)
                values ('하나', 'professional-member', 'PROFESSIONAL', 'FRONTEND', 'YEARS_1_3', '자리하나', true,
                        localtimestamp, localtimestamp)
                """);

        // Then
        assertThat(jdbc.queryForObject("select count(*) from member", Integer.class)).isEqualTo(4);
        assertThat(jdbc.queryForList("select indexname from pg_indexes where schemaname = current_schema()", String.class))
                .contains("uk_member_coach_name", "uk_member_non_crew_name");
    }

    @Test
    @DisplayName("회원 유형별 소속 정보가 맞지 않으면 DB에서 거절한다.")
    void rejectMemberAffiliationOutsideMemberType() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);

        // When / Then
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, generation, github_id, member_type, course, bootcamp_name,
                                    created_at, updated_at)
                values ('우주', 8, 'crew-with-bootcamp', 'CREW', 'BACKEND', 'SSAFY', localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, github_id, member_type, bootcamp_name, bootcamp_status,
                                    created_at, updated_at)
                values ('도담', 'bootcamp-without-field', 'BOOTCAMP', 'SSAFY', 'COMPLETED',
                        localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, github_id, member_type, field, career, company_name,
                                    created_at, updated_at)
                values ('하나', 'company-without-visibility', 'PROFESSIONAL', 'DESIGN', 'UNDER_1', '자리하나',
                        localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, github_id, member_type, field, career, created_at, updated_at)
                values ('하나', 'invalid-career', 'PROFESSIONAL', 'DESIGN', 'INVALID', localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("코치, 부트캠프, 현직자 회원끼리는 같은 닉네임을 DB에서 거절한다.")
    void rejectDuplicatedNonCrewName() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.update("""
                insert into member (crew_name, github_id, member_type, created_at, updated_at)
                values ('도담', 'coach-member', 'COACH', localtimestamp, localtimestamp)
                """);

        // When / Then
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, github_id, member_type, field, career, created_at, updated_at)
                values ('도담', 'duplicated-professional', 'PROFESSIONAL', 'BACKEND', 'UNDER_1',
                        localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("크루 명단은 GitHub 숫자 id마다 한 줄이고 양수 기수와 실제 과정만 받는다.")
    void crewRosterAcceptsOneRowPerGithubIdWithValidProfile() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.update("insert into crew_roster (github_id, generation, course) values ('54736876', 8, 'BACKEND')");

        // When / Then
        assertThat(jdbc.queryForObject("select count(*) from crew_roster", Integer.class)).isEqualTo(1);
        assertThatThrownBy(() -> jdbc.update(
                "insert into crew_roster (github_id, generation, course) values ('54736876', 7, 'FRONTEND')"
        )).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update(
                "insert into crew_roster (github_id, generation, course) values ('1', 0, 'BACKEND')"
        )).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update(
                "insert into crew_roster (github_id, generation, course) values ('2', 8, 'DEVOPS')"
        )).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("Flyway는 기본 멤버를 기수, 과정, 소속 정보 없이 저장하고 다른 정보가 섞이면 거절한다.")
    void applicationMigratesBasicMember() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);

        // When
        jdbc.update("""
                insert into member (crew_name, github_id, member_type, created_at, updated_at)
                values ('도담', 'basic-member', 'MEMBER', localtimestamp, localtimestamp)
                """);

        // Then
        assertThat(jdbc.queryForObject("select count(*) from member where member_type = 'MEMBER'", Integer.class))
                .isEqualTo(1);
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                values ('우주', 8, 'basic-with-generation', 'MEMBER', 'BACKEND', localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, github_id, member_type, field, created_at, updated_at)
                values ('하나', 'basic-with-field', 'MEMBER', 'BACKEND', localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, github_id, member_type, bootcamp_name, bootcamp_status,
                                    created_at, updated_at)
                values ('바다', 'basic-with-bootcamp', 'MEMBER', 'SSAFY', 'COMPLETED', localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("기본 멤버는 코치나 다른 기본 멤버와 같은 닉네임을 DB에서 거절한다.")
    void rejectDuplicatedBasicMemberName() {
        // Given
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.update("""
                insert into member (crew_name, github_id, member_type, created_at, updated_at)
                values ('도담', 'coach-member', 'COACH', localtimestamp, localtimestamp)
                """);
        jdbc.update("""
                insert into member (crew_name, github_id, member_type, created_at, updated_at)
                values ('하나', 'basic-member', 'MEMBER', localtimestamp, localtimestamp)
                """);

        // When / Then
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, github_id, member_type, created_at, updated_at)
                values ('도담', 'duplicated-coach-name', 'MEMBER', localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("""
                insert into member (crew_name, github_id, member_type, created_at, updated_at)
                values ('하나', 'duplicated-basic-name', 'MEMBER', localtimestamp, localtimestamp)
                """)).isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("V29는 부트캠프 회원과 현직자를 소속 정보 없는 기본 멤버로 옮기고 크루, 코치는 그대로 둔다.")
    void moveAffiliationMembersToBasicMembers() throws SQLException {
        // Given
        String schema = "basic_member_move_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("28").load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                jdbc.update("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('우주', 8, 'crew-member', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        """);
                jdbc.update("""
                        insert into member (crew_name, github_id, member_type, created_at, updated_at)
                        values ('코치', 'coach-member', 'COACH', localtimestamp, localtimestamp)
                        """);
                jdbc.update("""
                        insert into member (crew_name, github_id, member_type, bootcamp_name, bootcamp_status,
                                            bootcamp_cohort, field, created_at, updated_at)
                        values ('도담', 'bootcamp-member', 'BOOTCAMP', 'SSAFY', 'IN_PROGRESS', '12기', 'BACKEND',
                                localtimestamp, localtimestamp)
                        """);
                jdbc.update("""
                        insert into member (crew_name, github_id, member_type, field, career, company_name,
                                            company_visible, created_at, updated_at)
                        values ('하나', 'professional-member', 'PROFESSIONAL', 'FRONTEND', 'YEARS_1_3', '자리하나', true,
                                localtimestamp, localtimestamp)
                        """);
                var unchanged = jdbc.queryForList("select * from member where member_type in ('CREW', 'COACH') order by id");
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("29").load();

                // When
                int applied = upgraded.migrate().migrationsExecuted;

                // Then
                assertThat(applied).isEqualTo(1);
                assertThat(jdbc.queryForList("select * from member where member_type in ('CREW', 'COACH') order by id"))
                        .isEqualTo(unchanged);
                assertThat(jdbc.queryForList("""
                        select github_id, crew_name, member_type, bootcamp_name, bootcamp_status, bootcamp_cohort,
                               field, career, company_name, company_visible
                        from member where github_id in ('bootcamp-member', 'professional-member') order by github_id
                        """)).allSatisfy(row -> {
                    assertThat(row.get("member_type")).isEqualTo("MEMBER");
                    assertThat(row).extractingByKeys("bootcamp_name", "bootcamp_status", "bootcamp_cohort", "field",
                            "career", "company_name", "company_visible").containsOnlyNulls();
                }).extracting(row -> row.get("crew_name")).containsExactly("도담", "하나");
                jdbc.update("""
                        insert into member (crew_name, github_id, member_type, bootcamp_name, bootcamp_status, field,
                                            created_at, updated_at)
                        values ('바다', 'old-app-bootcamp', 'BOOTCAMP', 'SSAFY', 'COMPLETED', 'BACKEND',
                                localtimestamp, localtimestamp)
                        """);
                assertThat(jdbc.queryForObject("select count(*) from member where member_type = 'BOOTCAMP'", Integer.class))
                        .isEqualTo(1);
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("기존 스키마는 V1을 baseline으로 등록하고 후속 migration을 적용해도 데이터를 보존한다.")
    void existingSchemaSkipsV1AndPreservesData() throws SQLException {
        // Given
        String schema = "baseline_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                new ResourceDatabasePopulator(new ClassPathResource("db/migration/V1__baseline.sql")).execute(isolated);
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                jdbc.update("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('우주', 8, 'baseline-member', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        """);
                jdbc.update("""
                        insert into spring_session (primary_id, session_id, creation_time, last_access_time,
                            max_inactive_interval, expiry_time, principal_name)
                        values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002',
                            0, 0, 1800, 9999999999999, 'baseline-member')
                        """);
                Flyway existing = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration", "classpath:db/baseline-test")
                        .baselineOnMigrate(true).baselineVersion("1").load();

                // When
                int appliedMigrations = existing.migrate().migrationsExecuted;

                // Then
                // V1은 baseline으로 등록하고, db/baseline-test의 표식 마이그레이션 1개가 함께 적용된다.
                assertThat(appliedMigrations).isEqualTo(migrationCountAfter("1") + 1);
                assertThat(jdbc.queryForObject("select type from flyway_schema_history where version = '1'", String.class))
                        .isEqualTo("BASELINE");
                assertThat(jdbc.queryForObject("select type from flyway_schema_history where version = '2'", String.class))
                        .isEqualTo("SQL");
                assertThat(jdbc.queryForObject("select type from flyway_schema_history where version = '3'", String.class))
                        .isEqualTo("SQL");
                assertThat(jdbc.queryForObject("select type from flyway_schema_history where version = '4'", String.class))
                        .isEqualTo("SQL");
                assertThat(jdbc.queryForObject("select type from flyway_schema_history where version = '6'", String.class))
                        .isEqualTo("SQL");
                assertThat(jdbc.queryForObject("select type from flyway_schema_history where version = '7'", String.class))
                        .isEqualTo("SQL");
                assertThat(jdbc.queryForList("select tablename from pg_tables where schemaname = current_schema()", String.class))
                        .contains("chat_room", "chat_message", "chat_read_state", "announcements",
                                "proposal", "proposal_interest", "proposal_comment");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '8'", String.class))
                        .isEqualTo("V8__group_chat.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '12'", String.class))
                        .isEqualTo("V12__push_subscription_client_version.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '13'", String.class))
                        .isEqualTo("V13__group_announcements.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '10'", String.class))
                        .isEqualTo("V10__meeting_proposal.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '11'", String.class))
                        .isEqualTo("V11__member_affiliation.sql");
                assertThat(jdbc.queryForObject("select type from flyway_schema_history where version = '999999'", String.class))
                        .isEqualTo("SQL");
                assertThat(jdbc.queryForList("select tablename from pg_tables where schemaname = current_schema()", String.class))
                        .contains("activity_post_comment", "activity_post_reaction", "activity_post_comment_reaction",
                                "worker_authority", "announcements");
                assertThat(jdbc.queryForList("select tablename from pg_tables where schemaname = current_schema()", String.class))
                        .contains("image_reference", "image_deletion_task", "image_promotion_task");
                assertThat(jdbc.queryForObject("select github_id from member", String.class)).isEqualTo("baseline-member");
                assertThat(jdbc.queryForObject("select principal_name from spring_session", String.class))
                        .isEqualTo("baseline-member");
                assertThat(jdbc.queryForObject("select count(*) from baseline_test_marker", Long.class)).isZero();
                assertThat(existing.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("기존 V6 DB에 worker 테이블을 추가해도 회원 데이터와 기존 마이그레이션 이력을 보존한다.")
    void addWorkerAuthorityAfterExistingDevMigrations() throws SQLException {
        // Given
        String schema = "worker_upgrade_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").target("6").load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                jdbc.update("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('우주', 8, 'worker-upgrade-member', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        """);
                var history = jdbc.queryForList("select * from flyway_schema_history order by installed_rank");
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").load();

                // When
                int appliedMigrations = upgraded.migrate().migrationsExecuted;

                // Then
                assertThat(appliedMigrations).isEqualTo(migrationCountAfter("6"));
                assertThat(historyThrough(jdbc, history)).isEqualTo(history);
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '4'", String.class))
                        .isEqualTo("V4__image_lifecycle.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '7'", String.class))
                        .isEqualTo("V7__worker_authority.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '8'", String.class))
                        .isEqualTo("V8__group_chat.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '12'", String.class))
                        .isEqualTo("V12__push_subscription_client_version.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '13'", String.class))
                        .isEqualTo("V13__group_announcements.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '10'", String.class))
                        .isEqualTo("V10__meeting_proposal.sql");
                assertThat(jdbc.queryForObject("select count(*) from worker_authority", Long.class)).isZero();
                assertThat(jdbc.queryForObject("select github_id from member", String.class))
                        .isEqualTo("worker-upgrade-member");
                assertThat(upgraded.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("이미 V10을 적용한 DB에 공지를 추가해도 기존 제안 데이터와 이력을 보존한다.")
    void addAnnouncementsAfterExistingV10(@TempDir Path previousMigrations) throws SQLException, IOException {
        // Given
        for (String file : new String[]{"V1__baseline.sql", "V2__activity_post_comment_reaction.sql",
                "V3__activity_post_reaction_heart_only.sql", "V4__image_lifecycle.sql",
                "V6__activity_post_interaction_notification.sql", "V7__worker_authority.sql",
                "V8__group_chat.sql", "V10__meeting_proposal.sql"}) {
            try (var input = new ClassPathResource("db/migration/" + file).getInputStream()) {
                Files.copy(input, previousMigrations.resolve(file));
            }
        }
        String schema = "announcement_upgrade_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("filesystem:" + previousMigrations).load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                jdbc.update("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('우주', 8, 'announcement-upgrade-member', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        """);
                jdbc.update("""
                        insert into proposal (author_member_id, category, title, content, mood_options, created_at, updated_at)
                        select id, 'STUDY', '기존 제안', '보존할 본문', '', localtimestamp, localtimestamp from member
                        """);
                var history = jdbc.queryForList("select * from flyway_schema_history order by installed_rank");
                var proposals = jdbc.queryForList("select * from proposal");
                Flyway upgraded = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").load();
                assertThat(upgraded.getConfiguration().isOutOfOrder()).isFalse();

                // When
                int appliedMigrations = upgraded.migrate().migrationsExecuted;

                // Then
                assertThat(appliedMigrations).isEqualTo(migrationCountAfter("10"));
                assertThat(historyThrough(jdbc, history)).isEqualTo(history);
                assertThat(jdbc.queryForList("select * from proposal")).isEqualTo(proposals);
                assertThat(jdbc.queryForList("select tablename from pg_tables where schemaname = current_schema()", String.class))
                        .contains("announcements", "proposal", "proposal_interest", "proposal_comment");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '12'", String.class))
                        .isEqualTo("V12__push_subscription_client_version.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '13'", String.class))
                        .isEqualTo("V13__group_announcements.sql");
                upgraded.validate();
                assertThat(upgraded.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("촬영용 DB의 공지 V9 이력을 정정해도 공지 데이터와 체크섬을 보존한다.")
    void reconcilePreviewAnnouncementV9WithoutLosingData(@TempDir Path previousMigrations) throws SQLException, IOException {
        // Given
        for (String file : new String[]{"V1__baseline.sql", "V2__activity_post_comment_reaction.sql",
                "V3__activity_post_reaction_heart_only.sql", "V4__image_lifecycle.sql",
                "V6__activity_post_interaction_notification.sql", "V7__worker_authority.sql",
                "V8__group_chat.sql", "V10__meeting_proposal.sql", "V13__group_announcements.sql"}) {
            try (var input = new ClassPathResource("db/migration/" + file).getInputStream()) {
                Files.copy(input, previousMigrations.resolve(file.replace("V13__", "V9__")));
            }
        }
        String schema = "announcement_reconcile_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("filesystem:" + previousMigrations).load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                jdbc.update("""
                        insert into member (crew_name, generation, github_id, member_type, course, created_at, updated_at)
                        values ('우주', 8, 'announcement-reconcile-member', 'CREW', 'BACKEND', localtimestamp, localtimestamp)
                        """);
                jdbc.update("""
                        insert into groups (name, introduction, type, status, meeting_type, created_at, updated_at)
                        values ('보존할 모임', '공지 이력 정정 검증', 'STUDY', 'ACTIVE', 'ONLINE', localtimestamp, localtimestamp)
                        """);
                jdbc.update("""
                        insert into announcements (group_id, author_member_id, title, content, scope, created_at, updated_at)
                        select g.id, m.id, '기존 공지', '보존할 본문', 'MEMBERS', localtimestamp, localtimestamp
                        from groups g cross join member m
                        """);
                // 촬영 DB의 V9 리소스를 유지하고 회원 소속 V11과 구독 지원 V12를 추가한다.
                ClassPathResource memberAffiliation = new ClassPathResource("db/migration/V11__member_affiliation.sql");
                if (memberAffiliation.exists()) {
                    try (var input = memberAffiliation.getInputStream()) {
                        Files.copy(input, previousMigrations.resolve("V11__member_affiliation.sql"));
                    }
                }
                try (var input = new ClassPathResource("db/migration/V12__push_subscription_client_version.sql").getInputStream()) {
                    Files.copy(input, previousMigrations.resolve("V12__push_subscription_client_version.sql"));
                }
                assertThat(Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("filesystem:" + previousMigrations).load().migrate().migrationsExecuted)
                        .isEqualTo(migrationCountBetween("10", "12"));
                var announcements = jdbc.queryForList("""
                        select id, group_id, author_member_id, title, content, scope, created_at, updated_at
                        from announcements
                        """);
                var history = jdbc.queryForList("select * from flyway_schema_history where version <> '9' order by installed_rank");

                // When
                int corrected = jdbc.update("""
                        update flyway_schema_history set version = '13', script = 'V13__group_announcements.sql'
                        where version = '9' and script = 'V9__group_announcements.sql'
                          and description = 'group announcements' and type = 'SQL'
                          and checksum = -1253084773 and success
                        """);
                Flyway normal = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").load();

                // Then
                assertThat(corrected).isEqualTo(1);
                assertThat(normal.getConfiguration().isOutOfOrder()).isFalse();
                assertThat(normal.migrate().migrationsExecuted).isEqualTo(migrationCountAfter("13"));
                normal.validate();
                assertThat(normal.migrate().migrationsExecuted).isZero();
                assertThat(jdbc.queryForList("""
                        select id, group_id, author_member_id, title, content, scope, created_at, updated_at
                        from announcements
                        """)).isEqualTo(announcements);
                assertThat(historyThrough(jdbc, history)).filteredOn(row -> !"13".equals(row.get("version")))
                        .isEqualTo(history);
                assertThat(jdbc.queryForObject("select checksum from flyway_schema_history where version = '13'", Integer.class))
                        .isEqualTo(-1253084773);
                jdbc.update("""
                        insert into announcements (group_id, author_member_id, title, content, scope, created_at, updated_at)
                        select group_id, author_member_id, '구버전 공지', content, scope, created_at, updated_at from announcements
                        """);
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("시험 DB에 잘못 사용한 worker V4 번호를 정정해도 테이블을 재생성하거나 데이터를 잃지 않는다.")
    void reconcileRehearsalWorkerVersionWithoutRecreatingTable(@TempDir Path legacy) throws SQLException, IOException {
        // Given
        for (String file : new String[]{"V1__baseline.sql", "V2__activity_post_comment_reaction.sql",
                "V3__activity_post_reaction_heart_only.sql", "V7__worker_authority.sql"}) {
            try (var input = new ClassPathResource("db/migration/" + file).getInputStream()) {
                Files.copy(input, legacy.resolve(file.replace("V7__", "V4__")));
            }
        }
        String schema = "worker_reconcile_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate administrative = new JdbcTemplate(dataSource);
        administrative.execute("create schema " + schema);
        try (Connection connection = dataSource.getConnection()) {
            String originalSchema = connection.getSchema();
            try {
                connection.setSchema(schema);
                SingleConnectionDataSource isolated = new SingleConnectionDataSource(connection, true);
                Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("filesystem:" + legacy).load().migrate();
                JdbcTemplate jdbc = new JdbcTemplate(isolated);
                jdbc.update("insert into worker_authority(environment) values ('migration-test')");
                var worker = jdbc.queryForList("select * from worker_authority");

                // When
                int corrected = jdbc.update("""
                        update flyway_schema_history set version = '7', script = 'V7__worker_authority.sql'
                        where version = '4' and script = 'V4__worker_authority.sql'
                          and description = 'worker authority' and type = 'SQL'
                          and checksum = 1532855250 and success
                        """);
                int appliedMigrations = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").outOfOrder(true).load().migrate().migrationsExecuted;

                // Then
                assertThat(corrected).isEqualTo(1);
                // V1~V3과 V4 번호로 적용했던 V7을 뺀 나머지가 적용된다.
                assertThat(appliedMigrations).isEqualTo(migrationCountAfter("3") - 1);
                assertThat(jdbc.queryForList("select * from worker_authority")).isEqualTo(worker);
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '4'", String.class))
                        .isEqualTo("V4__image_lifecycle.sql");
                assertThat(jdbc.queryForObject("select checksum from flyway_schema_history where version = '7'", Integer.class))
                        .isEqualTo(1532855250);
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '8'", String.class))
                        .isEqualTo("V8__group_chat.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '12'", String.class))
                        .isEqualTo("V12__push_subscription_client_version.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '13'", String.class))
                        .isEqualTo("V13__group_announcements.sql");
                assertThat(jdbc.queryForObject("select script from flyway_schema_history where version = '10'", String.class))
                        .isEqualTo("V10__meeting_proposal.sql");
                Flyway normal = Flyway.configure().dataSource(isolated).schemas(schema)
                        .locations("classpath:db/migration").load();
                normal.validate();
                assertThat(normal.migrate().migrationsExecuted).isZero();
            } finally {
                connection.setSchema(originalSchema);
            }
        } finally {
            administrative.execute("drop schema " + schema + " cascade");
        }
    }

    @Test
    @DisplayName("baseline을 명시적으로 켜지 않으면 이력이 없는 기존 스키마를 자동 등록하지 않는다.")
    void nonEmptySchemaRequiresExplicitBaseline() {
        // Given
        String schema = "unmanaged_" + UUID.randomUUID().toString().replace("-", "");
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        jdbc.execute("create schema " + schema);
        try {
            jdbc.execute("create table " + schema + ".existing_data (id bigint primary key)");
            Flyway unmanaged = Flyway.configure().dataSource(dataSource).schemas(schema)
                    .locations("classpath:db/migration").baselineOnMigrate(false).load();

            // When / Then
            assertThatThrownBy(unmanaged::migrate).isInstanceOf(FlywayException.class)
                    .hasMessageContaining("non-empty");
        } finally {
            jdbc.execute("drop schema " + schema + " cascade");
        }
    }
}

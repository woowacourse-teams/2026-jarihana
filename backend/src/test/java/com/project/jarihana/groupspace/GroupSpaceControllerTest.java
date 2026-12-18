package com.project.jarihana.groupspace;

import static io.restassured.RestAssured.given;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.emptyOrNullString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItems;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static com.project.jarihana.support.TestSupportConfig.FIXED_NOW;

import com.project.jarihana.auth.config.AuthCookieProperties;
import com.project.jarihana.auth.token.AccessTokenProvider;
import com.project.jarihana.group.domain.Group;
import com.project.jarihana.group.domain.RecurringGroupSchedule;
import com.project.jarihana.group.domain.SessionGroupSchedule;
import com.project.jarihana.group.query.repository.GroupJpaRepository;
import com.project.jarihana.group.query.repository.GroupMemberJpaRepository;
import com.project.jarihana.groupmember.domain.GroupMember;
import com.project.jarihana.member.command.repository.MemberRepository;
import com.project.jarihana.member.domain.Course;
import com.project.jarihana.member.domain.Member;
import com.project.jarihana.support.IntegrationTestSupport;
import io.restassured.specification.RequestSpecification;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.Set;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

@TestPropertySource(properties = "jarihana.group-space.store-fixed-seats=false")
class GroupSpaceControllerTest extends IntegrationTestSupport {
    static final String ROOM = """
            {"version":8,"name":"우리 아지트","template":"boardgame","theme":"wood",
            "avatarColor":"#536bd6","accentColor":"#536bd6","matColor":"#7b9b6d",
            "food":"pizza","coverPhoto":"","notice":"이번 주 모임",
            "atmosphere":{"backgroundColor":"#dbc9df","backgroundStyle":"gradient","ambient":70,
            "sunlight":80,"warmth":65,"sunAngle":120,"lamps":90,"shadowSoftness":60,
            "shadows":true,"wallColor":"","floorColor":""},
            "items":[{"id":"table-1","kind":"gameTable","x":0,"z":0,"rotation":0,"level":0}]}
            """;
    @Autowired MemberRepository members;
    @Autowired GroupJpaRepository groups;
    @Autowired GroupMemberJpaRepository memberships;
    @Autowired AccessTokenProvider tokens;
    @Autowired AuthCookieProperties cookies;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapper;
    private Member leader;
    private Member member;
    private Member outsider;
    private Group group;
    private String csrf;

    @BeforeEach
    void fixtures() {
        leader = members.save(Member.create("리더", 8, "space-leader", Course.BACKEND));
        member = members.save(Member.create("멤버", 8, "space-member", Course.BACKEND));
        outsider = members.save(Member.create("외부", 8, "space-outsider", Course.BACKEND));
        group = groups.save(Group.createStudy("공간 모임", "함께 꾸며요", null, null,
                RecurringGroupSchedule.of(Set.of(DayOfWeek.MONDAY), LocalTime.of(19, 0), LocalTime.of(21, 0)), FIXED_NOW));
        memberships.save(GroupMember.createLeader(group, leader, FIXED_NOW));
        memberships.save(GroupMember.createMember(group, member, FIXED_NOW));
        csrf = given().get("/groups?size=1").cookie("XSRF-TOKEN");
    }

    @Test
    @DisplayName("기본 설정에서 아지트 입장 토큰을 발급한다")
    void issuesRealtimeJoinTokenByDefault() {
        // Given / When / Then
        request(leader).post(path() + "/join-token").then().statusCode(200)
                .body("data.token", not(emptyOrNullString()));
    }

    @Test
    @DisplayName("공개 가구 카탈로그는 재시작 없이 좌석과 소품 규칙 변경을 제공하고 저장된 아지트를 유지한다")
    void servesUpdatedFurnitureInteractionsWithoutChangingTheSavedRoom() {
        // Given
        save(leader, ROOM, 0).then().statusCode(200);
        given().get("/group-spaces/furniture-catalog").then().statusCode(200)
                .header("Cache-Control", equalTo("no-store"))
                .body("data.interactionCatalogVersion", equalTo(1))
                .body("data.items.findAll { it.interaction?.capabilities?.contains('screenShare') }.kind",
                        equalTo(List.of("projectScreen")))
                .body("data.items.find { it.kind == 'sofa' }.interaction.seatCount", equalTo(3))
                .body("data.items.find { it.kind == 'cafeCabinet' }.interaction.surface.slots", equalTo(1))
                .body("data.items.find { it.kind == 'cafeCabinet' }.interaction.storage.capacity", equalTo(8))
                .body("data.items.find { it.kind == 'cafeCabinet' }.interaction.storage.kinds", hasItems("cup", "tea", "cookie"))
                .body("data.items.find { it.kind == 'cafeCabinet' }.interaction.producer.durationMs", equalTo(4000))
                .body("data.items.find { it.kind == 'room-general-light-switch' }.placeable", equalTo(false))
                .body("data.items.find { it.kind == 'room-general-light-switch' }.interaction.capabilities",
                        hasItems("switchable"));

        try {
            // When / Then
            for (int seatCount : List.of(2, 1, 2)) {
                jdbc.update("""
                        UPDATE space_furniture_catalog
                        SET definition = jsonb_set(definition, '{interaction,seatCount}', to_jsonb(?::integer))
                        WHERE kind = 'sofa'
                        """, seatCount);
                given().get("/group-spaces/furniture-catalog").then().statusCode(200)
                        .body("data.items.find { it.kind == 'sofa' }.interaction.seatCount", equalTo(seatCount))
                        .body("data.items.find { it.kind == 'sofa' }.width", equalTo(2.8f));
            }
            String saved = request(leader).get(path()).then().statusCode(200)
                    .body("data.revision", equalTo(1)).extract().asString();
            assertThat(mapper.readTree(saved).path("data").path("room")).isEqualTo(mapper.readTree(ROOM));
            assertThatThrownBy(() -> jdbc.update("""
                    UPDATE space_furniture_catalog
                    SET definition = jsonb_set(definition, '{interaction,seatCount}', '2.5') WHERE kind = 'sofa'
                    """)).isInstanceOf(DataAccessException.class);
            assertThatThrownBy(() -> jdbc.update("""
                    UPDATE space_furniture_catalog
                    SET definition = jsonb_set(definition, '{interaction,seatCount}', '4') WHERE kind = 'sofa'
                    """)).isInstanceOf(DataAccessException.class).hasMessageContaining("space_furniture_interaction_shape");
            assertThatThrownBy(() -> jdbc.update("""
                    UPDATE space_furniture_catalog
                    SET definition = jsonb_set(definition, '{interaction,surface,slots}', '2') WHERE kind = 'cafeCabinet'
                    """)).isInstanceOf(DataAccessException.class).hasMessageContaining("space_furniture_interaction_shape");
            assertThatThrownBy(() -> jdbc.update("""
                    UPDATE space_furniture_catalog
                    SET definition = jsonb_set(definition, '{width}', '2') WHERE kind = 'sofa'
                    """)).isInstanceOf(DataAccessException.class);
        } finally {
            jdbc.update("""
                    UPDATE space_furniture_catalog
                    SET definition = jsonb_set(definition, '{interaction,seatCount}', '3') WHERE kind = 'sofa'
                    """);
        }
    }

    @Test
    @DisplayName("공개 카탈로그는 현재 휴대 소품 규칙과 그 소품을 사용하는 가구를 함께 내려준다")
    void servesUpdatedPortableItemCatalog() {
        given().get("/group-spaces/furniture-catalog").then().statusCode(200)
                .header("Cache-Control", equalTo("no-store"))
                .body("data.portableCatalogVersion", equalTo(1))
                .body("data.portableItems.size()", equalTo(7))
                .body("data.portableItems.cup.throwable", equalTo(true))
                .body("data.portableItems.tea.emptyKind", equalTo("cup"))
                .body("data.portableItems.camera.camera", equalTo(true))
                .body("data.items.find { it.kind == 'cafeCabinet' }.interaction.storage.kinds", hasItems("cup", "tea"));

        jdbc.update("""
                UPDATE space_portable_item_catalog
                SET definition = jsonb_set(definition, '{throwable}', 'false') WHERE kind = 'cup'
                """);
        try {
            given().get("/group-spaces/furniture-catalog").then().statusCode(200)
                    .body("data.portableItems.cup.throwable", equalTo(false))
                    .body("data.portableItems.latte.emptyKind", equalTo("cup"))
                    .body("data.items.find { it.kind == 'cafeCabinet' }.interaction.storage.kinds", hasItems("cup", "tea"));
        } finally {
            jdbc.update("""
                    UPDATE space_portable_item_catalog
                    SET definition = jsonb_set(definition, '{throwable}', 'true') WHERE kind = 'cup'
                    """);
        }
    }

    @Test
    @DisplayName("등록되지 않은 휴대 소품 참조와 가구 또는 다른 소품이 참조하는 휴대 소품 삭제를 거부한다")
    void enforcesPortableCatalogReferences() {
        assertThatThrownBy(() -> jdbc.update("""
                UPDATE space_portable_item_catalog
                SET definition = jsonb_set(definition, '{emptyKind}', '"missing"') WHERE kind = 'latte'
                """)).isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("portable_item_empty_kind_fk");
        for (String rule : List.of("storage", "producer")) {
            assertThatThrownBy(() -> jdbc.update("""
                    UPDATE space_furniture_catalog
                    SET definition = jsonb_set(definition, ARRAY['interaction', ?, 'kinds'], '["missing"]')
                    WHERE kind = 'cafeCabinet'
                    """, rule)).isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("furniture_portable_item_kind_fk");
        }
        assertThatThrownBy(() -> jdbc.update("DELETE FROM space_portable_item_catalog WHERE kind = 'cookie'"))
                .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("furniture_portable_item_kind_fk");

        jdbc.update("""
                INSERT INTO space_portable_item_catalog (kind, definition) VALUES
                    ('emptyFixture', '{"portable":true,"throwable":false,"consumable":false}'),
                    ('drinkFixture', '{"portable":true,"throwable":false,"consumable":true,"emptyKind":"emptyFixture"}')
                """);
        try {
            assertThatThrownBy(() -> jdbc.update("DELETE FROM space_portable_item_catalog WHERE kind = 'emptyFixture'"))
                    .isInstanceOf(DataIntegrityViolationException.class).hasMessageContaining("portable_item_empty_kind_fk");
        } finally {
            jdbc.update("DELETE FROM space_portable_item_catalog WHERE kind IN ('drinkFixture', 'emptyFixture')");
        }
    }

    @Test
    @DisplayName("가구에서 참조를 추가하는 도중에는 같은 휴대 소품을 삭제할 수 없다")
    void protectsPortableReferencesFromConcurrentDeletion() throws SQLException {
        String priorDefinition = jdbc.queryForObject("""
                SELECT definition::text FROM space_furniture_catalog WHERE kind = 'cafeCabinet'
                """, String.class);
        jdbc.update("""
                INSERT INTO space_portable_item_catalog (kind, definition)
                VALUES ('concurrentFixture', '{"portable":true,"throwable":false,"consumable":false}')
                """);
        try (var writer = jdbc.getDataSource().getConnection(); var remover = jdbc.getDataSource().getConnection();
             var addReference = writer.createStatement(); var removeItem = remover.createStatement()) {
            writer.setAutoCommit(false);
            addReference.executeUpdate("""
                    UPDATE space_furniture_catalog
                    SET definition = jsonb_set(definition, '{interaction,storage,kinds}', '["concurrentFixture"]')
                    WHERE kind = 'cafeCabinet'
                    """);
            removeItem.execute("SET lock_timeout = '300ms'");
            try {
                String deleteItem = "DELETE FROM space_portable_item_catalog WHERE kind = 'concurrentFixture'";
                assertThatThrownBy(() -> removeItem.executeUpdate(deleteItem))
                        .isInstanceOfSatisfying(SQLException.class, exception ->
                                assertThat(exception.getSQLState()).isEqualTo("55P03"));
                writer.commit();
                assertThatThrownBy(() -> removeItem.executeUpdate(deleteItem))
                        .isInstanceOfSatisfying(SQLException.class, exception ->
                                assertThat(exception.getSQLState()).isEqualTo("23503"));
            } finally {
                removeItem.execute("RESET lock_timeout");
            }
        } finally {
            jdbc.update("UPDATE space_furniture_catalog SET definition = ?::jsonb WHERE kind = 'cafeCabinet'", priorDefinition);
            assertThat(jdbc.update("DELETE FROM space_portable_item_catalog WHERE kind = 'concurrentFixture'")).isEqualTo(1);
        }
    }

    @Test
    @DisplayName("신규 배치에서 제외한 가구는 기존 배치를 편집하고 다시 열 때 모든 설정을 보존한다")
    void retainsExistingFurnitureAfterRetirement() {
        ObjectNode original = (ObjectNode) mapper.readTree(ROOM);
        ObjectNode photo = original.withArray("items").addObject().put("id", "photo-1").put("kind", "memory")
                .put("x", 1.25).put("z", -3.75).put("rotation", 2).put("level", 1)
                .put("color", "#987654").put("title", "첫 모임").put("note", "함께 찍은 사진")
                .put("photo", "data:image/png;base64,AAAA").put("link", "https://example.org/gallery")
                .put("scaleX", 1.25).put("scaleY", 1.5).put("scaleZ", 0.75).put("elevation", 0.5)
                .put("finish", "oak").put("variant", 3);
        save(leader, original.toString(), 0).then().statusCode(200);
        jdbc.update("UPDATE space_furniture_catalog SET placeable = false WHERE kind = 'memory'");
        try {
            given().get("/group-spaces/furniture-catalog").then().statusCode(200)
                    .body("data.items.find { it.kind == 'memory' }.placeable", equalTo(false))
                    .body("data.items.find { it.kind == 'memory' }.minRoomVersion", equalTo(8))
                    .body("data.items.find { it.kind == 'bookshelf' }.surfaces.size()", equalTo(4));
            String loaded = request(leader).get(path()).then().statusCode(200).extract().asString();
            ObjectNode room = (ObjectNode) mapper.readTree(loaded).path("data").get("room");
            assertThat(room).isEqualTo(original);
            room.put("name", "함께 꾸민 공간");
            ((ObjectNode) room.path("items").get(0)).put("rotation", 1);
            save(leader, room.toString(), 1).then().statusCode(200);
            String reopened = request(leader).get(path()).then().statusCode(200)
                    .body("data.revision", equalTo(2)).extract().asString();
            assertThat(mapper.readTree(reopened).path("data").get("room")).isEqualTo(room);

            // 같은 종류를 복제하거나 기존에 다른 가구가 사용한 ID로 바꿔 넣을 수 없다.
            room.withArray("items").add(photo.deepCopy().put("id", "photo-2"));
            save(leader, room.toString(), 2).then().statusCode(400);
            room.withArray("items").remove(2);
            ((ObjectNode) room.path("items").get(0)).put("kind", "memory");
            save(leader, room.toString(), 2).then().statusCode(400);
            room.withArray("items").removeAll();
            save(leader, room.toString(), 2).then().statusCode(200);
            room.withArray("items").add(photo);
            save(leader, room.toString(), 3).then().statusCode(400);
        } finally {
            jdbc.update("UPDATE space_furniture_catalog SET placeable = true WHERE kind = 'memory'");
        }
    }

    @Test
    @DisplayName("공유 공간의 저장 도면과 신규 기본 도면을 구별한다")
    void returnsPinnedAndDefaultBlueprints() {
        // Given / When / Then
        given().get("/group-spaces/blueprints/lounge/default").then().statusCode(200)
                .body("data.blueprintRef.templateKey", equalTo("lounge"))
                .body("data.blueprintRef.version", equalTo(12))
                .body("data.geometry.stairs.steps", equalTo(26))
                .body("data.spawn.z", equalTo(6.8f)).body("data.defaultRoom.items.size()", equalTo(32));
        given().get(path()).then().statusCode(200)
                .body("data.blueprintRef.version", equalTo(11)).body("data.room", nullValue())
                .body("data.revision", equalTo(0)).body("data.defaultRoom.version", equalTo(11))
                .body("data.defaultRoom.items.size()", equalTo(24));
        save(leader, ROOM, 0).then().statusCode(200)
                .body("data.blueprintRef.templateKey", equalTo("boardgame"))
                .body("data.blueprintRef.version", equalTo(8));
    }

    @Test
    @DisplayName("13층 스타트렉을 기본 도면으로 저장하고 고정 좌석 규칙을 함께 제공한다")
    void savesAndRestoresStartrack() {
        var response = given().get("/group-spaces/blueprints/startrack/default").then().statusCode(200)
                .body("data.blueprintRef.version", equalTo(20))
                .body("data.defaultRoom.version", equalTo(11))
                .body("data.spawn.y", equalTo(0))
                .body("data.geometry.mezzanine.height", equalTo(0))
                .body("data.geometry.groundElevation", equalTo(-3.8f))
                .body("data.geometry.stairs.ascendingToward", equalTo("maxZ"))
                .extract().asString();
        var data = mapper.readTree(response).path("data");
        ObjectNode room = (ObjectNode) data.path("defaultRoom");
        assertThat(data.path("geometry").path("fixedItems").valueStream()
                .anyMatch(item -> item.path("kind").asString().equals("startrackFloorSeat"))).isTrue();
        given().get("/group-spaces/furniture-catalog").then().statusCode(200)
                .body("data.items.find { it.kind == 'startrackFloorSeat' }.placeable", equalTo(false))
                .body("data.items.find { it.kind == 'startrackFloorSeat' }.interaction.seatCount", equalTo(1))
                .body("data.items.find { it.kind == 'startrackPlank' }.interaction.maxStepHeight", equalTo(1.05f))
                .body("data.items.find { it.kind == 'startrackPlanterBench' }.interaction.seatCount", equalTo(6));

        save(leader, ROOM, 0).then().statusCode(200);
        ObjectNode replacement = mapper.createObjectNode().put("expectedRevision", 1).put("replaceLayout", true);
        replacement.set("room", room);
        replacement.putObject("blueprintRef").put("templateKey", "startrack").put("version", 19);
        request(leader).body(replacement.toString()).put(path()).then().statusCode(409);
        replacement.putObject("blueprintRef").put("templateKey", "startrack").put("version", 20);
        request(leader).body(replacement.toString()).put(path()).then().statusCode(200)
                .body("data.blueprintRef.version", equalTo(20))
                .body("data.blueprintRef.templateKey", equalTo("startrack"));
        var restored = request(member).get(path()).then().statusCode(200)
                .body("data.blueprintRef.version", equalTo(20))
                .extract().asString();
        assertThat(mapper.readTree(restored).path("data").path("room").path("items"))
                .isEqualTo(room.path("items"));
    }

    @Test
    @DisplayName("13층 고정 좌석은 편집 가능한 가구 400개 제한에 포함하지 않는다")
    void keepsFullFurnitureBudgetWithFixedStartrackSeats() {
        String response = given().get("/group-spaces/blueprints/startrack/default").then().statusCode(200)
                .extract().asString();
        var data = mapper.readTree(response).path("data");
        var room = (ObjectNode) data.path("defaultRoom");
        var items = room.putArray("items");
        data.path("geometry").path("fixedItems").forEach(items::add);
        for (int count = 0; count < 400; count++) {
            items.addObject().put("id", "memory-" + count).put("kind", "memory")
                    .put("x", 0).put("z", 0).put("rotation", 0);
        }
        ObjectNode edit = mapper.createObjectNode().put("expectedRevision", 0);
        edit.set("room", room);
        edit.putObject("blueprintRef").put("templateKey", "startrack").put("version", 20);
        request(leader).body(edit.toString()).put(path()).then().statusCode(200);
        items.addObject().put("id", "over-budget").put("kind", "memory")
                .put("x", 0).put("z", 0).put("rotation", 0);
        edit.put("expectedRevision", 1);
        request(leader).body(edit.toString()).put(path()).then().statusCode(400);
    }

    @Test
    @DisplayName("13층 발행 시 기존 스타트렉 저장본의 배치를 교체하고 다른 테마는 보존한다")
    void migratesExistingStartrackRoomsToThirteenthFloor() throws IOException {
        String replacement = migration("replace_startrack_with_thirteenth_floor.sql");
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) connection -> {
            connection.setAutoCommit(false);
            try (var statement = connection.createStatement()) {
                for (String table : List.of("space_furniture_catalog", "space_blueprint",
                        "space_blueprint_runtime", "space_blueprint_default", "group_space")) {
                    statement.execute("CREATE TEMP TABLE " + table + " (LIKE public." + table + " INCLUDING ALL)");
                }
                statement.execute("""
                        INSERT INTO space_furniture_catalog
                        SELECT * FROM public.space_furniture_catalog WHERE kind <> 'startrackFloorSeat';
                        INSERT INTO space_blueprint
                        SELECT * FROM public.space_blueprint WHERE template_key = 'startrack' AND blueprint_version < 19;
                        INSERT INTO space_blueprint_runtime
                        SELECT * FROM public.space_blueprint_runtime WHERE template_key = 'startrack' AND blueprint_version < 19;
                        INSERT INTO space_blueprint_default
                        SELECT * FROM public.space_blueprint_default WHERE template_key IN ('startrack', 'boardgame');
                        UPDATE space_blueprint_default SET blueprint_version = 18 WHERE template_key = 'startrack';
                        INSERT INTO group_space (id, group_id, blueprint_template_key, blueprint_version, room_json,
                                                 revision, created_at, updated_at)
                        SELECT blueprint_version, blueprint_version, template_key, blueprint_version,
                               (default_room || '{"name":"우리 스타트렉","notice":"다음 발표"}'::jsonb
                                || jsonb_build_object('items', default_room->'items' || '[{
                                    "id":"memory-kept","kind":"memory","x":0,"z":0,"rotation":1,"level":0,
                                    "title":"추억","note":"기록","photo":"data:image/png;base64,AAAA",
                                    "link":"https://example.com/memory"
                                }]'::jsonb))::text,
                               7, '2026-01-01', '2026-01-02'
                        FROM space_blueprint_runtime WHERE blueprint_version IN (11, 18);
                        """);
                try (var insert = connection.prepareStatement("""
                        INSERT INTO group_space (id, group_id, blueprint_template_key, blueprint_version, room_json,
                                                 revision, created_at, updated_at)
                        VALUES (1, 1, 'boardgame', 8, ?, 3, '2026-01-01', '2026-01-02')
                        """)) {
                    insert.setString(1, ROOM);
                    insert.executeUpdate();
                }
                statement.execute(replacement);
                try (var rows = statement.executeQuery("""
                        SELECT room_json, revision, space.blueprint_version, blueprint.geometry->'fixedItems'
                        FROM group_space space
                        LEFT JOIN space_blueprint blueprint ON blueprint.template_key = space.blueprint_template_key
                             AND blueprint.blueprint_version = space.blueprint_version
                        ORDER BY group_id
                        """)) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getString(1)).isEqualTo(ROOM);
                    assertThat(rows.getLong(2)).isEqualTo(3);
                    assertThat(rows.getInt(3)).isEqualTo(8);
                    for (int existing = 0; existing < 2; existing++) {
                        assertThat(rows.next()).isTrue();
                        var stored = mapper.readTree(rows.getString(1));
                        var fixed = mapper.readTree(rows.getString(4));
                        assertThat(stored.path("name").asString()).isEqualTo("우리 스타트렉");
                        assertThat(stored.path("notice").asString()).isEqualTo("다음 발표");
                        var items = stored.path("items");
                        assertThat(items.size()).isEqualTo(fixed.size() + 1);
                        assertThat(items.valueStream().limit(fixed.size()).toList())
                                .containsExactlyElementsOf(fixed.valueStream().toList());
                        var memory = items.get(fixed.size());
                        assertThat(memory.path("id").asString()).isEqualTo("memory-kept");
                        assertThat(memory.path("kind").asString()).isEqualTo("memory");
                        assertThat(memory.path("title").asString()).isEqualTo("추억");
                        assertThat(memory.path("note").asString()).isEqualTo("기록");
                        assertThat(memory.path("photo").asString()).isEqualTo("data:image/png;base64,AAAA");
                        assertThat(memory.path("link").asString()).isEqualTo("https://example.com/memory");
                        assertThat(memory.path("x").asDouble()).isEqualTo(-1.5);
                        assertThat(memory.path("level").asInt()).isEqualTo(1);
                        assertThat(rows.getLong(2)).isEqualTo(8);
                        assertThat(rows.getInt(3)).isEqualTo(19);
                    }
                    assertThat(rows.next()).isFalse();
                }
            } finally {
                connection.rollback();
                connection.setAutoCommit(true);
            }
            return null;
        });
    }

    @ParameterizedTest
    @ValueSource(ints = {11, 12, 13})
    @DisplayName("기존 스타트렉의 편집한 관람석은 그대로 보존하며 새 복제는 거부한다")
    void keepsEditableSeatsOnOlderStartrackBlueprints(int version) {
        jdbc.update("""
                INSERT INTO group_space
                    (group_id, room_json, revision, created_at, updated_at, blueprint_template_key, blueprint_version)
                SELECT ?, jsonb_set(default_room, '{name}', to_jsonb('우리 모임의 스타트렉'::text))::text,
                       1, now(), now(), template_key, blueprint_version
                FROM space_blueprint_runtime WHERE template_key='startrack' AND blueprint_version=?
                """, group.getId(), version);

        var saved = request(member).get(path()).then().statusCode(200)
                .body("data.blueprintRef.version", equalTo(version))
                .body("data.geometry.fixedItems", nullValue())
                .body("data.room.name", equalTo("우리 모임의 스타트렉")).extract().asString();
        ObjectNode room = (ObjectNode) mapper.readTree(saved).path("data").get("room");
        ObjectNode bench = (ObjectNode) room.path("items").valueStream()
                .filter(item -> item.path("id").asString().equals("bench-front")).findFirst().orElseThrow();
        bench.put("x", 1.25);
        ObjectNode edit = mapper.createObjectNode().put("expectedRevision", 1);
        edit.putObject("blueprintRef").put("templateKey", "startrack").put("version", version);
        edit.set("room", room);
        request(leader).body(edit.toString()).put(path()).then().statusCode(200)
                .body("data.room.items.find { it.id == 'bench-front' }.x", equalTo(1.25f));
        edit.put("expectedRevision", 2);
        room.withArray("items").add(bench.deepCopy().put("id", "another-bench"));
        request(leader).body(edit.toString()).put(path()).then().statusCode(400);
    }

    @Test
    @DisplayName("도면 참조를 생략해도 새 스타트렉은 현재 도면의 고정 좌석을 갖춘다")
    void newStartrackRequiresItsFixedSeatsEvenWithoutReference() {
        var preset = mapper.readTree(given().get("/group-spaces/blueprints/startrack/default").asString()).path("data");
        ObjectNode room = (ObjectNode) preset.get("defaultRoom");
        ObjectNode empty = room.deepCopy();
        empty.putArray("items");
        save(leader, empty.toString(), 0).then().statusCode(400);
        save(leader, ROOM, 0).then().statusCode(200);
        save(leader, empty.toString(), 1).then().statusCode(400);
        save(leader, room.toString(), 1).then().statusCode(200)
                .body("data.blueprintRef.version", equalTo(20))
                .body("data.geometry.fixedItems.find { it.kind == 'startrackFloorSeat' }.kind", equalTo("startrackFloorSeat"));
    }

    @ParameterizedTest
    @CsvSource({"startrack, 19", "startrack, 20", "startrack-christmas, 30"})
    @DisplayName("저장한 스타트랙의 예전 좌석 대신 참조 도면 좌석을 조회하고 저장한다")
    void readsFixedStartrackSeatsFromPinnedBlueprint(String templateKey, int blueprintVersion) {
        // Given
        var pinned = jdbc.queryForMap("""
                SELECT default_room::text, geometry::text
                FROM space_blueprint_geometry JOIN space_blueprint_runtime USING (template_key, blueprint_version)
                WHERE template_key = ? AND blueprint_version = ?
                """, templateKey, blueprintVersion);
        ObjectNode room = (ObjectNode) mapper.readTree((String) pinned.get("default_room"));
        var fixedItems = mapper.readTree((String) pinned.get("geometry")).path("fixedItems");
        var canonical = fixedItems.valueStream()
                .filter(item -> item.path("id").asString().equals("floor-seat-182")).findFirst().orElseThrow();
        ArrayNode legacyItems = room.putArray("items");
        legacyItems.add(((ObjectNode) canonical).deepCopy().put("x", 1).put("z", 2));
        legacyItems.addObject().put("id", "my-planter").put("kind", "startrackPlanterBench")
                .put("x", 7.25).put("z", -9).put("rotation", 0);
        jdbc.update("""
                INSERT INTO group_space (group_id, room_json, blueprint_template_key, blueprint_version,
                    revision, created_at, updated_at)
                VALUES (?, ?, ?, ?, 1, now(), now())
                """, group.getId(), room.toString(), templateKey, blueprintVersion);

        // When
        var response = request(member).get(path()).then().statusCode(200).extract().asString();
        var restored = mapper.readTree(response).path("data");
        ObjectNode edit = mapper.createObjectNode().put("expectedRevision", 1);
        edit.set("blueprintRef", restored.path("blueprintRef"));
        edit.set("room", restored.path("room"));

        // Then
        assertThat(restored.path("room").path("items").valueStream()
                .filter(item -> item.path("id").asString().equals("floor-seat-182")).toList()).containsExactly(canonical);
        assertThat(restored.path("room").path("items").valueStream()
                .anyMatch(item -> item.path("id").asString().equals("my-planter"))).isTrue();
        assertThat(jdbc.queryForObject("SELECT room_json FROM group_space WHERE group_id = ?", String.class, group.getId()))
                .isEqualTo(room.toString());
        request(leader).body(edit.toString()).put(path()).then().statusCode(200)
                .body("data.blueprintRef.version", equalTo(blueprintVersion))
                .body("data.room.items.findAll { it.kind == 'startrackFloorSeat' }.size()",
                        equalTo(fixedItems.size()))
                .body("data.room.items.find { it.id == 'my-planter' }.x", equalTo(7.25f));
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM group_space
                CROSS JOIN LATERAL jsonb_array_elements(room_json::jsonb->'items') AS items(item)
                WHERE group_id = ? AND item->>'kind' = 'startrackFloorSeat'
                """, Integer.class, group.getId())).isZero();
        request(member).get(path()).then().statusCode(200)
                .body("data.room.items.findAll { it.kind == 'startrackFloorSeat' }.size()",
                        equalTo(fixedItems.size()));
    }

    @Test
    @DisplayName("고정 좌석을 바꾸거나 다른 도면으로 옮기는 요청을 거부하고 일반 가구 편집을 저장한다")
    void preventsChangesToMapOwnedSeats() {
        var preset = mapper.readTree(given().get("/group-spaces/blueprints/startrack/default").asString()).path("data");
        ObjectNode room = (ObjectNode) preset.get("defaultRoom");
        ObjectNode edit = mapper.createObjectNode().put("expectedRevision", 0);
        edit.set("blueprintRef", preset.get("blueprintRef"));
        edit.set("room", room);
        request(leader).body(edit.toString()).put(path()).then().statusCode(200);
        edit.put("expectedRevision", 1);
        ArrayNode items = room.withArray("items");
        ObjectNode original = (ObjectNode) items.get(0);
        for (var change : List.of(original.deepCopy().put("x", 1), original.deepCopy().put("scaleZ", 1.5),
                original.deepCopy().put("rotation", (original.path("rotation").asInt() + 1) % 4), original.deepCopy().put("color", "#efefef"),
                original.deepCopy().put("parentId", "wing-deck"), original.deepCopy().put("kind", "leafyPlant"))) {
            items.set(0, change);
            request(leader).body(edit.toString()).put(path()).then().statusCode(400);
        }
        items.remove(0);
        request(leader).body(edit.toString()).put(path()).then().statusCode(400);
        items.add(original);
        items.add(original.deepCopy().put("id", "duplicate-bench"));
        request(leader).body(edit.toString()).put(path()).then().statusCode(400);
        items.remove(items.size() - 1);

        items.addObject().put("id", "my-planter").put("kind", "startrackPlanterBench")
                .put("x", 7.25).put("z", -9).put("rotation", 0);
        request(leader).body(edit.toString()).put(path()).then().statusCode(200)
                .body("data.room.items.find { it.id == 'my-planter' }.x", equalTo(7.25f));

        var lounge = mapper.readTree(given().get("/group-spaces/blueprints/lounge/default").asString()).path("data");
        var loungeRoom = (ObjectNode) lounge.get("defaultRoom");
        loungeRoom.withArray("items").add(original);
        edit.put("expectedRevision", 2).put("replaceLayout", true);
        edit.set("blueprintRef", lounge.get("blueprintRef"));
        edit.set("room", loungeRoom);
        request(leader).body(edit.toString()).put(path()).then().statusCode(400);
        request(member).get(path()).then().statusCode(200).body("data.revision", equalTo(2));
    }

    @Test
    @DisplayName("이전 프론트의 암시적 시설 구역을 v6~8 도면에 보존한다")
    void legacyBlueprintsIncludeTheFixedFacilityBounds() {
        // Given / When / Then
        assertThat(jdbc.queryForObject("""
                SELECT count(*) FROM space_blueprint
                WHERE blueprint_version IN (6, 7, 8)
                    AND template_key IN ('lounge', 'dining', 'band', 'study', 'photo')
                    AND geometry->'facilityWalk' = geometry->'facilityPlacement'
                    AND geometry->'facilityWalk' = CASE WHEN template_key = 'band'
                        THEN '[{"minX":-9.3,"maxX":2.8,"minZ":-7.8,"maxZ":-4.6}]'::jsonb
                        ELSE '[{"minX":-9.4,"maxX":-4.2,"minZ":-7.8,"maxZ":-6.5}]'::jsonb END
                """, Integer.class)).isEqualTo(15);
    }

    @Test
    @DisplayName("형식 1 도면은 필수 좌표를 검사하고 새 형식 도면은 지원 전까지 읽지 않는다")
    void rejectsInvalidGeometryAndFutureSchemas() {
        // Given / When / Then
        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO space_blueprint VALUES ('bad-building', 1, 1, '{}')
                """)).isInstanceOf(DataAccessException.class);
        assertThatThrownBy(() -> jdbc.update("""
                UPDATE space_blueprint SET geometry=geometry WHERE template_key='lounge' AND blueprint_version=11
                """)).isInstanceOf(DataAccessException.class);
        jdbc.update("INSERT INTO space_blueprint VALUES ('future-schema', 1, 2, '{}') ON CONFLICT DO NOTHING");
        jdbc.update("INSERT INTO space_blueprint_default VALUES ('future-schema', 1) ON CONFLICT DO NOTHING");
        try {
            given().get("/group-spaces/blueprints/future-schema/default").then().statusCode(400);
            given().get("/group-spaces/blueprints").then().statusCode(200)
                    .body("data.templates.id", not(hasItems("future-schema")));
        } finally {
            jdbc.update("DELETE FROM space_blueprint_default WHERE template_key='future-schema'");
        }
    }

    @Test
    @DisplayName("DB에 등록한 새 테마로 모임을 생성하고 도면에 지정한 문서 버전과 복층 배치를 저장한다")
    void createsAndEditsClubhouseWithNewlyPublishedTemplate() {
        // Given
        jdbc.update("""
                INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
                SELECT 'atrium-fixture', 1, geometry_schema_version, geometry || '{"displayName":"아트리움"}'::jsonb
                FROM space_blueprint WHERE template_key = 'lounge' AND blueprint_version = 12
                ON CONFLICT DO NOTHING
                """);
        jdbc.update("""
                INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
                SELECT 'atrium-fixture', 1, spawn, jsonb_set(default_room, '{template}', '"atrium-fixture"')
                FROM space_blueprint_runtime WHERE template_key = 'lounge' AND blueprint_version = 12
                ON CONFLICT DO NOTHING
                """);
        jdbc.update("INSERT INTO space_blueprint_default VALUES ('atrium-fixture', 1)");
        try {
            // When
            given().get("/group-spaces/blueprints").then().statusCode(200)
                    .body("data.templates[0].id", equalTo("lounge"))
                    .body("data.templates[-1].id", equalTo("atrium-fixture"))
                    .body("data.templates[-1].name", equalTo("아트리움"))
                    .body("data.templates[-1].imageUrl", nullValue())
                    .body("data.templates.find { it.id == 'startrack' }.imageUrl",
                            equalTo("/clubhouse-themes/startrack.webp"));
            jdbc.update("""
                    UPDATE space_blueprint_default
                    SET display_name = '새로운 아트리움', image_url = '/maps/atrium.webp', display_order = 0
                    WHERE template_key = 'atrium-fixture'
                    """);
            given().get("/group-spaces/blueprints").then().statusCode(200)
                    .body("data.templates[0].id", equalTo("atrium-fixture"))
                    .body("data.templates[0].name", equalTo("새로운 아트리움"))
                    .body("data.templates[0].imageUrl", equalTo("/maps/atrium.webp"));
            int groupId = request(leader).body("""
                    {"type":"CLUB","name":"아트리움 모임","introduction":"아지트 소개","meetingType":"ONLINE",
                     "clubhouseTemplateKey":"atrium-fixture"}
                    """).post("/groups").then().statusCode(201).extract().path("data.id");

            // Then
            String created = request(leader).get("/groups/{id}/space", groupId).then().statusCode(200)
                    .body("data.blueprintRef.templateKey", equalTo("atrium-fixture"))
                    .body("data.blueprintRef.version", equalTo(1))
                    .body("data.room.version", equalTo(12))
                    .body("data.room.items.level", hasItems(1))
                    .extract().asString();
            var space = mapper.readTree(created).get("data");
            ObjectNode room = (ObjectNode) space.get("room");
            room.put("notice", "2층에서 만나요");
            ObjectNode edit = mapper.createObjectNode().put("expectedRevision", 1);
            edit.set("blueprintRef", space.get("blueprintRef"));
            edit.set("room", room);
            request(leader).body(edit.toString()).put("/groups/{id}/space", groupId).then().statusCode(200)
                    .body("data.room.notice", equalTo("2층에서 만나요"));

            save(leader, room.toString(), 0).then().statusCode(200)
                    .body("data.blueprintRef.version", equalTo(1));
            edit.put("replaceLayout", true);
            room.put("version", 11);
            request(leader).body(edit.toString()).put(path()).then().statusCode(400);
            room.put("version", 12);
            request(leader).body(edit.toString()).put(path()).then().statusCode(200)
                    .body("data.revision", equalTo(2));
        } finally {
            jdbc.update("DELETE FROM space_blueprint_default WHERE template_key = 'atrium-fixture'");
        }
    }

    @Test
    @DisplayName("모임장의 명시적인 전체 교체만 도면을 바꾸고 일반 편집은 발행 버전을 유지한다")
    void replacementUsesDefaultAndOrdinarySaveKeepsExactPublishedVersion() {
        // Given
        save(leader, ROOM, 0).then().statusCode(200);
        ObjectNode replacement = (ObjectNode) mapper.readTree(ROOM);
        replacement.put("template", "lounge").put("version", 12);
        int published = 13001;
        jdbc.update("""
                INSERT INTO space_blueprint
                SELECT template_key, ?, geometry_schema_version, geometry
                FROM space_blueprint WHERE template_key = 'lounge' AND blueprint_version = 12
                ON CONFLICT DO NOTHING
                """, published);
        jdbc.update("""
                INSERT INTO space_blueprint_runtime SELECT template_key, ?, spawn,
                       jsonb_set(default_room, '{atmosphere,ambient}', '31')
                FROM space_blueprint_runtime WHERE template_key = 'lounge' AND blueprint_version = 12
                ON CONFLICT DO NOTHING
                """, published);
        jdbc.update("UPDATE space_blueprint_default SET blueprint_version=? WHERE template_key='lounge'", published);
        try {
            // When / Then
            ObjectNode body = mapper.createObjectNode().put("expectedRevision", 1);
            body.set("room", replacement);
            ObjectNode ref = body.putObject("blueprintRef").put("templateKey", "lounge").put("version", published);
            request(leader).body(body.toString()).put(path()).then().statusCode(409);
            body.put("replaceLayout", true);
            ref.put("version", 12);
            request(leader).body(body.toString()).put(path()).then().statusCode(409);
            ref.put("version", published);
            request(leader).body(body.toString()).put(path()).then().statusCode(200)
                    .body("data.room.version", equalTo(12)).body("data.blueprintRef.version", equalTo(published));

            jdbc.update("UPDATE space_blueprint_default SET blueprint_version=12 WHERE template_key='lounge'");
            save(leader, replacement.toString(), 2).then().statusCode(409);
            body.put("expectedRevision", 2).put("replaceLayout", false);
            request(leader).body(body.toString()).put(path()).then().statusCode(200)
                    .body("data.revision", equalTo(3)).body("data.blueprintRef.version", equalTo(published))
                    .body("data.defaultAtmosphere.ambient", equalTo(31));
            request(member).get(path()).then().statusCode(200)
                    .body("data.blueprintRef.version", equalTo(published))
                    .body("data.defaultAtmosphere.ambient", equalTo(31));
        } finally {
            jdbc.update("UPDATE space_blueprint_default SET blueprint_version=12 WHERE template_key='lounge'");
        }
    }

    @Test
    @DisplayName("도면과 가구 이관은 기존 저장 원문·시각·revision을 보존하고 구버전 쓰기를 연결한다")
    void backfillPreservesStoredRoomAndTracksLegacyWriter() throws Exception {
        // Given
        String original = migration("group_space.sql");
        String blueprints = migration("versioned_space_blueprints.sql");
        String furniture = migration("space_furniture_catalog.sql");
        String runtime = migration("space_blueprint_runtime.sql");
        String interactions = migration("space_furniture_interactions.sql");
        String portableItems = migration("space_portable_item_catalog.sql");
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) connection -> {
            try (var statement = connection.createStatement()) {
                statement.execute("CREATE SCHEMA space_blueprint_migration_test");
                try {
                    statement.execute("SET search_path TO space_blueprint_migration_test");
                    statement.execute("CREATE TABLE groups (id BIGINT PRIMARY KEY)");
                    statement.execute(original);
                    statement.execute("INSERT INTO groups VALUES (1), (2)");
                    try (var insert = connection.prepareStatement("""
                            INSERT INTO group_space (group_id,room_json,revision,created_at,updated_at)
                            VALUES (1,?,7,'2026-01-01','2026-01-02')
                            """)) {
                        insert.setString(1, ROOM);
                        insert.executeUpdate();
                    }

                    // An unmapped historical room rolls back the blueprint backfill and its readiness marker.
                    statement.execute("""
                            INSERT INTO group_space (group_id, room_json, revision, created_at, updated_at)
                            VALUES (2, '{"template":"lounge","version":999}', 1, now(), now())
                            """);
                    assertThatThrownBy(() -> statement.execute(blueprints))
                            .isInstanceOfSatisfying(SQLException.class,
                                    exception -> assertThat(exception.getSQLState()).isEqualTo("23503"));
                    String markerMissing = """
                            SELECT to_regclass('space_blueprint_migration_test.space_blueprint_migration') IS NULL
                            """;
                    assertThat(jdbc.queryForObject(markerMissing, Boolean.class)).isTrue();
                    statement.execute("DELETE FROM group_space WHERE group_id = 2");

                    // When / Then: another session sees the marker only after the entire migration commits.
                    connection.setAutoCommit(false);
                    try {
                        statement.execute(blueprints);
                        assertThat(jdbc.queryForObject(markerMissing, Boolean.class)).isTrue();
                        connection.commit();
                    } finally {
                        connection.rollback();
                        connection.setAutoCommit(true);
                    }
                    assertThat(jdbc.queryForList("""
                            SELECT version FROM space_blueprint_migration_test.space_blueprint_migration
                            """, Integer.class)).containsExactly(1);
                    statement.execute(furniture);
                    statement.execute(runtime);
                    try (var policies = statement.executeQuery("SELECT count(*), count(default_room) FROM space_blueprint_runtime")) {
                        assertThat(policies.next()).isTrue();
                        assertThat(policies.getInt(1)).isEqualTo(43);
                        assertThat(policies.getInt(2)).isEqualTo(8);
                    }
                    try (var counts = statement.executeQuery("""
                            SELECT count(*), count(*) FILTER (WHERE min_room_version = 8)
                            FROM space_furniture_catalog
                            """)) {
                        assertThat(counts.next()).isTrue();
                        assertThat(counts.getInt(1)).isEqualTo(122);
                        assertThat(counts.getInt(2)).isEqualTo(20);
                    }
                    String previousFurniture = furnitureWithoutInteractions(statement);
                    statement.execute(interactions);
                    assertThat(furnitureWithoutInteractions(statement)).isEqualTo(previousFurniture);
                    try (var migrated = statement.executeQuery("""
                            SELECT version, (SELECT count(*) FROM space_furniture_catalog WHERE definition ? 'interaction')
                            FROM space_furniture_catalog_migration
                            """)) {
                        assertThat(migrated.next()).isTrue();
                        assertThat(migrated.getInt(1)).isEqualTo(1);
                        assertThat(migrated.getInt(2)).isEqualTo(52);
                        assertThat(migrated.next()).isFalse();
                    }
                    statement.execute(portableItems);
                    assertThat(furnitureWithoutInteractions(statement)).isEqualTo(previousFurniture);
                    try (var migrated = statement.executeQuery("""
                            SELECT version, (SELECT count(*) FROM space_portable_item_catalog),
                                   (SELECT count(*) FROM space_furniture_portable_item_reference
                                    WHERE furniture_kind = 'cafeCabinet' AND portable_kind = 'cup')
                            FROM space_portable_item_catalog_migration
                            """)) {
                        assertThat(migrated.next()).isTrue();
                        assertThat(migrated.getInt(1)).isEqualTo(1);
                        assertThat(migrated.getInt(2)).isEqualTo(7);
                        assertThat(migrated.getInt(3)).isEqualTo(1);
                    }
                    statement.execute("""
                            INSERT INTO space_furniture_catalog (kind, display_order, min_room_version, placeable, definition)
                            SELECT 'newCabinet', 1000, min_room_version, placeable, definition - 'interaction'
                            FROM space_furniture_catalog WHERE kind = 'cafeCabinet'
                            """);
                    assertThatThrownBy(() -> statement.execute("""
                            UPDATE space_furniture_catalog
                            SET definition = jsonb_set(definition, '{interaction}', '{"capabilities":["surface"],"surface":{"slots":1}}')
                            WHERE kind = 'newCabinet'
                            """)).isInstanceOfSatisfying(SQLException.class, exception ->
                            assertThat(exception.getSQLState()).isEqualTo("23514"));
                    assertThatThrownBy(() -> statement.execute("""
                            UPDATE space_furniture_catalog SET surface_anchor_count = 65 WHERE kind = 'newCabinet'
                            """)).isInstanceOfSatisfying(SQLException.class, exception ->
                            assertThat(exception.getSQLState()).isEqualTo("23514"));
                    assertThatThrownBy(() -> statement.execute("DELETE FROM space_furniture_catalog WHERE kind = 'gameTable'"))
                            .isInstanceOfSatisfying(SQLException.class,
                                    exception -> assertThat(exception.getSQLState()).isEqualTo("P0001"));
                    try (var rows = statement.executeQuery("""
                            SELECT room_json,revision,updated_at::date,blueprint_template_key,blueprint_version
                            FROM group_space
                            """)) {
                        assertThat(rows.next()).isTrue();
                        assertThat(rows.getString(1)).isEqualTo(ROOM);
                        assertThat(rows.getLong(2)).isEqualTo(7);
                        assertThat(rows.getString(3)).isEqualTo("2026-01-02");
                        assertThat(rows.getString(4)).isEqualTo("boardgame");
                        assertThat(rows.getInt(5)).isEqualTo(8);
                        assertThat(rows.next()).isFalse();
                    }
                    statement.execute("""
                            UPDATE group_space SET room_json='{"template":"lounge","version":11}'
                            WHERE group_id=1
                            """);
                    statement.execute("""
                            INSERT INTO group_space(group_id,room_json,revision,created_at,updated_at)
                            VALUES (2,'{"template":"lounge","version":12}',1,now(),now())
                            """);
                    try (var rows = statement.executeQuery("""
                            SELECT blueprint_template_key, blueprint_version FROM group_space ORDER BY group_id
                            """)) {
                        for (int expected : List.of(11, 12)) {
                            assertThat(rows.next()).isTrue();
                            assertThat(rows.getString(1)).isEqualTo("lounge");
                            assertThat(rows.getInt(2)).isEqualTo(expected);
                        }
                    }
                } finally {
                    statement.execute("SET search_path TO public");
                    statement.execute("DROP SCHEMA space_blueprint_migration_test CASCADE");
                }
            }
            return null;
        });
    }

    private static String migration(String name) throws IOException {
        var resources = new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/V*__" + name);
        assertThat(resources).as("migration %s", name).hasSize(1);
        return resources[0].getContentAsString(StandardCharsets.UTF_8);
    }

    private String furnitureWithoutInteractions(Statement statement) throws SQLException {
        try (var rows = statement.executeQuery("""
                SELECT jsonb_object_agg(kind, to_jsonb(furniture) - ARRAY['seat_anchor_count', 'surface_anchor_count']
                    || jsonb_build_object('definition', definition - 'interaction'))::text
                FROM space_furniture_catalog furniture WHERE kind <> 'room-general-light-switch'
                """)) {
            rows.next();
            return rows.getString(1);
        }
    }

    @Test
    void savesRoomAndReadsPersistedRevisionAsMember() {
        request(leader).get(path()).then().statusCode(200)
                .body("data.room", nullValue()).body("data.revision", equalTo(0)).body("data.canEdit", equalTo(true));
        save(leader, ROOM, 0).then().statusCode(200)
                .body("data.revision", equalTo(1)).body("data.room.name", equalTo("우리 아지트"));
        request(member).get(path()).then().statusCode(200)
                .body("data.revision", equalTo(1)).body("data.canEdit", equalTo(false))
                .body("data.room.items[0].kind", equalTo("gameTable"));
        assertThat(jdbc.queryForObject("SELECT revision FROM group_space WHERE group_id = ?", Long.class, group.getId()))
                .isEqualTo(1);
        save(leader, ROOM.replace("우리 아지트", "새 아지트"), 1).then().statusCode(200).body("data.revision", equalTo(2));
        request(member).get(path()).then().statusCode(200).body("data.room.name", equalTo("새 아지트"));
    }

    @Test
    void sessionHasNoSpaceEvenForItsLeader() {
        Group session = groups.save(Group.createSession("같이해요", "함께 놀아요", null, null,
                SessionGroupSchedule.of(FIXED_NOW.toLocalDate().plusDays(1), LocalTime.of(19, 0), LocalTime.of(21, 0)),
                FIXED_NOW));
        memberships.save(GroupMember.createLeader(session, leader, FIXED_NOW));
        String sessionPath = "/groups/" + session.getId() + "/space";

        given().get(sessionPath).then().statusCode(404).body("error.code", equalTo("GROUP_SPACE_NOT_AVAILABLE"));
        request(leader).body(body(ROOM, 0)).put(sessionPath).then().statusCode(404)
                .body("error.code", equalTo("GROUP_SPACE_NOT_AVAILABLE"));
    }

    @Test
    void rejectsStaleRevisionWithoutOverwriting() {
        save(leader, ROOM, 0).then().statusCode(200);
        save(leader, ROOM.replace("우리 아지트", "덮어쓰기"), 0).then().statusCode(409)
                .body("error.code", equalTo("GROUP_SPACE_CONFLICT"));
        request(leader).get(path()).then().statusCode(200).body("data.room.name", equalTo("우리 아지트"));
    }

    @Test
    void enforcesMembershipAuthenticationAndCsrf() {
        given().get(path()).then().statusCode(200).body("data.canEdit", equalTo(false));
        request(outsider).get(path()).then().statusCode(200).body("data.canEdit", equalTo(false));
        save(outsider, ROOM, 0).then().statusCode(403);
        save(member, ROOM, 0).then().statusCode(403);
        given().cookie(cookies.accessTokenName(), tokens.issue(leader.getId()).value())
                .contentType("application/json").body(body(ROOM, 0)).put(path()).then().statusCode(403);
        request(leader).get("/groups/999999/space").then().statusCode(404);
    }

    @Test
    @DisplayName("공개 공간은 배치만 제공하고 멤버 전용 사진과 메모를 노출하지 않는다")
    void publicGeometryHidesMemberContentWithoutChangingSavedRoom() {
        // Given
        ObjectNode room = (ObjectNode) mapper.readTree(ROOM);
        room.put("coverPhoto", "data:image/png;base64,YQ==");
        ObjectNode frame = ((ArrayNode) room.get("items")).addObject();
        frame.put("id", "private-frame").put("kind", "memory").put("x", 1).put("z", 1)
                .put("rotation", 0).put("level", 0).put("title", "멤버 사진")
                .put("note", "멤버 메모").put("photo", "data:image/png;base64,YQ==")
                .put("link", "https://example.com/private");
        save(leader, mapper.writeValueAsString(room), 0).then().statusCode(200);

        // When / Then
        given().get(path()).then().statusCode(200)
                .body("data.revision", equalTo(1)).body("data.room.notice", equalTo(""))
                .body("data.room.coverPhoto", equalTo(""))
                .body("data.room.items[1].kind", equalTo("memory"))
                .body("data.room.items[1].title", equalTo(""))
                .body("data.room.items[1].note", equalTo(""))
                .body("data.room.items[1].photo", equalTo(""))
                .body("data.room.items[1].link", equalTo(""));
        request(outsider).get(path()).then().statusCode(200)
                .body("data.room.items[1].photo", equalTo(""));
        request(member).get(path()).then().statusCode(200)
                .body("data.room.notice", equalTo("이번 주 모임"))
                .body("data.room.items[1].photo", equalTo("data:image/png;base64,YQ=="));
        given().get("/groups/999999/space").then().statusCode(404);
    }

    @Test
    void endedGroupRemainsReadableButCannotSave() {
        save(leader, ROOM, 0).then().statusCode(200);
        groups.save(groups.findById(group.getId()).orElseThrow().endAt(FIXED_NOW.plusDays(2)));
        request(leader).get(path()).then().statusCode(200).body("data.canEdit", equalTo(false));
        save(leader, ROOM, 1).then().statusCode(409).body("error.code", equalTo("GROUP_ENDED"));
    }

    @Test
    void validatesRoomVersionNumbersPhotosAndRevision() {
        save(leader, ROOM.replace("\"version\":8", "\"version\":7"), 0).then().statusCode(400);
        save(leader, ROOM.replace("\"ambient\":70", "\"ambient\":151"), 0).then().statusCode(400);
        save(leader, ROOM.replace("\"coverPhoto\":\"\"", "\"coverPhoto\":\"https://example.com/a.png\""), 0).then().statusCode(400);
        request(leader).body("{\"room\":" + ROOM + "}").put(path()).then().statusCode(400);
        save(leader, ROOM, -1).then().statusCode(400);
        request(leader).get(path()).then().statusCode(200).body("data.revision", equalTo(0));
    }

    @Test
    void concurrentFirstSaveHasExactlyOneWinner() throws Exception {
        var start = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> { start.await(); return save(leader, ROOM, 0).statusCode(); });
            var second = executor.submit(() -> { start.await(); return save(leader, ROOM, 0).statusCode(); });
            start.countDown();
            assertThat(List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(200, 409);
        }
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM group_space WHERE group_id = ?", Long.class, group.getId()))
                .isEqualTo(1);
        request(leader).get(path()).then().statusCode(200).body("data.revision", equalTo(1));
    }

    @Test
    void leadershipTransferChangesSavePermissionImmediately() {
        save(leader, ROOM, 0).then().statusCode(200);
        long membershipId = jdbc.queryForObject("SELECT id FROM group_member WHERE group_id = ? AND member_id = ?",
                Long.class, group.getId(), member.getId());
        request(leader).body("{\"groupMemberId\":" + membershipId + "}")
                .put("/groups/" + group.getId() + "/leader").then().statusCode(200);
        save(leader, ROOM, 1).then().statusCode(403);
        save(member, ROOM, 1).then().statusCode(200).body("data.revision", equalTo(2));
    }

    @Test
    void migrationSupportsSavingAndDeletingGroupWithoutOrphanedSpace() throws Exception {
        String migration = migration("group_space.sql");
        jdbc.execute((org.springframework.jdbc.core.ConnectionCallback<Void>) connection -> {
            try (var statement = connection.createStatement()) {
                statement.execute("CREATE SCHEMA space_migration_test");
                try {
                    statement.execute("SET search_path TO space_migration_test");
                    statement.execute("CREATE TABLE groups (id BIGINT PRIMARY KEY)");
                    statement.execute(migration);
                    statement.execute("INSERT INTO groups VALUES (1)");
                    statement.execute("INSERT INTO group_space (group_id, room_json, revision, created_at, updated_at) VALUES (1, '{}', 1, now(), now())");
                    statement.execute("DELETE FROM groups WHERE id = 1");
                    try (var rows = statement.executeQuery("SELECT COUNT(*) FROM group_space")) {
                        rows.next();
                        assertThat(rows.getLong(1)).isZero();
                    }
                } finally {
                    statement.execute("SET search_path TO public");
                    statement.execute("DROP SCHEMA space_migration_test CASCADE");
                }
            }
            return null;
        });
        save(leader, ROOM, 0).then().statusCode(200);
        request(leader).delete("/groups/" + group.getId()).then().statusCode(204);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM group_space", Long.class)).isZero();
    }

    @Test
    void validatesItemIdsCoordinatesLinksAndPayloadBoundaries() {
        ObjectNode room = (ObjectNode) mapper.readTree(ROOM);
        ArrayNode items = (ArrayNode) room.get("items");
        items.add(items.get(0).deepCopy());
        save(leader, room.toString(), 0).then().statusCode(400);
        items.remove(1);
        ((ObjectNode) items.get(0)).put("x", 65);
        save(leader, room.toString(), 0).then().statusCode(400);
        ((ObjectNode) items.get(0)).put("x", 0).put("kind", "memory").put("link", "javascript:alert(1)");
        save(leader, room.toString(), 0).then().statusCode(400);
        ((ObjectNode) items.get(0)).put("link", "https://user:pass@example.com/");
        save(leader, room.toString(), 0).then().statusCode(400);
        ((ObjectNode) items.get(0)).put("link", "https://example.com/record");
        save(leader, room.toString(), 0).then().statusCode(200);
        room.put("coverPhoto", "data:image/png;base64," + "A".repeat(220_000));
        save(leader, room.toString(), 1).then().statusCode(400);
        room.put("coverPhoto", "");
        items.removeAll();
        for (int i = 0; i < 10; i++) {
            items.addObject().put("id", "photo-" + i).put("kind", "memory").put("x", i).put("z", 0)
                    .put("rotation", 0).put("photo", "data:image/png;base64," + "A".repeat(219_000));
        }
        save(leader, room.toString(), 1).then().statusCode(400);
        request(leader).get(path()).then().statusCode(200).body("data.revision", equalTo(1));
    }

    @Test
    @DisplayName("v9 공간은 모든 테마의 공용 에셋과 기존 층 배치를 저장하고 다시 읽는다")
    void savesVersionNineSharedAssetsAcrossAllTemplates() throws Exception {
        // Given
        var catalog = mapper.readTree(Files.readString(Path.of("src/test/resources/group-space-v9-catalog.json")));
        ObjectNode room = (ObjectNode) mapper.readTree(ROOM);
        room.put("version", 9);
        ArrayNode items = (ArrayNode) room.get("items");
        items.removeAll();
        for (var kind : catalog.get("kinds")) {
            items.addObject().put("id", "asset-" + kind.asString()).put("kind", kind.asString())
                    .put("x", 0).put("z", 0).put("rotation", 1).put("color", "#987654");
        }
        long revision = 0;
        for (var template : catalog.get("templates")) {
            int level = template.asString().equals("lounge") ? 0 : 1;
            room.put("template", template.asString());
            room.put("theme", template.asString().equals("band") ? "rehearsal"
                    : template.asString().equals("photo") ? "gallery" : "studio");
            ((ObjectNode) items.get(0)).put("level", level);
            // When
            save(leader, room.toString(), revision).then().statusCode(200);
            revision++;
            // Then
            request(member).get(path()).then().statusCode(200)
                    .body("data.room.version", equalTo(9))
                    .body("data.room.template", equalTo(template.asString()))
                    .body("data.room.items[0].level", equalTo(level))
                    .body("data.room.items.size()", equalTo(catalog.get("kinds").size()))
                    .body("data.revision", equalTo((int) revision));
        }
    }

    @Test
    @DisplayName("기본 아지트의 2층 배치는 v12에서만 저장할 수 있다")
    void savesSecondFloorFurnitureForCurrentDefaultClubhouse() {
        ObjectNode room = (ObjectNode) mapper.readTree(ROOM);
        room.put("version", 8).put("template", "lounge");
        ((ObjectNode) room.get("items").get(0)).put("level", 1);
        save(leader, room.toString(), 0).then().statusCode(400);

        room.put("version", 11);
        save(leader, room.toString(), 0).then().statusCode(400);
        room.put("version", 12).put("template", "boardgame");
        save(leader, room.toString(), 0).then().statusCode(400);
        room.put("template", "lounge");
        save(leader, room.toString(), 0).then().statusCode(200);
        request(member).get(path()).then().statusCode(200)
                .body("data.room.version", equalTo(12))
                .body("data.room.items[0].level", equalTo(1));
    }

    @Test
    @DisplayName("공통 기능 에셋은 v9에서 이동 배치를 보존하고 삭제해도 공지 내용은 유지한다")
    void preservesCommonAssetPlacementAndNoticeAfterAssetRemoval() throws Exception {
        // Given
        ObjectNode room = (ObjectNode) mapper.readTree(ROOM);
        room.put("version", 9);
        ArrayNode items = (ArrayNode) room.get("items");
        items.addObject().put("id", "activity-board").put("kind", "activityBoard")
                .put("x", 2.5).put("z", -3.25).put("rotation", 3).put("color", "#987654");
        items.addObject().put("id", "club-dashboard").put("kind", "clubDashboard")
                .put("x", -4.5).put("z", 1.25).put("rotation", 1);

        // When
        save(leader, room.toString(), 0).then().statusCode(200);

        // Then
        request(member).get(path()).then().statusCode(200)
                .body("data.room.items[1].kind", equalTo("activityBoard"))
                .body("data.room.items[1].x", equalTo(2.5f))
                .body("data.room.items[1].z", equalTo(-3.25f))
                .body("data.room.items[1].rotation", equalTo(3))
                .body("data.room.items[1].color", equalTo("#987654"))
                .body("data.room.items[2].kind", equalTo("clubDashboard"));
        room.put("version", 8);
        save(leader, room.toString(), 1).then().statusCode(400);
        room.put("version", 9);
        items.removeAll();
        save(leader, room.toString(), 1).then().statusCode(200);
        request(member).get(path()).then().statusCode(200)
                .body("data.room.items.size()", equalTo(0))
                .body("data.room.notice", equalTo("이번 주 모임"));
    }

    @Test
    @DisplayName("v9 공간은 160개까지 저장하고 이전 문서 한도와 알 수 없는 필드를 거절한다")
    void preservesVersionedCapacityAndStrictDocumentContract() {
        // Given
        ObjectNode room = (ObjectNode) mapper.readTree(ROOM);
        room.put("version", 9).put("template", "study").put("theme", "studio");
        ArrayNode items = (ArrayNode) room.get("items");
        items.removeAll();
        for (int index = 0; index < 160; index++) {
            items.addObject().put("id", "plant-" + index).put("kind", "plant")
                    .put("x", 0).put("z", 0).put("rotation", 0);
        }
        // When / Then
        save(leader, room.toString(), 0).then().statusCode(200);
        items.addObject().put("id", "overflow").put("kind", "plant").put("x", 0).put("z", 0).put("rotation", 0);
        save(leader, room.toString(), 1).then().statusCode(400);
        items.remove(160);
        room.put("version", 8).put("template", "boardgame").put("theme", "wood");
        save(leader, room.toString(), 1).then().statusCode(400);
        room.put("version", 9);
        ((ObjectNode) items.get(0)).put("mount", "ceiling");
        save(leader, room.toString(), 1).then().statusCode(400);
        ((ObjectNode) items.get(0)).remove("mount");
        ((ObjectNode) items.get(0)).put("kind", "unknownAsset");
        save(leader, room.toString(), 1).then().statusCode(400);
        ((ObjectNode) items.get(0)).put("kind", "plant").put("level", 2);
        room.put("template", "lounge");
        save(leader, room.toString(), 1).then().statusCode(400);
        request(member).get(path()).then().statusCode(200).body("data.revision", equalTo(1))
                .body("data.room.items.size()", equalTo(160));
    }

    @Test
    @DisplayName("야외 분위기를 저장하고 방문자도 같은 설정을 조회한다")
    void persistsOutdoorAtmosphereAndPreservesLegacyRoom() {
        // Given
        ObjectNode room = (ObjectNode) mapper.readTree(ROOM);
        room.put("version", 9);
        ObjectNode atmosphere = (ObjectNode) room.get("atmosphere");
        ObjectNode outdoors = atmosphere.putObject("outdoors");
        outdoors.put("mode", "fixed").put("phase", "night").put("weather", "snow");

        // When / Then
        save(leader, room.toString(), 0).then().statusCode(200);
        given().get(path()).then().statusCode(200)
                .body("data.room.atmosphere.outdoors.mode", equalTo("fixed"))
                .body("data.room.atmosphere.outdoors.phase", equalTo("night"))
                .body("data.room.atmosphere.outdoors.weather", equalTo("snow"));
        outdoors.put("mode", "live").put("phase", "day").put("weather", "clear");
        save(leader, room.toString(), 1).then().statusCode(200);
        outdoors.put("mode", "custom").put("phase", "dusk").put("weather", "cloudy");
        save(leader, room.toString(), 2).then().statusCode(200);
        save(leader, ROOM, 3).then().statusCode(200);
        request(member).get(path()).then().statusCode(200)
                .body("data.room.atmosphere.outdoors", nullValue())
                .body("data.room.atmosphere.ambient", equalTo(70));
    }

    @Test
    @DisplayName("잘못되거나 일부만 있는 야외 분위기는 저장하지 않는다")
    void rejectsInvalidOutdoorAtmosphereWithoutSaving() {
        // Given
        ObjectNode room = (ObjectNode) mapper.readTree(ROOM);
        ObjectNode atmosphere = (ObjectNode) room.get("atmosphere");
        List<String> invalid = List.of(
                "null", "[]", "{}",
                "{\"mode\":\"live\",\"phase\":\"day\"}",
                "{\"mode\":\"invalid\",\"phase\":\"day\",\"weather\":\"clear\"}",
                "{\"mode\":\"fixed\",\"phase\":\"noon\",\"weather\":\"clear\"}",
                "{\"mode\":\"fixed\",\"phase\":\"day\",\"weather\":\"storm\"}",
                "{\"mode\":\"live\",\"phase\":\"day\",\"weather\":\"clear\",\"extra\":true}");

        // When / Then
        for (String value : invalid) {
            atmosphere.set("outdoors", mapper.readTree(value));
            save(leader, room.toString(), 0).then().statusCode(400)
                    .body("error.code", equalTo("INVALID_PARAMETER"));
        }
        request(leader).get(path()).then().statusCode(200).body("data.revision", equalTo(0));
    }

    private RequestSpecification request(Member caller) {
        return given().cookie(cookies.accessTokenName(), tokens.issue(caller.getId()).value())
                .cookie("XSRF-TOKEN", csrf).header("X-XSRF-TOKEN", csrf).contentType("application/json");
    }
    @DisplayName("v10과 v11 전체 프리셋은 야외 설정과 에셋 부착 정보를 함께 보존한다")
    @Test
    void savesCompletePresetsWithOutdoorsWithoutRewriting() throws Exception {
        long revision = 0;
        for (int version : List.of(10, 11)) {
            try (var input = getClass().getResourceAsStream("/group-space-v" + version + "-presets.json")) {
                var presets = mapper.readTree(input);
                for (String theme : List.of("climbing", "boardgame", "dining", "band", "study", "photo")) {
                    ObjectNode room = (ObjectNode) presets.get(theme).deepCopy();
                    ((ObjectNode) room.get("atmosphere")).putObject("outdoors")
                            .put("mode", "fixed").put("phase", "night").put("weather", "snow");
                    save(leader, room.toString(), revision++).then().statusCode(200);
                    String response = request(member).get(path()).then().statusCode(200)
                            .body("data.revision", equalTo((int) revision)).extract().asString();
                    assertThat(mapper.readTree(response).get("data").get("room")).isEqualTo(room);
                    given().get(path()).then().statusCode(200)
                            .body("data.room.version", equalTo(version))
                            .body("data.room.atmosphere.outdoors.weather", equalTo("snow"));
                }
            }
        }
    }

    private io.restassured.response.Response save(Member caller, String room, long revision) {
        return request(caller).body(body(room, revision)).put(path());
    }
    private String body(String room, long revision) { return "{\"room\":" + room + ",\"expectedRevision\":" + revision + "}"; }
    private String path() { return "/groups/" + group.getId() + "/space"; }
}

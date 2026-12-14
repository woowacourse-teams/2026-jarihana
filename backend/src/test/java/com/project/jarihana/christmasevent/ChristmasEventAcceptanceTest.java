package com.project.jarihana.christmasevent;

import static com.project.jarihana.support.TestSupportConfig.FIXED_NOW;
import static io.restassured.RestAssured.given;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.nullValue;

import com.project.jarihana.auth.config.AuthCookieProperties;
import com.project.jarihana.auth.token.AccessTokenProvider;
import com.project.jarihana.group.domain.Group;
import com.project.jarihana.group.domain.RecurringGroupSchedule;
import com.project.jarihana.group.query.repository.GroupJpaRepository;
import com.project.jarihana.group.query.repository.GroupMemberJpaRepository;
import com.project.jarihana.groupmember.domain.GroupMember;
import com.project.jarihana.member.command.repository.MemberRepository;
import com.project.jarihana.member.domain.Course;
import com.project.jarihana.member.domain.Member;
import com.project.jarihana.support.IntegrationTestSupport;
import io.restassured.specification.RequestSpecification;
import io.restassured.response.Response;
import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.postgresql.PGConnection;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

class ChristmasEventAcceptanceTest extends IntegrationTestSupport {
    @Autowired MemberRepository members;
    @Autowired GroupJpaRepository groups;
    @Autowired GroupMemberJpaRepository memberships;
    @Autowired AccessTokenProvider tokens;
    @Autowired AuthCookieProperties cookies;
    @Autowired JdbcTemplate jdbc;
    private Member leader;
    private Member crew;
    private Member outsider;
    private Group group;
    private String csrf;

    @BeforeEach
    void fixtures() {
        leader = members.save(Member.create("산타", 8, "christmas-leader", Course.BACKEND));
        crew = members.save(Member.create("루돌프", 8, "christmas-crew", Course.FRONTEND));
        outsider = members.save(Member.create("눈꽃", 8, "christmas-outsider", Course.BACKEND));
        group = createGroup("크리스마스 모임");
        memberships.save(GroupMember.createLeader(group, leader, FIXED_NOW));
        memberships.save(GroupMember.createMember(group, crew, FIXED_NOW));
        csrf = given().get("/groups?size=1").cookie("XSRF-TOKEN");
    }

    @Test
    @DisplayName("다른 방문자도 아지트 조회에서 모임이 연 선물 상자 ID를 받는다")
    void exposesOpenedGiftIdsToVisitors() {
        jdbc.update("""
                INSERT INTO group_space (group_id, room_json, blueprint_template_key, blueprint_version, revision, created_at, updated_at)
                VALUES (?, '{"template":"startrack-christmas","version":8}', 'startrack-christmas', 20, 1, now(), now())
                """, group.getId());
        action(leader, "FIND_GIFT", "gift-1").then().statusCode(200).body("data.outcome", equalTo("GIFT_FOUND"));
        action(crew, "FIND_GIFT", "gift-1").then().statusCode(200)
                .body("data.outcome", equalTo("GIFT_ALREADY_FOUND"))
                .body("data.state.myGiftIds", equalTo(List.of()));

        given().get("/groups/" + group.getId() + "/space").then().statusCode(200)
                .body("data.openedGiftIds", equalTo(List.of("gift-1")))
                .body("data.blueprintRef.version", equalTo(20))
                .body("data.geometry.proximityHighlights", equalTo(Map.of(
                        "christmas:tree", 8.4f, "christmas:snowman", 4.2f,
                        "christmas:gift", 4.2f, "christmas:notice-board", 5.6f)));
        request(outsider).get(path()).then().statusCode(403);
    }

    @Test
    @DisplayName("선물은 모임별 최초 발견만 기록하고 발견 개수로 순위를 계산한다")
    void recordsEachGiftOncePerGroup() {
        // Given / When
        action(leader, "FIND_GIFT", "gift-1").then().statusCode(200)
                .body("data.outcome", equalTo("GIFT_FOUND"));
        action(leader, "FIND_GIFT", "gift-1").then().statusCode(200)
                .body("data.outcome", equalTo("GIFT_ALREADY_FOUND"));
        action(crew, "FIND_GIFT", "gift-20").then().statusCode(200);
        action(crew, "FIND_GIFT", "gift-19").then().statusCode(200);
        action(crew, "FIND_GIFT", "gift-1").then().statusCode(200)
                .body("data.outcome", equalTo("GIFT_ALREADY_FOUND"))
                .body("data.state.myGiftIds", equalTo(List.of("gift-20", "gift-19")));
        // Then
        request(leader).get(path()).then().statusCode(200)
                .body("data.myGiftIds", equalTo(List.of("gift-1")))
                .body("data.giftRanking[0].nickname", equalTo("루돌프"))
                .body("data.giftRanking[0].count", equalTo(2))
                .body("data.giftRanking[0].giftIds", equalTo(List.of("gift-20", "gift-19")))
                .body("data.giftRanking[1].giftIds", equalTo(List.of("gift-1")))
                .body("data.giftRanking[1].rank", equalTo(2));
        Group another = createGroup("다른 모임");
        memberships.save(GroupMember.createLeader(another, leader, FIXED_NOW));
        request(leader).get("/groups/" + another.getId() + "/christmas-event").then().statusCode(200)
                .body("data.myGiftIds", equalTo(List.of())).body("data.giftRanking", equalTo(List.of()));
        request(leader).body(Map.of("type", "FIND_GIFT", "targetId", "gift-1"))
                .post("/groups/" + another.getId() + "/christmas-event/actions").then().statusCode(200)
                .body("data.outcome", equalTo("GIFT_FOUND"))
                .body("data.state.giftRanking.size()", equalTo(1))
                .body("data.state.giftRanking[0].giftIds", equalTo(List.of("gift-1")));
        request(leader).get(path()).then().statusCode(200)
                .body("data.giftRanking[0].giftIds", equalTo(List.of("gift-20", "gift-19")))
                .body("data.giftRanking[1].giftIds", equalTo(List.of("gift-1")));
        assertThat(jdbc.queryForObject("select count(*) from group_christmas_action", Long.class)).isEqualTo(4);
    }

    @Test
    @DisplayName("확장 도면에 배치된 새 선물을 열어도 기존에 열린 선물과 발견자가 유지된다")
    void opensOnlyNewGiftsPlacedOnTheAssignedBlueprintAndKeepsExistingDiscoveries() {
        // Given
        jdbc.update("""
                INSERT INTO group_space (group_id, room_json, blueprint_template_key, blueprint_version, revision, created_at, updated_at)
                VALUES (?, '{"template":"startrack-christmas","version":8}', 'startrack-christmas', 20, 1, now(), now())
                """, group.getId());
        action(leader, "FIND_GIFT", "gift-20").then().statusCode(200)
                .body("data.outcome", equalTo("GIFT_FOUND"));
        action(leader, "CHECK_SNOWMAN", "snowman-wanted").then().statusCode(200)
                .body("data.outcome", equalTo("SNOWMAN_WON"));
        action(crew, "FIND_GIFT", "gift-40").then().statusCode(400);
        jdbc.update("""
                INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
                SELECT template_key, 243, geometry_schema_version, jsonb_set(geometry, '{christmasEvent,gifts}',
                    (geometry #> '{christmasEvent,gifts}') || (SELECT jsonb_agg(
                        jsonb_build_object('id', 'gift-' || number, 'x', number, 'z', 1) ORDER BY number)
                        FROM generate_series(21, 40) AS number))
                FROM space_blueprint WHERE template_key = 'startrack-christmas' AND blueprint_version = 20
                ON CONFLICT DO NOTHING
                """);
        jdbc.update("""
                INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
                SELECT template_key, 243, spawn, default_room
                FROM space_blueprint_runtime WHERE template_key = 'startrack-christmas' AND blueprint_version = 20
                ON CONFLICT DO NOTHING
                """);
        jdbc.update("UPDATE group_space SET blueprint_version = 243, revision = 2 WHERE group_id = ?", group.getId());

        // When
        var discovery = action(crew, "FIND_GIFT", "gift-40");

        // Then
        discovery.then().statusCode(200).body("data.outcome", equalTo("GIFT_FOUND"))
                .body("data.state.myGiftIds", equalTo(List.of("gift-40")))
                .body("data.state.giftRanking[0].giftIds", equalTo(List.of("gift-20")))
                .body("data.state.giftRanking[1].giftIds", equalTo(List.of("gift-40")))
                .body("data.state.snowmanWinners.'snowman-wanted'.nickname", equalTo("산타"));
        action(leader, "FIND_GIFT", "gift-40").then().statusCode(200)
                .body("data.outcome", equalTo("GIFT_ALREADY_FOUND"))
                .body("data.state.myGiftIds", equalTo(List.of("gift-20")));
        action(leader, "FIND_GIFT", "gift-41").then().statusCode(400);
        given().get("/groups/" + group.getId() + "/space").then().statusCode(200)
                .body("data.openedGiftIds", equalTo(List.of("gift-20", "gift-40")));
    }

    @Test
    @DisplayName("새 선물과 수배 눈사람의 발견만 아지트에 알린다")
    void notifiesOnlyNewDiscoveries() throws Exception {
        try (var connection = jdbc.getDataSource().getConnection(); var statement = connection.createStatement()) {
            statement.execute("LISTEN jarihana_space_change");
            var listener = connection.unwrap(PGConnection.class);

            action(leader, "FIND_GIFT", "gift-1").then().statusCode(200);
            action(crew, "FIND_GIFT", "gift-1").then().statusCode(200)
                    .body("data.outcome", equalTo("GIFT_ALREADY_FOUND"));
            action(leader, "CHECK_SNOWMAN", "snowman-1").then().statusCode(200);
            action(leader, "CHECK_SNOWMAN", "snowman-wanted").then().statusCode(200);
            action(crew, "CHECK_SNOWMAN", "snowman-wanted").then().statusCode(200);

            assertThat(listener.getNotifications(1000))
                    .extracting(notification -> notification.getParameter())
                    .containsExactly("christmas-discovery:" + group.getId() + ":gift-1",
                            "christmas-discovery:" + group.getId() + ":snowman-wanted");
            statement.execute("UNLISTEN jarihana_space_change");
        }
    }

    @Test
    @DisplayName("수배 눈사람은 동시 지목에도 한 명만 최초 발견자가 된다")
    void choosesOneSnowmanWinnerUnderConcurrentRequests() throws Exception {
        // Given
        action(leader, "CHECK_SNOWMAN", "snowman-1").then().statusCode(200)
                .body("data.outcome", equalTo("SNOWMAN_WRONG")).body("data.state.snowmanWinner", nullValue());
        CountDownLatch start = new CountDownLatch(1);
        // When
        try (var executor = Executors.newFixedThreadPool(2)) {
            var first = executor.submit(() -> { start.await(); return action(leader, "CHECK_SNOWMAN", "snowman-wanted")
                    .then().statusCode(200).extract().path("data.outcome"); });
            var second = executor.submit(() -> { start.await(); return action(crew, "CHECK_SNOWMAN", "snowman-wanted")
                    .then().statusCode(200).extract().path("data.outcome"); });
            start.countDown();
            // Then
            assertThat(List.of(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder("SNOWMAN_WON", "SNOWMAN_ALREADY_FOUND");
        }
        assertThat(jdbc.queryForObject("select count(*) from group_christmas_action where action_type='CHECK_SNOWMAN'", Long.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("모임 도면의 수배 눈사람마다 최초 발견을 따로 기록한다")
    void recordsFirstFinderForEachWantedSnowman() {
        // Given
        jdbc.update("""
                INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
                SELECT 'startrack-christmas', 241, geometry_schema_version,
                       geometry || '{"christmasEvent":{"snowmen":[
                         {"id":"snowman-wanted"},
                         {"id":"snowman-wanted-star","wantedPoster":{"title":"금빛 별 눈사람","clues":["금빛 별"],"portrait":"star.png"}},
                         {"id":"snowman-wanted-hat","wantedPoster":{"title":"실크햇 눈사람","clues":["실크햇"],"portrait":"hat.png"}},
                         {"id":"snowman-wanted-decoy"}
                       ]}}'::jsonb
                FROM space_blueprint WHERE template_key = 'startrack' AND blueprint_version = 11
                ON CONFLICT DO NOTHING
                """);
        jdbc.update("""
                INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn)
                VALUES ('startrack-christmas', 241, '{"x":0,"z":0}'::jsonb)
                ON CONFLICT DO NOTHING
                """);
        action(leader, "CHECK_SNOWMAN", "snowman-wanted-star").then().statusCode(200)
                .body("data.outcome", equalTo("SNOWMAN_WRONG"));
        jdbc.update("""
                INSERT INTO group_space (group_id, room_json, blueprint_template_key, blueprint_version, revision, created_at, updated_at)
                VALUES (?, '{"template":"startrack-christmas","version":8}', 'startrack-christmas', 241, 1, now(), now())
                """, group.getId());

        // When / Then
        action(leader, "CHECK_SNOWMAN", "snowman-wanted-missing").then().statusCode(200)
                .body("data.outcome", equalTo("SNOWMAN_WRONG"));
        action(leader, "CHECK_SNOWMAN", "snowman-wanted-decoy").then().statusCode(200)
                .body("data.outcome", equalTo("SNOWMAN_WRONG"));
        action(leader, "CHECK_SNOWMAN", "snowman-wanted-star").then().statusCode(200)
                .body("data.outcome", equalTo("SNOWMAN_WON"))
                .body("data.state.snowmanWinner", nullValue())
                .body("data.state.snowmanWinners.'snowman-wanted-star'.nickname", equalTo("산타"));
        action(crew, "CHECK_SNOWMAN", "snowman-wanted-star").then().statusCode(200)
                .body("data.outcome", equalTo("SNOWMAN_ALREADY_FOUND"));
        action(crew, "CHECK_SNOWMAN", "snowman-wanted-hat").then().statusCode(200)
                .body("data.outcome", equalTo("SNOWMAN_WON"));
        action(crew, "CHECK_SNOWMAN", "snowman-wanted").then().statusCode(200)
                .body("data.outcome", equalTo("SNOWMAN_WON"));

        request(leader).get(path()).then().statusCode(200)
                .body("data.snowmanWinners.size()", equalTo(3))
                .body("data.snowmanWinners.'snowman-wanted-star'.nickname", equalTo("산타"))
                .body("data.snowmanWinners.'snowman-wanted-hat'.nickname", equalTo("루돌프"))
                .body("data.snowmanWinners.'snowman-wanted'.nickname", equalTo("루돌프"))
                .body("data.snowmanWinner.nickname", equalTo("루돌프"));
    }

    @Test
    @DisplayName("내 장식과 편지는 함께 수정하고 충돌을 거부하며 제거한 자리를 다시 쓸 수 있다")
    void savesMovesAndRemovesOwnOrnamentWithoutOverwritingAnotherMember() {
        // Given
        saveOrnament(leader, "r4-01", "bell", "함께해 줘서 고마워요!\n메리 크리스마스").then().statusCode(200)
                .body("data.state.ornaments[0].author", equalTo("산타"));
        // When / Then
        saveOrnament(crew, "r4-01", "cane", "다른 글").then().statusCode(409);
        saveOrnament(leader, "r8-03", "light", "옮긴 편지").then().statusCode(200)
                .body("data.state.ornaments.size()", equalTo(1))
                .body("data.state.ornaments[0].slot", equalTo("r8-03"))
                .body("data.state.ornaments[0].type", equalTo("light"))
                .body("data.state.ornaments[0].message", equalTo("옮긴 편지"));
        saveOrnament(crew, "r4-01", "gift", "").then().statusCode(200);
        request(leader).body(Map.of("type", "REMOVE_ORNAMENT")).post(path() + "/actions").then().statusCode(200);
        request(leader).body(Map.of("type", "REMOVE_ORNAMENT")).post(path() + "/actions").then().statusCode(200);
        saveOrnament(leader, "r8-03", "bell", "다시 달아요").then().statusCode(200)
                .body("data.state.ornaments.size()", equalTo(2)).body("data.state.ornaments.message", hasItem("다시 달아요"));
        assertThat(jdbc.queryForObject("select count(*) from group_christmas_action where action_type='SAVE_ORNAMENT'", Long.class)).isEqualTo(2);
    }

    @Test
    @DisplayName("편지 장식은 글을 작성해야 달 수 있다")
    void savesStandaloneLetterWithNonBlankMessage() {
        // Given / When / Then
        saveOrnament(leader, "r4-01", "letter", "   ").then().statusCode(400);
        saveOrnament(leader, "r4-01", "letter", "  메리 크리스마스!  ").then().statusCode(200)
                .body("data.state.ornaments.size()", equalTo(1))
                .body("data.state.ornaments[0].type", equalTo("letter"))
                .body("data.state.ornaments[0].message", equalTo("메리 크리스마스!"));
        saveOrnament(leader, "r4-01", "letter", "").then().statusCode(400);
        request(leader).get(path()).then().statusCode(200)
                .body("data.ornaments[0].message", equalTo("메리 크리스마스!"));
    }

    @Test
    @DisplayName("잘못된 입력과 외부 회원의 접근은 기존 이벤트 기록을 바꾸지 않는다")
    void rejectsInvalidPayloadsAndUnauthorizedAccess() {
        // Given / When / Then
        given().get(path()).then().statusCode(401);
        request(outsider).get(path()).then().statusCode(403);
        action(outsider, "FIND_GIFT", "gift-1").then().statusCode(403);
        action(leader, "FIND_GIFT", "gift-21").then().statusCode(400);
        action(leader, "CHECK_SNOWMAN", "gift-1").then().statusCode(400);
        saveOrnament(leader, "r8-04", "bell", "실패").then().statusCode(400);
        saveOrnament(leader, "r4-01", "unknown", "실패").then().statusCode(400);
        saveOrnament(leader, "r4-01", "bell", "가".repeat(121)).then().statusCode(400);
        request(leader).body("{}").post(path() + "/actions").then().statusCode(400);
        assertThat(jdbc.queryForObject("select count(*) from group_christmas_action", Long.class)).isZero();
    }

    @Test
    @DisplayName("서로 다른 회원이 같은 선물이나 같은 가지에 동시에 요청해도 한 기록만 남긴다")
    void serializesRepeatedGiftAndCompetingOrnamentRequests() throws Exception {
        // Given
        CountDownLatch giftStart = new CountDownLatch(1);
        try (var executor = Executors.newFixedThreadPool(2)) {
            // When
            var firstGift = executor.submit(() -> { giftStart.await(); return action(leader, "FIND_GIFT", "gift-1")
                    .then().statusCode(200).extract().path("data.outcome"); });
            var secondGift = executor.submit(() -> { giftStart.await(); return action(crew, "FIND_GIFT", "gift-1")
                    .then().statusCode(200).extract().path("data.outcome"); });
            giftStart.countDown();
            // Then
            assertThat(List.of(firstGift.get(15, TimeUnit.SECONDS), secondGift.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder("GIFT_FOUND", "GIFT_ALREADY_FOUND");
            CountDownLatch ornamentStart = new CountDownLatch(1);
            var firstOrnament = executor.submit(() -> { ornamentStart.await(); return saveOrnament(leader, "r4-01", "bell", "산타 편지").statusCode(); });
            var secondOrnament = executor.submit(() -> { ornamentStart.await(); return saveOrnament(crew, "r4-01", "cane", "루돌프 편지").statusCode(); });
            ornamentStart.countDown();
            assertThat(List.of(firstOrnament.get(15, TimeUnit.SECONDS), secondOrnament.get(15, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(200, 409);
        }
        assertThat(jdbc.queryForObject("select count(*) from group_christmas_action", Long.class)).isEqualTo(2);
    }

    @Test
    @DisplayName("종료된 모임의 조회와 행동을 막고 이미 기록한 발견은 보존한다")
    void rejectsEndedGroupWithoutChangingItsHistory() {
        // Given
        action(leader, "FIND_GIFT", "gift-1").then().statusCode(200);
        jdbc.update("update groups set status = 'ENDED' where id = ?", group.getId());
        // When / Then
        request(leader).get(path()).then().statusCode(409).body("error.code", equalTo("GROUP_ENDED"));
        action(leader, "FIND_GIFT", "gift-2").then().statusCode(409).body("error.code", equalTo("GROUP_ENDED"));
        assertThat(jdbc.queryForObject("select count(*) from group_christmas_action", Long.class)).isEqualTo(1);
    }

    private Group createGroup(String name) {
        return groups.save(Group.createStudy(name, "함께 꾸며요", null, null,
                RecurringGroupSchedule.of(Set.of(DayOfWeek.MONDAY), LocalTime.of(19, 0), LocalTime.of(21, 0)), FIXED_NOW));
    }

    private String path() { return "/groups/" + group.getId() + "/christmas-event"; }

    private RequestSpecification request(Member member) {
        return given().cookie(cookies.accessTokenName(), tokens.issue(member.getId()).value())
                .cookie("XSRF-TOKEN", csrf).header("X-XSRF-TOKEN", csrf).contentType("application/json");
    }

    private Response action(Member member, String type, String targetId) {
        return request(member).body(Map.of("type", type, "targetId", targetId)).post(path() + "/actions");
    }

    private Response saveOrnament(Member member, String slot, String type, String message) {
        return request(member).body(Map.of("type", "SAVE_ORNAMENT", "ornament", Map.of("slot", slot, "type", type, "message", message)))
                .post(path() + "/actions");
    }
}

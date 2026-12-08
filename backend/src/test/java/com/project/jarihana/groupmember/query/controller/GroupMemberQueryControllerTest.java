package com.project.jarihana.groupmember.query.controller;

import com.project.jarihana.group.domain.Group;
import com.project.jarihana.group.domain.RecurringGroupSchedule;
import com.project.jarihana.group.query.repository.GroupJpaRepository;
import com.project.jarihana.group.query.repository.GroupMemberJpaRepository;
import com.project.jarihana.groupmember.domain.GroupMember;
import com.project.jarihana.member.command.repository.MemberAvatarRepository;
import com.project.jarihana.member.command.repository.MemberRepository;
import com.project.jarihana.member.domain.AvatarAppearance;
import com.project.jarihana.member.domain.Bootcamp;
import com.project.jarihana.member.domain.BootcampStatus;
import com.project.jarihana.member.domain.Career;
import com.project.jarihana.member.domain.Course;
import com.project.jarihana.member.domain.Member;
import com.project.jarihana.member.domain.MemberAvatar;
import com.project.jarihana.member.domain.MemberField;
import com.project.jarihana.support.IntegrationTestSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Set;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;

class GroupMemberQueryControllerTest extends IntegrationTestSupport {

    private static final LocalDateTime JOINED_AT = LocalDateTime.of(2026, 8, 19, 10, 0);

    @Autowired
    private GroupJpaRepository groupRepository;

    @Autowired
    private GroupMemberJpaRepository groupMemberRepository;

    @Autowired
    private MemberRepository memberRepository;

    @Autowired
    private MemberAvatarRepository avatars;

    private Group group;

    @BeforeEach
    void setUp() {
        groupMemberRepository.deleteAllInBatch();
        groupRepository.deleteAllInBatch();

        group = groupRepository.save(Group.createStudy(
                "알고리즘 스터디",
                "함께 문제를 풉니다.",
                null,
                null,
                RecurringGroupSchedule.of(
                        Set.of(DayOfWeek.MONDAY),
                        LocalTime.of(19, 0),
                        LocalTime.of(21, 0)
                ),
                JOINED_AT.minusDays(1)
        ));
    }

    @DisplayName("인증 없이 그룹 구성원을 가입 최신순으로 커서 페이지 조회한다.")
    @Test
    void findsGroupMembersWithCursorPaginationWithoutAuthentication() {
        // Given
        Member leader = saveMember("가온", Course.BACKEND, "github-1");
        Member firstMember = saveMember("마루", Course.FRONTEND, "github-2");
        Member secondMember = saveMember("해음", Course.ANDROID, "github-3");
        groupMemberRepository.save(GroupMember.createLeader(group, leader, JOINED_AT));
        groupMemberRepository.save(GroupMember.createMember(group, firstMember, JOINED_AT.plusHours(1)));
        GroupMember latestMember = groupMemberRepository.save(
                GroupMember.createMember(group, secondMember, JOINED_AT.plusHours(1))
        );

        // When
        String nextCursor = given()
                .queryParam("size", 2)
                .when()
                .get("/groups/{groupId}/members", group.getId())
                .then()
                .statusCode(200)
                .body("success", equalTo(true))
                .body("data.items.size()", equalTo(2))
                .body("data.items[0].groupMemberId", equalTo(latestMember.getId().intValue()))
                .body("data.items[0].memberId", equalTo(secondMember.getId().intValue()))
                .body("data.items[0].crewName", equalTo("해음"))
                .body("data.items[0].generation", equalTo(8))
                .body("data.items[0].avatarUrl", equalTo("https://avatars.githubusercontent.com/u/github-3"))
                .body("data.items[0].course", equalTo("ANDROID"))
                .body("data.items[0].role", equalTo("MEMBER"))
                .body("data.items[0].joinedAt", equalTo("2026-08-19T11:00:00"))
                .body("data.hasNext", equalTo(true))
                .body("error", nullValue())
                .extract()
                .path("data.nextCursor");

        // Then
        given()
                .queryParam("cursor", nextCursor)
                .queryParam("size", 2)
                .when()
                .get("/groups/{groupId}/members", group.getId())
                .then()
                .statusCode(200)
                .body("data.items.size()", equalTo(1))
                .body("data.items[0].memberId", equalTo(leader.getId().intValue()))
                .body("data.items[0].role", equalTo("LEADER"))
                .body("data.nextCursor", nullValue())
                .body("data.hasNext", equalTo(false));
    }

    @DisplayName("아바타를 요청하면 해당 페이지의 저장된 외형만 공개 구성원 목록에 포함한다.")
    @Test
    void includesSavedAppearancesOnRequest() {
        // Given
        Member leader = saveMember("가온", Course.BACKEND, "avatar-leader");
        Member member = saveMember("마루", Course.FRONTEND, "avatar-member");
        groupMemberRepository.save(GroupMember.createLeader(group, leader, JOINED_AT));
        groupMemberRepository.save(GroupMember.createMember(group, member, JOINED_AT.plusHours(1)));
        avatars.save(MemberAvatar.of(leader.getId(), AvatarAppearance.basic()));

        // When & Then
        given()
                .get("/groups/{groupId}/members", group.getId())
                .then()
                .statusCode(200)
                .body("data.items[1]", not(hasKey("avatarAppearance")));

        given()
                .queryParam("includeAvatar", true)
                .get("/groups/{groupId}/members", group.getId())
                .then()
                .statusCode(200)
                .body("data.items[0]", not(hasKey("avatarAppearance")))
                .body("data.items[1].memberId", equalTo(leader.getId().intValue()))
                .body("data.items[1].avatarAppearance.version", equalTo(1))
                .body("data.items[1].avatarAppearance.outfit", equalTo("cream"));
    }

    @DisplayName("부트캠프와 현직자 구성원도 회원 유형과 함께 조회하고 기수와 과정은 비워 둔다.")
    @Test
    void findsAffiliationMembers() {
        // Given
        Member leader = saveMember("가온", Course.BACKEND, "github-1");
        Member bootcampMember = memberRepository.save(Member.createBootcamp(
                "도담", "github-2", Bootcamp.of("SSAFY", BootcampStatus.IN_PROGRESS, null), MemberField.BACKEND
        ));
        Member professionalMember = memberRepository.save(Member.createProfessional(
                "하나", "github-3", MemberField.FRONTEND, Career.YEARS_1_3, null
        ));
        groupMemberRepository.save(GroupMember.createLeader(group, leader, JOINED_AT));
        groupMemberRepository.save(GroupMember.createMember(group, bootcampMember, JOINED_AT.plusHours(1)));
        groupMemberRepository.save(GroupMember.createMember(group, professionalMember, JOINED_AT.plusHours(2)));

        // When & Then
        given()
                .when()
                .get("/groups/{groupId}/members", group.getId())
                .then()
                .statusCode(200)
                .body("data.items.size()", equalTo(3))
                .body("data.items[0].crewName", equalTo("하나"))
                .body("data.items[0].memberType", equalTo("PROFESSIONAL"))
                .body("data.items[0].generation", nullValue())
                .body("data.items[0].course", nullValue())
                .body("data.items[1].crewName", equalTo("도담"))
                .body("data.items[1].memberType", equalTo("BOOTCAMP"))
                .body("data.items[1].generation", nullValue());
    }

    @DisplayName("기본 멤버 구성원도 회원 유형과 함께 조회하고 기수와 과정은 비워 둔다.")
    @Test
    void findsBasicMembers() {
        // Given
        Member leader = saveMember("가온", Course.BACKEND, "github-1");
        Member basicMember = memberRepository.save(Member.createBasic("도담", "github-2"));
        groupMemberRepository.save(GroupMember.createLeader(group, leader, JOINED_AT));
        groupMemberRepository.save(GroupMember.createMember(group, basicMember, JOINED_AT.plusHours(1)));

        // When & Then
        given()
                .when()
                .get("/groups/{groupId}/members", group.getId())
                .then()
                .statusCode(200)
                .body("data.items.size()", equalTo(2))
                .body("data.items[0].crewName", equalTo("도담"))
                .body("data.items[0].memberType", equalTo("MEMBER"))
                .body("data.items[0].generation", nullValue())
                .body("data.items[0].course", nullValue());
    }

    private Member saveMember(String crewName, Course course, String githubId) {
        return memberRepository.save(Member.create(crewName, 8, githubId, course));
    }

    @DisplayName("Hard Delete된 그룹 구성원은 목록에서 제외한다.")
    @Test
    void excludesHardDeletedGroupMember() {
        // Given
        Member leader = saveMember("가온", Course.BACKEND, "github-4");
        Member leavingMember = saveMember("마루", Course.FRONTEND, "github-5");
        GroupMember savedLeader = groupMemberRepository.save(GroupMember.createLeader(group, leader, JOINED_AT));
        GroupMember savedLeavingMember = groupMemberRepository.save(
                GroupMember.createMember(group, leavingMember, JOINED_AT.plusHours(1))
        );
        groupMemberRepository.delete(savedLeavingMember);
        groupMemberRepository.flush();

        // When / Then
        given()
                .when()
                .get("/groups/{groupId}/members", group.getId())
                .then()
                .statusCode(200)
                .body("data.items.size()", equalTo(1))
                .body("data.items[0].groupMemberId", equalTo(savedLeader.getId().intValue()))
                .body("data.items[0].role", equalTo("LEADER"));
    }

    @DisplayName("존재하지 않는 그룹의 구성원 목록은 404를 반환한다.")
    @Test
    void rejectsUnknownGroup() {
        // Given / When / Then
        given()
                .when()
                .get("/groups/{groupId}/members", 999L)
                .then()
                .statusCode(404)
                .body("success", equalTo(false))
                .body("data", nullValue())
                .body("error.code", equalTo("GROUP_NOT_FOUND"))
                .body("error.message", equalTo("그룹을 찾을 수 없습니다."));
    }

    @DisplayName("범위를 벗어난 페이지 크기는 400을 반환한다.")
    @Test
    void rejectsInvalidSize() {
        // Given / When / Then
        given()
                .queryParam("size", 0)
                .when()
                .get("/groups/{groupId}/members", group.getId())
                .then()
                .statusCode(400)
                .body("success", equalTo(false))
                .body("error.code", equalTo("INVALID_PARAMETER"));
    }

    @DisplayName("형식이 잘못된 커서는 400을 반환한다.")
    @Test
    void rejectsInvalidCursor() {
        // Given / When / Then
        given()
                .queryParam("cursor", "invalid-cursor")
                .when()
                .get("/groups/{groupId}/members", group.getId())
                .then()
                .statusCode(400)
                .body("success", equalTo(false))
                .body("error.code", equalTo("INVALID_PARAMETER"));
    }
}

package com.project.jarihana.christmasevent.command.service;

import com.project.jarihana.christmasevent.command.repository.ChristmasActionRepository;
import com.project.jarihana.christmasevent.command.service.dto.ChristmasActionCommand;
import com.project.jarihana.christmasevent.domain.ChristmasAction;
import com.project.jarihana.christmasevent.domain.ChristmasActionType;
import com.project.jarihana.common.exception.BusinessException;
import com.project.jarihana.common.exception.ErrorCode;
import com.project.jarihana.group.command.repository.GroupCommandRepository;
import com.project.jarihana.group.domain.Group;
import com.project.jarihana.groupmember.command.repository.GroupMemberCommandRepository;
import com.project.jarihana.groupspace.command.repository.GroupSpaceCommandRepository;
import com.project.jarihana.groupspace.domain.GroupSpace;
import com.project.jarihana.groupspace.query.repository.SpaceBlueprintRepository;
import com.project.jarihana.member.domain.Member;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Optional;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;

@Service
@RequiredArgsConstructor
public class ChristmasEventCommandService {
    private static final int LEGACY_GIFT_COUNT = 20;

    private final GroupCommandRepository groups;
    private final GroupMemberCommandRepository memberships;
    private final GroupSpaceCommandRepository spaces;
    private final SpaceBlueprintRepository blueprints;
    private final ChristmasActionRepository actions;
    private final Clock clock;

    @Transactional
    public String performAction(long memberId, long groupId, ChristmasActionCommand command) {
        Group group = groups.findWithLockById(groupId)
                .orElseThrow(() -> new BusinessException(ErrorCode.GROUP_NOT_FOUND, "모임을 찾을 수 없습니다."));
        var membership = memberships.findByGroupIdAndMemberId(groupId, memberId)
                .orElseThrow(() -> new BusinessException(ErrorCode.GROUP_ACCESS_DENIED, "모임 구성원만 이벤트에 참여할 수 있습니다."));
        if (!group.isActive()) {
            throw new BusinessException(ErrorCode.GROUP_ENDED, "종료된 모임의 이벤트에는 참여할 수 없습니다.");
        }
        validateShape(command);
        return switch (command.type()) {
            case FIND_GIFT -> findGift(group, membership.getMember(), command.targetId());
            case CHECK_SNOWMAN -> checkSnowman(group, membership.getMember(), command.targetId());
            case SAVE_ORNAMENT -> saveOrnament(group, membership.getMember(), command);
            case REMOVE_ORNAMENT -> removeOrnament(groupId, memberId);
        };
    }

    private void validateShape(ChristmasActionCommand command) {
        if (command.type() == null) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "이벤트 행동을 선택해 주세요.");
        }
        boolean valid = switch (command.type()) {
            case FIND_GIFT -> command.ornament() == null && command.targetId() != null
                    && command.targetId().matches("gift-([1-9]|[1-3][0-9]|40)");
            case CHECK_SNOWMAN -> command.ornament() == null && command.targetId() != null
                    && command.targetId().matches("snowman-[a-z0-9-]{1,40}");
            case SAVE_ORNAMENT -> command.targetId() == null && command.ornament() != null;
            case REMOVE_ORNAMENT -> command.targetId() == null && command.ornament() == null;
        };
        if (!valid) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "이벤트 요청을 다시 확인해 주세요.");
        }
    }

    private String findGift(Group group, Member member, String giftId) {
        int giftNumber = Integer.parseInt(giftId.substring("gift-".length()));
        if (giftNumber > LEGACY_GIFT_COUNT && christmasPlacements(group.getId(), "gifts")
                .noneMatch(gift -> giftId.equals(gift.path("id").asString()))) {
            throw new BusinessException(ErrorCode.INVALID_PARAMETER, "이 모임 아지트에 배치되지 않은 선물입니다.");
        }
        if (actions.existsByGroupIdAndEventKeyAndActionTypeAndTargetId(
                group.getId(), ChristmasAction.EVENT_KEY, ChristmasActionType.FIND_GIFT, giftId)) {
            return "GIFT_ALREADY_FOUND";
        }
        actions.saveAndFlush(ChristmasAction.found(group, member, ChristmasActionType.FIND_GIFT, giftId, LocalDateTime.now(clock)));
        return "GIFT_FOUND";
    }

    private String checkSnowman(Group group, Member member, String snowmanId) {
        if (!isWantedSnowman(group.getId(), snowmanId)) {
            return "SNOWMAN_WRONG";
        }
        if (actions.existsByGroupIdAndEventKeyAndActionTypeAndTargetId(
                group.getId(), ChristmasAction.EVENT_KEY, ChristmasActionType.CHECK_SNOWMAN, snowmanId)) {
            return "SNOWMAN_ALREADY_FOUND";
        }
        actions.saveAndFlush(ChristmasAction.found(group, member, ChristmasActionType.CHECK_SNOWMAN, snowmanId, LocalDateTime.now(clock)));
        return "SNOWMAN_WON";
    }

    private boolean isWantedSnowman(long groupId, String snowmanId) {
        if (ChristmasAction.LEGACY_WANTED_SNOWMAN_ID.equals(snowmanId)) {
            return true;
        }
        if (!snowmanId.matches("snowman-wanted-[a-z0-9][a-z0-9-]{0,24}")) {
            return false;
        }
        return christmasPlacements(groupId, "snowmen")
                .anyMatch(snowman -> snowmanId.equals(snowman.path("id").asString())
                        && snowman.path("wantedPoster").isObject());
    }

    private Stream<JsonNode> christmasPlacements(long groupId, String collection) {
        return spaces.findByGroupId(groupId)
                .map(GroupSpace::blueprintRef)
                .filter(ref -> ref.templateKey().equals("startrack-christmas"))
                .map(blueprints::get)
                .stream()
                .flatMap(blueprint -> blueprint.geometry().path("christmasEvent").path(collection).valueStream());
    }

    private String saveOrnament(Group group, Member member, ChristmasActionCommand command) {
        if (actions.isSlotOccupied(group.getId(), ChristmasAction.EVENT_KEY, command.ornament().slot(), member.getId())) {
            throw new BusinessException(ErrorCode.REQUEST_CONFLICT, "다른 크루가 먼저 장식을 걸었어요. 다른 가지를 선택해 주세요.");
        }
        ChristmasAction next = findOwnAction(group.getId(), member.getId(), ChristmasActionType.SAVE_ORNAMENT, "tree")
                .map(current -> current.replaceOrnament(command.ornament()))
                .orElseGet(() -> ChristmasAction.decorate(group, member, command.ornament(), LocalDateTime.now(clock)));
        actions.saveAndFlush(next);
        return "ORNAMENT_SAVED";
    }

    private String removeOrnament(long groupId, long memberId) {
        findOwnAction(groupId, memberId, ChristmasActionType.SAVE_ORNAMENT, "tree")
                .filter(current -> current.getDeletedAt() == null)
                .ifPresent(current -> actions.saveAndFlush(current.removeOrnament(LocalDateTime.now(clock))));
        return "ORNAMENT_REMOVED";
    }

    private Optional<ChristmasAction> findOwnAction(long groupId, long memberId, ChristmasActionType type, String targetId) {
        return actions.findByGroupIdAndEventKeyAndMemberIdAndActionTypeAndTargetId(
                groupId, ChristmasAction.EVENT_KEY, memberId, type, targetId);
    }
}

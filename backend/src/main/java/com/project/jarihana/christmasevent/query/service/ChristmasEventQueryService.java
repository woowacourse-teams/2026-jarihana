package com.project.jarihana.christmasevent.query.service;

import com.project.jarihana.christmasevent.domain.ChristmasAction;
import com.project.jarihana.christmasevent.query.repository.ChristmasActionProjection;
import com.project.jarihana.christmasevent.query.repository.ChristmasEventQueryRepository;
import com.project.jarihana.christmasevent.query.service.dto.ChristmasEventResult;
import com.project.jarihana.christmasevent.query.service.dto.ChristmasEventResult.GiftRanking;
import com.project.jarihana.christmasevent.query.service.dto.ChristmasEventResult.Ornament;
import com.project.jarihana.christmasevent.query.service.dto.ChristmasEventResult.SnowmanWinner;
import com.project.jarihana.common.exception.BusinessException;
import com.project.jarihana.common.exception.ErrorCode;
import com.project.jarihana.group.domain.GroupStatus;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ChristmasEventQueryService {
    private final ChristmasEventQueryRepository events;

    public ChristmasEventResult findEvent(long groupId, long memberId) {
        var access = events.findAccess(groupId, memberId)
                .orElseThrow(() -> new BusinessException(ErrorCode.GROUP_NOT_FOUND, "모임을 찾을 수 없습니다."));
        if (access.membershipId() == null) {
            throw new BusinessException(ErrorCode.GROUP_ACCESS_DENIED, "모임 구성원만 이벤트를 볼 수 있습니다.");
        }
        if (access.status() != GroupStatus.ACTIVE) {
            throw new BusinessException(ErrorCode.GROUP_ENDED, "종료된 모임의 이벤트는 볼 수 없습니다.");
        }
        List<ChristmasActionProjection> actions = events.findActions(groupId, ChristmasAction.EVENT_KEY);
        List<String> myGifts = new ArrayList<>();
        Map<Long, List<ChristmasActionProjection>> giftsByMember = new HashMap<>();
        List<Ornament> ornaments = new ArrayList<>();
        Map<String, SnowmanWinner> snowmanWinners = new HashMap<>();
        for (var action : actions) {
            switch (action.actionType()) {
                case FIND_GIFT -> {
                    if (action.memberId() == memberId) myGifts.add(action.targetId());
                    giftsByMember.computeIfAbsent(action.memberId(), ignored -> new ArrayList<>()).add(action);
                }
                case CHECK_SNOWMAN -> snowmanWinners.put(action.targetId(), new SnowmanWinner(action.memberId(), action.nickname()));
                case SAVE_ORNAMENT -> ornaments.add(new Ornament(action.memberId(), action.nickname(),
                        action.slot(), action.ornamentType(), action.message()));
                case REMOVE_ORNAMENT -> throw new IllegalStateException("Removal is stored as a deleted ornament.");
            }
        }
        return new ChristmasEventResult(myGifts, rankings(giftsByMember), snowmanWinners, ornaments);
    }

    private List<GiftRanking> rankings(Map<Long, List<ChristmasActionProjection>> giftsByMember) {
        List<List<ChristmasActionProjection>> members = new ArrayList<>(giftsByMember.values());
        members.sort(Comparator.<List<ChristmasActionProjection>>comparingInt(List::size).reversed()
                .thenComparing(gifts -> gifts.getLast().createdAt()).thenComparingLong(gifts -> gifts.getLast().id()));
        List<GiftRanking> rankings = new ArrayList<>();
        for (var gifts : members) {
            var member = gifts.getFirst();
            List<String> giftIds = gifts.stream().map(ChristmasActionProjection::targetId).toList();
            rankings.add(new GiftRanking(member.memberId(), member.nickname(), gifts.size(), rankings.size() + 1, giftIds));
        }
        return rankings;
    }
}

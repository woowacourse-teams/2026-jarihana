package com.project.jarihana.christmasevent.command.repository;

import com.project.jarihana.christmasevent.domain.ChristmasAction;
import com.project.jarihana.christmasevent.domain.ChristmasActionType;
import java.util.Optional;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

public interface ChristmasActionRepository extends Repository<ChristmasAction, Long> {
    ChristmasAction saveAndFlush(ChristmasAction action);
    Optional<ChristmasAction> findByGroupIdAndEventKeyAndMemberIdAndActionTypeAndTargetId(
            long groupId, String eventKey, long memberId, ChristmasActionType actionType, String targetId);
    boolean existsByGroupIdAndEventKeyAndActionTypeAndTargetId(
            long groupId, String eventKey, ChristmasActionType actionType, String targetId);

    @Query("""
            select count(a) > 0 from ChristmasAction a
            where a.group.id = :groupId and a.eventKey = :eventKey and a.slot = :slot
              and a.member.id <> :memberId and a.deletedAt is null
            """)
    boolean isSlotOccupied(@Param("groupId") long groupId, @Param("eventKey") String eventKey,
                           @Param("slot") String slot, @Param("memberId") long memberId);
}

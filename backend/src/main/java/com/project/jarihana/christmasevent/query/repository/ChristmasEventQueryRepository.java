package com.project.jarihana.christmasevent.query.repository;

import com.project.jarihana.christmasevent.domain.ChristmasAction;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

public interface ChristmasEventQueryRepository extends Repository<ChristmasAction, Long> {
    @Query("""
            select new com.project.jarihana.christmasevent.query.repository.ChristmasEventAccessProjection(g.status, m.id)
            from Group g left join GroupMember m on m.group.id = g.id and m.member.id = :memberId
            where g.id = :groupId
            """)
    Optional<ChristmasEventAccessProjection> findAccess(@Param("groupId") long groupId, @Param("memberId") long memberId);

    @Query("""
            select new com.project.jarihana.christmasevent.query.repository.ChristmasActionProjection(
                a.id, a.member.id, a.member.crewName, a.actionType, a.targetId, a.slot, a.ornamentType, a.message, a.createdAt)
            from ChristmasAction a where a.group.id = :groupId and a.eventKey = :eventKey and a.deletedAt is null
            order by a.createdAt, a.id
            """)
    List<ChristmasActionProjection> findActions(@Param("groupId") long groupId, @Param("eventKey") String eventKey);

    @Query("""
            select distinct a.targetId from ChristmasAction a
            where a.group.id = :groupId and a.eventKey = :eventKey and a.deletedAt is null
                and a.actionType = com.project.jarihana.christmasevent.domain.ChristmasActionType.FIND_GIFT
            order by a.targetId
            """)
    List<String> findOpenedGiftIds(@Param("groupId") long groupId, @Param("eventKey") String eventKey);
}

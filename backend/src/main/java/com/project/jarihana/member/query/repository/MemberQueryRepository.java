package com.project.jarihana.member.query.repository;

import com.project.jarihana.member.domain.Member;
import com.project.jarihana.member.query.repository.dto.MemberProfileProjection;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface MemberQueryRepository extends Repository<Member, Long> {

    @Query("""
            select new com.project.jarihana.member.query.repository.dto.MemberProfileProjection(
                m.id, m.crewName, m.generation, m.memberType, m.course, m.githubId,
                m.bootcamp.name, m.bootcamp.status, m.bootcamp.cohort, m.field, m.career,
                m.company.name, m.company.visible
            )
            from Member m
            where m.id = :memberId
            """)
    Optional<MemberProfileProjection> findProfileById(@Param("memberId") Long memberId);

    @Query(value = """
            SELECT CAST(p.appearance AS text)
            FROM crew_avatar_preset p
            WHERE p.github_id = :githubId
              AND NOT EXISTS (SELECT 1 FROM member m WHERE m.github_id = p.github_id)
            """, nativeQuery = true)
    Optional<String> findSignupAvatarPreset(@Param("githubId") String githubId);
}

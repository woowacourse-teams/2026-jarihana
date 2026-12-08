package com.project.jarihana.christmasevent.domain;

import com.project.jarihana.common.domain.BaseEntity;
import com.project.jarihana.group.domain.Group;
import com.project.jarihana.member.domain.Member;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.LocalDateTime;
import java.util.Objects;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

@Getter
@Entity
@Table(name = "group_christmas_action")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ChristmasAction extends BaseEntity {
    public static final String EVENT_KEY = "christmas-2026";
    public static final String LEGACY_WANTED_SNOWMAN_ID = "snowman-wanted";
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "group_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Group group;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "member_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Member member;
    @Column(name = "event_key", nullable = false, length = 32)
    private String eventKey;
    @Enumerated(EnumType.STRING)
    @Column(name = "action_type", nullable = false, length = 24)
    private ChristmasActionType actionType;
    @Column(name = "target_id", nullable = false, length = 48)
    private String targetId;
    @Column(length = 8)
    private String slot;
    @Column(name = "ornament_type", length = 16)
    private String ornamentType;
    @Column(length = 120)
    private String message;
    private LocalDateTime deletedAt;

    private ChristmasAction(Long id, Group group, Member member, ChristmasActionType actionType, String targetId,
                            ChristmasOrnament ornament, LocalDateTime createdAt, LocalDateTime deletedAt) {
        super(createdAt);
        this.id = id;
        this.group = group;
        this.member = member;
        this.eventKey = EVENT_KEY;
        this.actionType = actionType;
        this.targetId = targetId;
        this.slot = ornament == null ? null : ornament.slot();
        this.ornamentType = ornament == null ? null : ornament.type();
        this.message = ornament == null ? null : ornament.message();
        this.deletedAt = deletedAt;
    }

    public static ChristmasAction found(Group group, Member member, ChristmasActionType type, String targetId, LocalDateTime now) {
        return new ChristmasAction(null, group, member, type, targetId, null, now, null);
    }

    public static ChristmasAction decorate(Group group, Member member, ChristmasOrnament ornament, LocalDateTime now) {
        return new ChristmasAction(null, group, member, ChristmasActionType.SAVE_ORNAMENT, "tree", ornament, now, null);
    }

    public ChristmasAction replaceOrnament(ChristmasOrnament ornament) {
        return new ChristmasAction(id, group, member, actionType, targetId, ornament, getCreatedAt(), null);
    }

    public ChristmasAction removeOrnament(LocalDateTime now) {
        return new ChristmasAction(id, group, member, actionType, targetId,
                new ChristmasOrnament(slot, ornamentType, message), getCreatedAt(), now);
    }

    @Override
    public boolean equals(Object other) {
        if (this == other) return true;
        return other instanceof ChristmasAction action && id != null && id.equals(action.id);
    }

    @Override
    public int hashCode() { return Objects.hashCode(id); }
}

package com.project.jarihana.christmasevent.query.repository;

import com.project.jarihana.group.domain.GroupStatus;

public record ChristmasEventAccessProjection(GroupStatus status, Long membershipId) {}

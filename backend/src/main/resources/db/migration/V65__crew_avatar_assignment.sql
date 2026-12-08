CREATE TABLE crew_avatar_campaign (
    id VARCHAR(64) PRIMARY KEY,
    target_count INTEGER NOT NULL CHECK (target_count > 0),
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    rolled_back_at TIMESTAMPTZ
);

CREATE TABLE crew_avatar_assignment (
    campaign_id VARCHAR(64) NOT NULL REFERENCES crew_avatar_campaign(id),
    member_id BIGINT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
    character_id VARCHAR(64) NOT NULL,
    previous_avatar JSONB,
    applied_avatar JSONB NOT NULL,
    PRIMARY KEY (campaign_id, member_id)
);

CREATE INDEX idx_crew_avatar_assignment_member ON crew_avatar_assignment (member_id);

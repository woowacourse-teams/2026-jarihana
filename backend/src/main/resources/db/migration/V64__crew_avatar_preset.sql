CREATE TABLE crew_avatar_preset (
    github_id VARCHAR(50) PRIMARY KEY REFERENCES crew_roster(github_id) ON DELETE CASCADE,
    character_id VARCHAR(64) NOT NULL UNIQUE,
    appearance JSONB NOT NULL CHECK (jsonb_typeof(appearance) = 'object')
);

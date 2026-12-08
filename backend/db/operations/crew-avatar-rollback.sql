-- Undo only unchanged rows from an applied campaign. Add -v apply=true only to commit.
\set ON_ERROR_STOP on
-- Recovery setup. Included after setting ON_ERROR_STOP.
\if :{?apply}
\else
    \set apply false
\endif
\if :{?campaign}
\else
    \set campaign ''
\endif

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TEMP TABLE crew_avatar_operation (
    campaign VARCHAR(64) NOT NULL CHECK (campaign ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
    apply BOOLEAN NOT NULL
) ON COMMIT DROP;
INSERT INTO crew_avatar_operation VALUES (:'campaign', :'apply');
SELECT apply AS persist_changes FROM crew_avatar_operation \gset

-- Use the same lock as the data migration. Preview leaves application and operation rows unlocked.
\if :persist_changes
    SELECT pg_advisory_xact_lock(hashtextextended('crew-avatar-operations', 0));
    \set member_lock 'FOR UPDATE OF m'
\else
    \set member_lock ''
\endif

CREATE TEMP TABLE crew_avatar_restore_members (member_id BIGINT PRIMARY KEY) ON COMMIT DROP;
INSERT INTO crew_avatar_restore_members
SELECT m.id
FROM member m
JOIN crew_avatar_assignment b ON b.member_id = m.id
JOIN crew_avatar_campaign c ON c.id = b.campaign_id
JOIN crew_avatar_operation o ON o.campaign = c.id
WHERE c.rolled_back_at IS NULL AND m.withdrawn_at IS NULL
ORDER BY m.id
:member_lock;

CREATE TEMP TABLE crew_avatar_restore ON COMMIT DROP AS
SELECT b.member_id, b.previous_avatar, (to_jsonb(a) = b.applied_avatar) IS TRUE AS unchanged
FROM crew_avatar_restore_members m
JOIN crew_avatar_assignment b USING (member_id)
JOIN crew_avatar_operation o ON o.campaign = b.campaign_id
LEFT JOIN member_avatar a USING (member_id);

SELECT o.campaign, (c.id IS NOT NULL) AS campaign_found, (c.rolled_back_at IS NOT NULL) AS already_rolled_back,
       (SELECT count(*) FROM crew_avatar_restore WHERE unchanged AND previous_avatar IS NOT NULL) AS would_restore,
       (SELECT count(*) FROM crew_avatar_restore WHERE unchanged AND previous_avatar IS NULL) AS would_remove,
       (SELECT count(*) FROM crew_avatar_restore WHERE NOT unchanged) AS skipped_changed_or_removed,
       CASE WHEN c.rolled_back_at IS NULL THEN coalesce(c.target_count, 0)
           - (SELECT count(*) FROM crew_avatar_restore) ELSE 0 END AS skipped_inactive
FROM crew_avatar_operation o LEFT JOIN crew_avatar_campaign c ON c.id = o.campaign;

\if :persist_changes
    CREATE TEMP TABLE crew_avatar_writes ON COMMIT DROP AS
    SELECT previous.*
    FROM crew_avatar_restore r
    CROSS JOIN LATERAL jsonb_populate_record(NULL::member_avatar, r.previous_avatar) previous
    WHERE r.unchanged AND r.previous_avatar IS NOT NULL;

    -- Restore avatar rows with their original timestamps.
    INSERT INTO member_avatar (
        member_id, version, hair, skin, hair_color, face, eyes, eyebrows, nose, mouth, glasses,
        outfit, shoes, shoe_color, hat, hat_color, bag, bag_color, handheld, details, created_at, updated_at
    )
    SELECT member_id, version, hair, skin, hair_color, face, eyes, eyebrows, nose, mouth, glasses,
           outfit, shoes, shoe_color, hat, hat_color, bag, bag_color, handheld, details, created_at, updated_at
    FROM crew_avatar_writes
    ON CONFLICT (member_id) DO UPDATE
    SET (version, hair, skin, hair_color, face, eyes, eyebrows, nose, mouth, glasses, outfit, shoes,
         shoe_color, hat, hat_color, bag, bag_color, handheld, details, created_at, updated_at)
        = (excluded.version, excluded.hair, excluded.skin, excluded.hair_color, excluded.face, excluded.eyes,
           excluded.eyebrows, excluded.nose, excluded.mouth, excluded.glasses, excluded.outfit, excluded.shoes,
           excluded.shoe_color, excluded.hat, excluded.hat_color, excluded.bag, excluded.bag_color, excluded.handheld,
           excluded.details, excluded.created_at, excluded.updated_at);

    DELETE FROM member_avatar a USING crew_avatar_restore r
    WHERE a.member_id = r.member_id AND r.unchanged AND r.previous_avatar IS NULL;

    UPDATE crew_avatar_campaign c SET rolled_back_at = now()
    FROM crew_avatar_operation o
    WHERE c.id = o.campaign AND c.rolled_back_at IS NULL;
    COMMIT;
\else
    ROLLBACK;
\endif

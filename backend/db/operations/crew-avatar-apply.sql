-- Existing-member application. Use -v campaign=... and add -v apply=true only to commit.
\set ON_ERROR_STOP on
\ir crew-avatar-options.sql

CREATE TEMP TABLE crew_avatar_targets (
    member_id BIGINT PRIMARY KEY,
    character_id VARCHAR(64) NOT NULL,
    appearance JSONB NOT NULL
) ON COMMIT DROP;

-- Use the same member-row lock as interactive avatar saves, then read old avatars in a new statement.
INSERT INTO crew_avatar_targets
SELECT m.id, p.character_id, p.appearance
FROM crew_avatar_preset p
JOIN member m ON m.github_id = p.github_id AND m.withdrawn_at IS NULL
CROSS JOIN crew_avatar_operation o
WHERE NOT EXISTS (SELECT 1 FROM crew_avatar_campaign c WHERE c.id = o.campaign)
ORDER BY m.id
:member_lock;

SELECT o.campaign, (c.id IS NOT NULL) AS campaign_already_applied,
       coalesce(c.target_count, 0) AS original_target_count,
       (SELECT count(*) FROM crew_avatar_targets) AS would_apply,
       (SELECT count(*) FROM crew_avatar_targets t JOIN member_avatar a USING (member_id)) AS has_previous_avatar,
       (SELECT count(*) FROM crew_avatar_preset p WHERE NOT EXISTS (
           SELECT 1 FROM member m WHERE m.github_id = p.github_id AND m.withdrawn_at IS NULL
       )) AS without_active_member
FROM crew_avatar_operation o LEFT JOIN crew_avatar_campaign c ON c.id = o.campaign;

\if :persist_changes
    CREATE TEMP TABLE crew_avatar_writes ON COMMIT DROP AS
    SELECT t.member_id, (t.appearance ->> 'version')::INTEGER AS version,
           t.appearance ->> 'hair' AS hair, t.appearance ->> 'skin' AS skin,
           t.appearance ->> 'hairColor' AS hair_color, t.appearance ->> 'face' AS face,
           t.appearance ->> 'eyes' AS eyes, t.appearance ->> 'eyebrows' AS eyebrows,
           t.appearance ->> 'nose' AS nose, t.appearance ->> 'mouth' AS mouth,
           t.appearance ->> 'glasses' AS glasses, t.appearance ->> 'outfit' AS outfit,
           t.appearance ->> 'shoes' AS shoes, t.appearance ->> 'shoeColor' AS shoe_color,
           t.appearance ->> 'hat' AS hat, t.appearance ->> 'hatColor' AS hat_color,
           t.appearance ->> 'bag' AS bag, t.appearance ->> 'bagColor' AS bag_color,
           t.appearance ->> 'handheld' AS handheld, nullif(t.appearance -> 'details', 'null'::jsonb) AS details,
           coalesce(a.created_at, statement_timestamp()::timestamp) AS created_at,
           statement_timestamp()::timestamp AS updated_at
    FROM crew_avatar_targets t LEFT JOIN member_avatar a USING (member_id);

    INSERT INTO crew_avatar_campaign (id, target_count)
    SELECT o.campaign, count(*) FROM crew_avatar_targets CROSS JOIN crew_avatar_operation o GROUP BY o.campaign;

    INSERT INTO crew_avatar_assignment (campaign_id, member_id, character_id, previous_avatar, applied_avatar)
    SELECT o.campaign, t.member_id, t.character_id, to_jsonb(a), to_jsonb(w)
    FROM crew_avatar_targets t JOIN crew_avatar_writes w USING (member_id)
    LEFT JOIN member_avatar a USING (member_id) CROSS JOIN crew_avatar_operation o;

    \ir crew-avatar-write.sql
    COMMIT;
\else
    ROLLBACK;
\endif

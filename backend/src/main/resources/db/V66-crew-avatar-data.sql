-- Flyway owns the transaction. Java loads the private manifest into a temporary table.
CREATE TEMP TABLE crew_avatar_import ON COMMIT DROP AS
SELECT payload ->> 'github_id' AS github_id, payload ->> 'character_id' AS character_id,
       payload -> 'appearance' AS appearance
FROM crew_avatar_manifest;

SELECT pg_advisory_xact_lock(hashtextextended('crew-avatar-operations', 0));

DO $$
DECLARE
    part_keys TEXT[] := ARRAY[
        'hair', 'skin', 'hairColor', 'face', 'eyes', 'eyebrows', 'nose', 'mouth', 'glasses', 'outfit',
        'shoes', 'shoeColor', 'hat', 'hatColor', 'bag', 'bagColor', 'handheld'
    ];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM crew_avatar_manifest) THEN
        RAISE EXCEPTION '아바타 매핑이 비어 있습니다.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM crew_avatar_manifest
        WHERE jsonb_typeof(payload) IS DISTINCT FROM 'object'
           OR jsonb_typeof(payload -> 'github_id') IS DISTINCT FROM 'string'
           OR jsonb_typeof(payload -> 'character_id') IS DISTINCT FROM 'string'
           OR jsonb_typeof(payload -> 'appearance') IS DISTINCT FROM 'object'
    ) THEN
        RAISE EXCEPTION '각 줄에 github_id, character_id, appearance가 필요합니다.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM crew_avatar_import
        WHERE github_id !~ '^[1-9][0-9]{0,49}$' OR character_id !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$'
    ) THEN
        RAISE EXCEPTION 'GitHub 숫자 ID 또는 캐릭터 ID 형식이 올바르지 않습니다.';
    END IF;
    IF EXISTS (SELECT 1 FROM crew_avatar_manifest WHERE payload - ARRAY['github_id', 'character_id', 'appearance'] <> '{}'::jsonb) THEN
        RAISE EXCEPTION '명단에는 GitHub 숫자 ID, 캐릭터 ID, 외형만 포함할 수 있습니다.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM crew_avatar_import
        WHERE appearance ->> 'version' IS DISTINCT FROM '1'
           OR jsonb_typeof(appearance -> 'version') IS DISTINCT FROM 'number'
           OR (appearance ? 'details' AND jsonb_typeof(appearance -> 'details') NOT IN ('object', 'null'))
           OR appearance - (part_keys || ARRAY['version', 'details']) <> '{}'::jsonb
           OR EXISTS (
               SELECT 1 FROM unnest(part_keys) AS part(name)
               WHERE jsonb_typeof(appearance -> part.name) IS DISTINCT FROM 'string'
                  OR char_length(appearance ->> part.name) NOT BETWEEN 1 AND CASE WHEN part.name = 'hair' THEN 24 ELSE 16 END
           )
    ) THEN
        RAISE EXCEPTION '아바타 외형 형식이 올바르지 않습니다.';
    END IF;
    IF EXISTS (SELECT 1 FROM crew_avatar_import GROUP BY github_id HAVING count(*) > 1)
        OR EXISTS (SELECT 1 FROM crew_avatar_import GROUP BY character_id HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'GitHub 숫자 ID나 캐릭터 ID가 매핑에 중복되어 있습니다.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM crew_avatar_import i
        WHERE NOT EXISTS (SELECT 1 FROM crew_roster r WHERE r.github_id = i.github_id)
    ) THEN
        RAISE EXCEPTION '크루 명단에 없는 GitHub 숫자 ID가 포함되어 있습니다.';
    END IF;
    IF EXISTS (
        SELECT 1 FROM crew_avatar_import i
        JOIN crew_avatar_preset p ON i.github_id = p.github_id OR i.character_id = p.character_id
        WHERE (i.github_id, i.character_id) <> (p.github_id, p.character_id)
    ) THEN
        RAISE EXCEPTION '이미 등록된 GitHub 숫자 ID와 캐릭터의 연결이 다릅니다.';
    END IF;
END
$$;

INSERT INTO crew_avatar_preset (github_id, character_id, appearance)
SELECT github_id, character_id, appearance FROM crew_avatar_import ORDER BY github_id
ON CONFLICT (github_id) DO UPDATE SET appearance = excluded.appearance
WHERE crew_avatar_preset.appearance IS DISTINCT FROM excluded.appearance;

-- Serialize bulk writes with the same member lock as editing an avatar. Read the backup after locking.
CREATE TEMP TABLE crew_avatar_targets (
    member_id BIGINT PRIMARY KEY,
    character_id VARCHAR(64) NOT NULL,
    appearance JSONB NOT NULL
) ON COMMIT DROP;

INSERT INTO crew_avatar_targets
SELECT m.id, p.character_id, p.appearance
FROM crew_avatar_import p
JOIN member m ON m.github_id = p.github_id AND m.withdrawn_at IS NULL
WHERE NOT EXISTS (SELECT 1 FROM crew_avatar_campaign WHERE id = 'crew-avatars-2026')
ORDER BY m.id
FOR UPDATE OF m;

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
SELECT 'crew-avatars-2026', count(*) FROM crew_avatar_targets HAVING count(*) > 0;

INSERT INTO crew_avatar_assignment (campaign_id, member_id, character_id, previous_avatar, applied_avatar)
SELECT 'crew-avatars-2026', t.member_id, t.character_id, to_jsonb(a), to_jsonb(w)
FROM crew_avatar_targets t JOIN crew_avatar_writes w USING (member_id)
LEFT JOIN member_avatar a USING (member_id);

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

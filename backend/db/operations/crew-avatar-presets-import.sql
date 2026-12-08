-- Private UTF-8 NDJSON on stdin. Use -v apply=true only to commit.
\set ON_ERROR_STOP on
\if :{?apply}
\else
    \set apply false
\endif

BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT :'apply'::BOOLEAN AS persist_changes \gset

CREATE TEMP TABLE crew_avatar_manifest (payload JSONB NOT NULL) ON COMMIT DROP;
-- CSV's delimiter and quote are control characters forbidden unescaped in JSON.
-- Unlike COPY TEXT, this leaves JSON backslash escapes unchanged.
\copy crew_avatar_manifest FROM pstdin WITH (FORMAT csv, DELIMITER E'\x1f', QUOTE E'\x1e', ENCODING 'UTF8')

CREATE TEMP TABLE crew_avatar_import ON COMMIT DROP AS
SELECT payload ->> 'github_id' AS github_id, payload ->> 'character_id' AS character_id,
       payload -> 'appearance' AS appearance
FROM crew_avatar_manifest;

\if :persist_changes
    SELECT pg_advisory_xact_lock(hashtextextended('crew-avatar-operations', 0));
\endif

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

SELECT count(*) AS input_count,
       count(*) FILTER (WHERE p.github_id IS NULL) AS new_presets,
       count(*) FILTER (WHERE p.appearance <> i.appearance) AS updated_presets
FROM crew_avatar_import i LEFT JOIN crew_avatar_preset p USING (github_id);

\if :persist_changes
    INSERT INTO crew_avatar_preset (github_id, character_id, appearance)
    SELECT github_id, character_id, appearance FROM crew_avatar_import
    ON CONFLICT (github_id) DO UPDATE SET appearance = excluded.appearance
    WHERE crew_avatar_preset.appearance IS DISTINCT FROM excluded.appearance;
    COMMIT;
\else
    ROLLBACK;
\endif

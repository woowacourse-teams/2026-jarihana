-- Run after the API and frontend accept gift IDs through gift-40.
-- Apply only to the production Christmas room for group 40.
BEGIN;

DO $expand$
DECLARE
    current_template text;
    old_version integer;
    new_version constant integer := 22;
    old_geometry jsonb;
    schema_version integer;
    old_spawn jsonb;
    old_default_room jsonb;
    old_gifts jsonb;
    old_snowmen jsonb;
    new_gifts jsonb;
    new_snowmen jsonb;
    expanded_geometry jsonb;
BEGIN
    SELECT blueprint_template_key, blueprint_version INTO current_template, old_version
    FROM group_space WHERE group_id = 40 FOR UPDATE;

    IF current_template IS DISTINCT FROM 'startrack-christmas' OR old_version NOT IN (20, 21, new_version) THEN
        RAISE EXCEPTION 'Group 40 must be using the published Christmas blueprint version 20 or 21';
    END IF;

    SELECT b.geometry, b.geometry_schema_version, r.spawn, r.default_room
    INTO STRICT old_geometry, schema_version, old_spawn, old_default_room
    FROM space_blueprint AS b
    JOIN space_blueprint_runtime AS r USING (template_key, blueprint_version)
    WHERE b.template_key = current_template AND b.blueprint_version = old_version;

    old_gifts := old_geometry #> '{christmasEvent,gifts}';
    old_snowmen := old_geometry #> '{christmasEvent,snowmen}';
    IF old_version = new_version THEN
        IF jsonb_array_length(old_gifts) = 40
            AND jsonb_array_length(old_snowmen) = 397
            AND old_snowmen @> '[{"id":"snowman-wanted-violet-star"},{"id":"snowman-wanted-rose-star"},{"id":"snowman-wanted-amber-hat"}]' THEN
            RAISE NOTICE 'Group 40 already uses the expanded Christmas blueprint';
            RETURN;
        END IF;
        RAISE EXCEPTION 'Group 40 is using a different blueprint at version %', new_version;
    END IF;

    IF jsonb_array_length(old_gifts) IS DISTINCT FROM 20
        OR jsonb_array_length(old_snowmen) IS DISTINCT FROM 222
        OR NOT old_snowmen @> '[{"id":"snowman-wanted"},{"id":"snowman-wanted-silk-hat"}]'
        OR EXISTS (
            SELECT FROM generate_series(1, 20) AS gift(number)
            WHERE NOT old_gifts @> jsonb_build_array(jsonb_build_object('id', 'gift-' || number))
        )
        OR (SELECT count(*) FROM jsonb_array_elements(old_snowmen) AS snowman(entry)
            WHERE entry->>'id' LIKE 'snowman-wanted-%' AND entry ? 'wantedPoster') <> 1 THEN
        RAISE EXCEPTION 'Group 40 does not have the expected original 20 gifts and 222 snowmen (2 wanted)';
    END IF;

    WITH bounds AS (
        SELECT (old_geometry->'yard'->>'minX')::numeric AS min_x,
               (old_geometry->'yard'->>'maxX')::numeric AS max_x,
               (old_geometry->'yard'->>'minZ')::numeric AS min_z,
               (old_geometry->'yard'->>'maxZ')::numeric AS max_z
    ), scenery AS (
        SELECT old_geometry->'christmasScenery' AS winter
    ), water AS (
        SELECT x, z, "radiusX" + 4 AS rx, "radiusZ" + 4 AS rz
        FROM scenery
        CROSS JOIN LATERAL jsonb_to_recordset(jsonb_build_array(winter->'pond', winter->'lake'))
            AS area(x numeric, z numeric, "radiusX" numeric, "radiusZ" numeric)
    ), trees AS MATERIALIZED (
        SELECT tree.x, tree.z
        FROM scenery CROSS JOIN LATERAL jsonb_to_recordset(winter->'pines') AS tree(x numeric, z numeric)
    ), obstacles AS MATERIALIZED (
        SELECT "minX" AS min_x, "maxX" AS max_x, "minZ" AS min_z, "maxZ" AS max_z
        FROM jsonb_to_recordset(old_geometry->'facilityWalk')
            AS solid("minX" numeric, "maxX" numeric, "minZ" numeric, "maxZ" numeric, "walkSurface" jsonb)
        WHERE "walkSurface" IS NULL AND "minX" IS NOT NULL
    ), occupied AS MATERIALIZED (
        SELECT prop.x, prop.z
        FROM scenery
        CROSS JOIN LATERAL jsonb_to_recordset(
            old_gifts || old_snowmen || (winter->'lanterns')
                || jsonb_build_array(winter->'shelter', winter->'lookout')
        ) AS prop(x numeric, z numeric)
    ), sites AS (
        SELECT col * 8 AS x, row * 8 AS z,
            CASE WHEN col < 0 AND row < 0 THEN 1 WHEN row < 0 THEN 2 WHEN col < 0 THEN 3 ELSE 4 END AS quadrant
        FROM generate_series(-22, 22) AS grid_x(col)
        CROSS JOIN generate_series(-17, 18) AS grid_z(row)
    ), available AS (
        SELECT s.*,
            row_number() OVER (PARTITION BY s.quadrant ORDER BY md5(s.x || '/' || s.z), s.x, s.z) AS position
        FROM sites AS s CROSS JOIN bounds AS b
        WHERE s.x BETWEEN b.min_x + 14 AND b.max_x - 14 AND s.z BETWEEN b.min_z + 14 AND b.max_z - 14
          AND (abs(s.x) > 57 OR abs(s.z) > 67)
          AND NOT EXISTS (
              SELECT FROM water AS w WHERE ((s.x - w.x) / w.rx)^2 + ((s.z - w.z) / w.rz)^2 <= 1
          )
          AND NOT EXISTS (
              SELECT FROM trees AS t WHERE abs(s.x - t.x) < 1.8 AND abs(s.z - t.z) < 1.8
          )
          AND NOT EXISTS (
              SELECT FROM obstacles AS o WHERE s.x BETWEEN o.min_x - 1 AND o.max_x + 1
                  AND s.z BETWEEN o.min_z - 1 AND o.max_z + 1
          )
          AND NOT EXISTS (
              SELECT FROM occupied AS p WHERE abs(s.x - p.x) < 4 AND abs(s.z - p.z) < 4
          )
    ), wanted(quadrant, entry) AS (
        VALUES
            (1, '{"id":"snowman-wanted-violet-star","body":"tall","hat":"earmuffs","hatColor":"#702eaa","scarf":"#fdc96e","prop":"star","wantedPoster":{"title":"보라 귀마개 눈사람","clues":["보라색 귀마개","살구색 목도리","손에 든 금빛 별"],"portrait":"wanted-snowman-tall.png","sighting":"북서쪽 바깥 숲에서 봤대요."}}'::jsonb),
            (2, '{"id":"snowman-wanted-rose-star","body":"round","hat":"earmuffs","hatColor":"#215a73","scarf":"#e189c8","prop":"star","wantedPoster":{"title":"분홍 목도리 눈사람","clues":["청록색 귀마개","분홍색 목도리","손에 든 금빛 별"],"portrait":"wanted-snowman-round.png","sighting":"북동쪽 숲에서 봤대요."}}'::jsonb),
            (4, '{"id":"snowman-wanted-amber-hat","body":"round","hat":"top","hatColor":"#79441c","scarf":"#1c6371","prop":"cane","wantedPoster":{"title":"갈색 실크햇 눈사람","clues":["갈색 실크햇","짙은 청록색 목도리","손에 든 지팡이 사탕"],"portrait":"wanted-snowman-silk-hat.png","sighting":"남동쪽 호수 주변 숲에서 봤대요."}}'::jsonb)
    ), gifts AS (
        SELECT jsonb_agg(jsonb_build_object(
            'id', 'gift-' || (20 + (quadrant - 1) * 5 + position - 1), 'x', x, 'z', z
        ) ORDER BY quadrant, position) AS entries
        FROM available WHERE position BETWEEN 2 AND 6
    ), snowmen AS (
        SELECT jsonb_agg(
            coalesce(w.entry, jsonb_build_object('id', 'snowman-forest-wave2-' || a.quadrant || '-' || a.position))
                || jsonb_build_object('x', x, 'z', z, 'rotation', (position % 8) * .785)
            ORDER BY (a.position > 24), a.quadrant, a.position
        ) AS entries
        FROM available AS a LEFT JOIN wanted AS w ON w.quadrant = a.quadrant AND a.position = 1
        WHERE w.entry IS NOT NULL OR a.position BETWEEN 7 AND 49
    )
    SELECT gifts.entries, snowmen.entries INTO new_gifts, new_snowmen FROM gifts CROSS JOIN snowmen;

    IF jsonb_array_length(new_gifts) IS DISTINCT FROM 20 OR jsonb_array_length(new_snowmen) IS DISTINCT FROM 175 THEN
        RAISE EXCEPTION 'Could not find enough clear sites for 20 gifts and 175 snowmen';
    END IF;

    IF EXISTS (
        SELECT FROM jsonb_array_elements(old_snowmen) AS original(entry)
        JOIN jsonb_array_elements(new_snowmen) AS added(entry) ON original.entry->>'id' = added.entry->>'id'
    ) THEN
        RAISE EXCEPTION 'A new snowman ID is already present in the source blueprint';
    END IF;

    expanded_geometry := jsonb_set(
        jsonb_set(old_geometry, '{christmasEvent,gifts}', old_gifts || new_gifts),
        '{christmasEvent,snowmen}', old_snowmen || new_snowmen);

    INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
    VALUES (current_template, new_version, schema_version, expanded_geometry)
    ON CONFLICT (template_key, blueprint_version) DO NOTHING;

    INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
    VALUES (current_template, new_version, old_spawn, old_default_room)
    ON CONFLICT (template_key, blueprint_version) DO NOTHING;

    IF NOT EXISTS (
        SELECT FROM space_blueprint AS b
        JOIN space_blueprint_runtime AS r USING (template_key, blueprint_version)
        WHERE b.template_key = current_template AND b.blueprint_version = new_version
            AND (b.geometry, b.geometry_schema_version, r.spawn, r.default_room)
                IS NOT DISTINCT FROM (expanded_geometry, schema_version, old_spawn, old_default_room)
    ) THEN
        RAISE EXCEPTION 'Blueprint version % is already reserved for different data', new_version;
    END IF;

    UPDATE group_space
    SET blueprint_version = new_version, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
    WHERE group_id = 40;
END
$expand$;

COMMIT;

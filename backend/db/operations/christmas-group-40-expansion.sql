-- Run after the API and frontend accept gift IDs through gift-40.
-- Apply only to the production Christmas room for group 40.
BEGIN;

DO $expand$
DECLARE
    current_template text;
    old_version integer;
    new_version constant integer := 22;
    site_spacing constant integer := 11;
    grid_x_offset constant integer := -5;
    grid_z_offset constant integer := -4;
    old_geometry jsonb;
    schema_version integer;
    old_spawn jsonb;
    old_default_room jsonb;
    old_gifts jsonb;
    old_snowmen jsonb;
    new_gifts constant jsonb := '[
        {"id":"gift-21","x":-112,"z":-126},
        {"id":"gift-22","x":-172,"z":-122},
        {"id":"gift-23","x":-176,"z":-62},
        {"id":"gift-24","x":-52,"z":-34},
        {"id":"gift-25","x":-176,"z":-16},
        {"id":"gift-26","x":62,"z":-136},
        {"id":"gift-27","x":120,"z":-136},
        {"id":"gift-28","x":160,"z":-102},
        {"id":"gift-29","x":52,"z":-44},
        {"id":"gift-30","x":6,"z":-34},
        {"id":"gift-31","x":-104,"z":0},
        {"id":"gift-32","x":-26,"z":92},
        {"id":"gift-33","x":-74,"z":106},
        {"id":"gift-34","x":-172,"z":140},
        {"id":"gift-35","x":-48,"z":144},
        {"id":"gift-36","x":158,"z":0},
        {"id":"gift-37","x":42,"z":2},
        {"id":"gift-38","x":92,"z":10},
        {"id":"gift-39","x":78,"z":72},
        {"id":"gift-40","x":2,"z":144}
    ]'::jsonb;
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
            AND old_gifts @> new_gifts
            AND jsonb_array_length(old_snowmen) = 397
            AND old_snowmen @> '[{"id":"snowman-wanted-violet-star"},{"id":"snowman-wanted-rose-star"},{"id":"snowman-wanted-amber-hat"}]'
            AND NOT EXISTS (
                SELECT FROM jsonb_array_elements(old_snowmen) WITH ORDINALITY AS snowman(entry, position)
                WHERE position > 222
                  AND (mod((entry->>'x')::numeric - grid_x_offset, site_spacing) IS DISTINCT FROM 0
                    OR mod((entry->>'z')::numeric - grid_z_offset, site_spacing) IS DISTINCT FROM 0)
            ) THEN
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
        SELECT col * site_spacing + grid_x_offset AS x, grid_z * site_spacing + grid_z_offset AS z,
            col, grid_z
        FROM generate_series(-17, 17) AS grid_x(col)
        CROSS JOIN generate_series(-14, 14) AS grid_rows(grid_z)
    ), available AS MATERIALIZED (
        SELECT s.*,
            CASE WHEN s.x < 0 AND s.z < 0 THEN 1 WHEN s.z < 0 THEN 2 WHEN s.x < 0 THEN 3 ELSE 4 END AS quadrant,
            floor(s.x / 44.0) AS tile_x, floor(s.z / 44.0) AS tile_z,
            md5(s.x || '/' || s.z) AS shuffle,
            col % 2 <> 0 AND grid_z % 2 <> 0 AND clearance.distance_squared >= 121 AS priority
        FROM sites AS s CROSS JOIN bounds AS b
        CROSS JOIN LATERAL (
            SELECT min((s.x - p.x)^2 + (s.z - p.z)^2) AS distance_squared FROM occupied AS p
        ) AS clearance
        WHERE s.x BETWEEN b.min_x + 14 AND b.max_x - 14 AND s.z BETWEEN b.min_z + 14 AND b.max_z - 14
          AND (abs(s.x) > 57 OR abs(s.z) > 67)
          AND clearance.distance_squared >= 64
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
    ), wanted(quadrant, landmark_x, landmark_z, entry) AS (
        VALUES
            (1, -150, -115, '{"id":"snowman-wanted-violet-star","body":"tall","hat":"earmuffs","hatColor":"#702eaa","scarf":"#fdc96e","prop":"star","wantedPoster":{"title":"보라 귀마개 눈사람","clues":["보라색 귀마개","살구색 목도리","손에 든 금빛 별"],"portrait":"wanted-snowman-tall.png","sighting":"북서쪽 바깥 숲에서 봤대요."}}'::jsonb),
            (2, 125, -100, '{"id":"snowman-wanted-rose-star","body":"round","hat":"earmuffs","hatColor":"#215a73","scarf":"#e189c8","prop":"star","wantedPoster":{"title":"분홍 목도리 눈사람","clues":["청록색 귀마개","분홍색 목도리","손에 든 금빛 별"],"portrait":"wanted-snowman-round.png","sighting":"북동쪽 숲에서 봤대요."}}'::jsonb),
            (4, 145, 80, '{"id":"snowman-wanted-amber-hat","body":"round","hat":"top","hatColor":"#79441c","scarf":"#1c6371","prop":"cane","wantedPoster":{"title":"갈색 실크햇 눈사람","clues":["갈색 실크햇","짙은 청록색 목도리","손에 든 지팡이 사탕"],"portrait":"wanted-snowman-silk-hat.png","sighting":"남동쪽 호수 주변 숲에서 봤대요."}}'::jsonb)
    ), wanted_sites AS (
        SELECT DISTINCT ON (a.quadrant) a.quadrant, a.x, a.z, w.entry
        FROM available AS a JOIN wanted AS w USING (quadrant)
        WHERE a.priority
        ORDER BY a.quadrant, (a.x - w.landmark_x)^2 + (a.z - w.landmark_z)^2, a.x, a.z
    ), tiled AS (
        SELECT a.*,
            row_number() OVER (PARTITION BY a.quadrant, a.priority, a.tile_x, a.tile_z ORDER BY a.shuffle, a.x, a.z) AS tile_position
        FROM available AS a LEFT JOIN wanted_sites AS w USING (quadrant, x, z)
        WHERE w.entry IS NULL
    ), ranked AS (
        -- Cycle through tiles before revisiting one. Keep positions 2–6
        -- reserved so moving gifts does not shift the planned snowmen.
        SELECT *, 1 + row_number() OVER (PARTITION BY quadrant ORDER BY priority DESC, tile_position, shuffle, x, z) AS position
        FROM tiled
    ), snowmen AS (
        SELECT jsonb_agg(
            entry || jsonb_build_object('x', x, 'z', z, 'rotation', (position % 8) * .785)
            ORDER BY (position > 24), quadrant, position
        ) AS entries
        FROM (
            SELECT quadrant, x, z, 1 AS position, entry FROM wanted_sites
            UNION ALL
            SELECT quadrant, x, z, position,
                jsonb_build_object('id', 'snowman-forest-wave2-' || quadrant || '-' || position) AS entry
            FROM ranked WHERE position BETWEEN 7 AND 49
        ) AS placements
    )
    SELECT entries INTO new_snowmen FROM snowmen;

    IF jsonb_array_length(new_snowmen) IS DISTINCT FROM 175 THEN
        RAISE EXCEPTION 'Could not find enough clear sites for 175 snowmen';
    END IF;

    IF EXISTS (
        SELECT FROM jsonb_to_recordset(new_gifts) AS added(id text, x numeric, z numeric)
        CROSS JOIN jsonb_to_recordset(old_gifts || new_gifts) AS other(id text, x numeric, z numeric)
        WHERE added.id <> other.id AND (added.x - other.x)^2 + (added.z - other.z)^2 < 46^2
    ) THEN
        RAISE EXCEPTION 'A new gift is within 46 map units of another gift';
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

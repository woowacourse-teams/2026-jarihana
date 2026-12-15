-- Publish the stage changes on the existing templates and preserve the four
-- Christmas layouts introduced by V77, including the optional expanded hunt.
DO $resize_stage$
DECLARE
    patch constant jsonb := $stage_layout$
{
  "ceilingHeight": 6.65,
  "fixtures": [
    {"previous":{"minX":-27.405090909090905,"maxX":-27.26409090879288,"minZ":-6.478328321963819,"maxZ":-0.7253874067519086,"level":1},"next":{"minX":-27.405090909090905,"maxX":-27.26409090879288,"minZ":-8.476857864357864,"maxZ":1.2731421356421362,"level":1}},
    {"previous":{"minX":-27.264090909090903,"maxX":-25.654090909090904,"minZ":-7.683857864357863,"maxZ":0.48014213564213604,"level":1},"next":{"minX":-27.264090909090903,"maxX":-25.654090909090904,"minZ":-8.323171099651981,"maxZ":1.119455370936254,"level":1}},
    {"previous":{"minX":-23.584090904322533,"maxX":-22.824090913859276,"minZ":-5.53685785482112,"maxZ":-1.7668578738946068,"level":1},"next":{"minX":-23.584090904322533,"maxX":-22.824090913859276,"minZ":-5.839913000386321,"maxZ":-1.4794644930352878,"level":1}}
  ],
  "stageWalk": [
    {"level":1,"walkSurface":{"shape":"rect","minX":-27.594090894785776,"maxX":-26.944090894785766,"minZ":-8.851857864357864,"maxZ":-8.601857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-27.79409089478578,"maxX":-26.944090894785766,"minZ":-8.601857864357864,"maxZ":-8.351857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-27.89409089478578,"maxX":-26.944090894785766,"minZ":-8.351857864357864,"maxZ":-8.101857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-27.99409089478578,"maxX":-26.944090894785766,"minZ":-8.101857864357864,"maxZ":-7.851857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.044090894785782,"maxX":-26.944090894785766,"minZ":-7.851857864357864,"maxZ":-7.601857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.144090894785784,"maxX":-26.944090894785766,"minZ":-7.601857864357864,"maxZ":-7.351857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.194090894785784,"maxX":-26.944090894785766,"minZ":-7.351857864357864,"maxZ":-7.101857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.244090894785785,"maxX":-26.944090894785766,"minZ":-7.101857864357864,"maxZ":-6.851857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.294090894785786,"maxX":-26.944090894785766,"minZ":-6.851857864357864,"maxZ":-6.601857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.344090894785786,"maxX":-26.944090894785766,"minZ":-6.601857864357864,"maxZ":-6.351857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.344090894785786,"maxX":-26.944090894785766,"minZ":-6.351857864357864,"maxZ":-6.101857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.394090894785787,"maxX":-26.944090894785766,"minZ":-6.101857864357864,"maxZ":-5.851857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.394090894785787,"maxX":-26.944090894785766,"minZ":-5.851857864357864,"maxZ":-5.601857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.444090894785788,"maxX":-26.944090894785766,"minZ":-5.601857864357864,"maxZ":-5.351857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.444090894785788,"maxX":-26.944090894785766,"minZ":-5.351857864357864,"maxZ":-5.101857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-5.101857864357864,"maxZ":-4.851857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-4.851857864357864,"maxZ":-4.601857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-4.601857864357864,"maxZ":-4.351857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-4.351857864357864,"maxZ":-4.101857864357864,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-4.101857864357864,"maxZ":-3.8518578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-3.8518578643578643,"maxZ":-3.6018578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-3.6018578643578643,"maxZ":-3.3518578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-3.3518578643578643,"maxZ":-3.1018578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-3.1018578643578643,"maxZ":-2.8518578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-2.8518578643578643,"maxZ":-2.6018578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-2.6018578643578643,"maxZ":-2.3518578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.49409089478579,"maxX":-26.944090894785766,"minZ":-2.3518578643578643,"maxZ":-2.1018578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.444090894785788,"maxX":-26.944090894785766,"minZ":-2.1018578643578643,"maxZ":-1.8518578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.444090894785788,"maxX":-26.944090894785766,"minZ":-1.8518578643578643,"maxZ":-1.6018578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.394090894785787,"maxX":-26.944090894785766,"minZ":-1.6018578643578643,"maxZ":-1.3518578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.394090894785787,"maxX":-26.944090894785766,"minZ":-1.3518578643578643,"maxZ":-1.1018578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.344090894785786,"maxX":-26.944090894785766,"minZ":-1.1018578643578643,"maxZ":-0.8518578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.344090894785786,"maxX":-26.944090894785766,"minZ":-0.8518578643578643,"maxZ":-0.6018578643578643,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.294090894785786,"maxX":-26.944090894785766,"minZ":-0.6018578643578643,"maxZ":-0.35185786435786426,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.244090894785785,"maxX":-26.944090894785766,"minZ":-0.35185786435786426,"maxZ":-0.10185786435786426,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.194090894785784,"maxX":-26.944090894785766,"minZ":-0.10185786435786426,"maxZ":0.14814213564213574,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.144090894785784,"maxX":-26.944090894785766,"minZ":0.14814213564213574,"maxZ":0.39814213564213574,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-28.044090894785782,"maxX":-26.944090894785766,"minZ":0.39814213564213574,"maxZ":0.6481421356421357,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-27.99409089478578,"maxX":-26.944090894785766,"minZ":0.6481421356421357,"maxZ":0.8981421356421357,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-27.89409089478578,"maxX":-26.944090894785766,"minZ":0.8981421356421357,"maxZ":1.1481421356421357,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-27.79409089478578,"maxX":-26.944090894785766,"minZ":1.1481421356421357,"maxZ":1.3981421356421357,"height":0.2199999988079071}},
    {"level":1,"walkSurface":{"shape":"rect","minX":-27.594090894785776,"maxX":-26.944090894785766,"minZ":1.3981421356421357,"maxZ":1.6481421356421357,"height":0.2199999988079071}}
  ]
}
    $stage_layout$::jsonb;
    source record;
    fixture jsonb;
    fixture_index integer;
    previous_bounds jsonb;
    walk jsonb;
    placement jsonb;
    old_deck jsonb[];
    old_deck_placement jsonb[];
    new_deck_placement jsonb;
    removed_placement_count integer;
    walls jsonb;
    resized_geometry jsonb;
BEGIN
    SELECT jsonb_agg((area - 'walkSurface') || ((area->'walkSurface') - 'shape' - 'height') ORDER BY position)
    INTO new_deck_placement
    FROM jsonb_array_elements(patch->'stageWalk') WITH ORDINALITY AS deck(area, position);

    -- Save requests lock the parent group before checking its blueprint revision.
    PERFORM 1 FROM groups AS g JOIN group_space AS s ON s.group_id = g.id
    WHERE (s.blueprint_template_key = 'startrack' AND s.blueprint_version = 19)
       OR (s.blueprint_template_key = 'startrack-christmas' AND s.blueprint_version BETWEEN 19 AND 26)
    ORDER BY g.id
    FOR UPDATE OF g;

    FOR source IN
        SELECT b.template_key, b.blueprint_version, versions.next_version, versions.pre_entrance_version,
               b.geometry, b.geometry_schema_version, r.spawn, r.default_room
        FROM space_blueprint_geometry AS b
        JOIN space_blueprint_runtime AS r USING (template_key, blueprint_version)
        JOIN (VALUES ('startrack', 19, 20, 19),
                     ('startrack-christmas', 23, 27, 22),
                     ('startrack-christmas', 24, 28, 19),
                     ('startrack-christmas', 25, 29, 20),
                     ('startrack-christmas', 26, 30, 21)
        ) AS versions(template_key, previous_version, next_version, pre_entrance_version)
            ON b.template_key = versions.template_key AND b.blueprint_version = versions.previous_version
        ORDER BY b.template_key, b.blueprint_version
    LOOP
        walk := source.geometry->'facilityWalk';
        placement := source.geometry->'facilityPlacement';

        -- The center and depth identify each fixture even when a renderer alone
        -- changed the old screen width. The same obstacle occurs in both arrays.
        FOR fixture IN SELECT value FROM jsonb_array_elements(patch->'fixtures')
        LOOP
            SELECT (position - 1)::integer, area INTO STRICT fixture_index, previous_bounds
            FROM jsonb_array_elements(walk) WITH ORDINALITY AS entries(area, position)
            WHERE area->'level' = fixture#>'{previous,level}'
              AND abs((area->>'minX')::numeric - (fixture#>>'{previous,minX}')::numeric) < 0.001
              AND abs((area->>'maxX')::numeric - (fixture#>>'{previous,maxX}')::numeric) < 0.001
              AND abs(((area->>'minZ')::numeric + (area->>'maxZ')::numeric) / 2
                    - ((fixture#>>'{previous,minZ}')::numeric + (fixture#>>'{previous,maxZ}')::numeric) / 2) < 0.001;

            IF placement->fixture_index IS DISTINCT FROM previous_bounds THEN
                RAISE EXCEPTION 'No matching placement obstacle for Startrack blueprint % version %',
                    source.template_key, source.blueprint_version;
            END IF;
            walk := jsonb_set(walk, ARRAY[fixture_index::text], fixture->'next');
            placement := jsonb_set(placement, ARRAY[fixture_index::text], fixture->'next');
        END LOOP;

        -- The stage is the 0.22 m platform in every source plan. Other platforms
        -- and the Christmas yard collision data stay in their published arrays.
        SELECT array_agg(area), array_agg((area - 'walkSurface') || ((area->'walkSurface') - 'shape' - 'height'))
        INTO old_deck, old_deck_placement
        FROM jsonb_array_elements(walk) AS entries(area)
        WHERE area @> '{"level":1,"walkSurface":{"shape":"rect"}}'::jsonb
          AND abs((area#>>'{walkSurface,height}')::numeric - 0.22) < 0.0001;

        SELECT jsonb_agg(area ORDER BY position) FILTER (WHERE area <> ALL(old_deck_placement)),
               count(*) FILTER (WHERE area = ANY(old_deck_placement))
        INTO placement, removed_placement_count
        FROM jsonb_array_elements(placement) WITH ORDINALITY AS entries(area, position);

        IF old_deck IS NULL OR removed_placement_count <> cardinality(old_deck) THEN
            RAISE EXCEPTION 'No matching placement areas for Startrack stage % version %',
                source.template_key, source.blueprint_version;
        END IF;

        SELECT jsonb_agg(area ORDER BY position) INTO walk
        FROM jsonb_array_elements(walk) WITH ORDINALITY AS entries(area, position)
        WHERE area <> ALL(old_deck);

        SELECT jsonb_agg(CASE WHEN wall->'height' = source.geometry#>'{building,height}'
                              THEN jsonb_set(wall, '{height}', patch->'ceilingHeight')
                              ELSE wall END ORDER BY position)
        INTO walls
        FROM jsonb_array_elements(source.geometry->'walls') WITH ORDINALITY AS entries(wall, position);

        resized_geometry := jsonb_set(source.geometry, '{building,height}', patch->'ceilingHeight')
            || jsonb_build_object(
                'compactStage', true,
                'walls', walls,
                'facilityWalk', walk || (patch->'stageWalk'),
                'facilityPlacement', placement || new_deck_placement
            );

        INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
        VALUES (source.template_key, source.next_version, source.geometry_schema_version, resized_geometry);

        INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
        VALUES (source.template_key, source.next_version, source.spawn, source.default_room);

        UPDATE space_blueprint_default
        SET blueprint_version = source.next_version
        WHERE template_key = source.template_key AND blueprint_version IN (source.blueprint_version, source.pre_entrance_version);

        UPDATE group_space
        SET blueprint_version = source.next_version, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
        WHERE blueprint_template_key = source.template_key
          AND blueprint_version IN (source.blueprint_version, source.pre_entrance_version);
    END LOOP;
END
$resize_stage$;

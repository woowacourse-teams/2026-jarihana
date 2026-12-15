-- Keep each published layout's hunt, runtime and saved rooms. Version 23 was
-- reserved for the expanded layout by the original entrance operation.
DO $entrance$
DECLARE
    christmas_template constant text := 'startrack-christmas';
    source record;
    event_layout jsonb;
    entrance_geometry jsonb;
BEGIN
    -- The room editor also locks the parent group before reading the revision.
    PERFORM 1
    FROM groups AS g JOIN group_space AS s ON s.group_id = g.id
    WHERE s.blueprint_template_key = christmas_template AND s.blueprint_version IN (19, 20, 21, 22)
    ORDER BY g.id
    FOR UPDATE OF g;

    FOR source IN
        SELECT b.blueprint_version AS previous_version, versions.entrance_version,
               b.geometry, b.geometry_schema_version, r.spawn, r.default_room
        FROM space_blueprint_geometry AS b
        JOIN space_blueprint_runtime AS r USING (template_key, blueprint_version)
        JOIN (VALUES (19, 24), (20, 25), (21, 26), (22, 23)) AS versions(previous_version, entrance_version)
            ON b.blueprint_version = versions.previous_version
        WHERE b.template_key = christmas_template
        ORDER BY b.blueprint_version
    LOOP
        event_layout := source.geometry->'christmasEvent';
        event_layout := event_layout || jsonb_build_object(
            'tree', (event_layout->'tree') || '{"x":-6.4,"z":15.5}'::jsonb,
            'noticeBoard', (event_layout->'noticeBoard') || '{"x":0.5,"z":16.2,"rotation":0.35}'::jsonb,
            'treeSign', '{"x":-3.6,"z":19.1,"rotation":0.52}'::jsonb,
            'treeGifts', '[
                {"x":-9.2,"z":17.1,"rotation":0.42,"height":1.02},
                {"x":-8.4,"z":18.4,"rotation":-0.42,"height":0.75},
                {"x":-7.3,"z":17.3,"rotation":0.18,"height":1.2},
                {"x":-7.0,"z":18.7,"rotation":-0.25,"height":0.62},
                {"x":-6.0,"z":18.3,"rotation":0.52,"height":0.93},
                {"x":-5.1,"z":17.6,"rotation":-0.24,"height":1.09},
                {"x":-4.9,"z":16.5,"rotation":0.12,"height":0.66}
            ]'::jsonb
        );
        entrance_geometry := jsonb_set(source.geometry, '{christmasEvent}', event_layout);

        INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
        VALUES (christmas_template, source.entrance_version, source.geometry_schema_version, entrance_geometry)
        ON CONFLICT (template_key, blueprint_version) DO NOTHING;

        INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
        VALUES (christmas_template, source.entrance_version, source.spawn, source.default_room)
        ON CONFLICT (template_key, blueprint_version) DO NOTHING;

        IF NOT EXISTS (
            SELECT FROM space_blueprint_geometry AS b
            JOIN space_blueprint_runtime AS r USING (template_key, blueprint_version)
            WHERE b.template_key = christmas_template AND b.blueprint_version = source.entrance_version
                AND (b.geometry, b.geometry_schema_version, r.spawn, r.default_room)
                    IS NOT DISTINCT FROM (entrance_geometry, source.geometry_schema_version, source.spawn, source.default_room)
        ) THEN
            RAISE EXCEPTION 'Christmas blueprint version % is already reserved for different data', source.entrance_version;
        END IF;

        UPDATE space_blueprint_default
        SET blueprint_version = source.entrance_version
        WHERE template_key = christmas_template AND blueprint_version = source.previous_version;

        UPDATE group_space
        SET blueprint_version = source.entrance_version, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
        WHERE blueprint_template_key = christmas_template AND blueprint_version = source.previous_version;
    END LOOP;
END
$entrance$;

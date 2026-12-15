-- Move group 40 from startrack-christmas/22 to a new version of the same blueprint.
-- Run after deploying the frontend that renders treeSign and treeGifts.
BEGIN;

DO $place$
DECLARE
    christmas_template constant text := 'startrack-christmas';
    source_version constant integer := 22;
    entrance_version constant integer := 23;
    current_template text;
    current_version integer;
    source_geometry jsonb;
    source_schema_version integer;
    source_spawn jsonb;
    source_room jsonb;
    event_layout jsonb;
    entrance_geometry jsonb;
BEGIN
    SELECT blueprint_template_key, blueprint_version INTO STRICT current_template, current_version
    FROM group_space WHERE group_id = 40 FOR UPDATE;

    IF current_template IS DISTINCT FROM christmas_template
        OR current_version NOT IN (source_version, entrance_version) THEN
        RAISE EXCEPTION 'Group 40 must be using % version % or %',
            christmas_template, source_version, entrance_version;
    END IF;

    SELECT b.geometry, b.geometry_schema_version, r.spawn, r.default_room
    INTO STRICT source_geometry, source_schema_version, source_spawn, source_room
    FROM space_blueprint_geometry AS b
    JOIN space_blueprint_runtime AS r USING (template_key, blueprint_version)
    WHERE b.template_key = christmas_template AND b.blueprint_version = source_version;

    event_layout := source_geometry->'christmasEvent';
    IF jsonb_array_length(event_layout->'gifts') IS DISTINCT FROM 40
        OR jsonb_array_length(event_layout->'snowmen') IS DISTINCT FROM 397 THEN
        RAISE EXCEPTION 'Blueprint % must contain 40 hunt gifts and 397 snowmen', source_version;
    END IF;

    -- Positive Z is the approach from the south. Keep the doorway to the right of these props clear.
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
    entrance_geometry := jsonb_set(source_geometry, '{christmasEvent}', event_layout);

    INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
    VALUES (christmas_template, entrance_version, source_schema_version, entrance_geometry)
    ON CONFLICT (template_key, blueprint_version) DO NOTHING;

    INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
    VALUES (christmas_template, entrance_version, source_spawn, source_room)
    ON CONFLICT (template_key, blueprint_version) DO NOTHING;

    IF NOT EXISTS (
        SELECT FROM space_blueprint_geometry AS b
        JOIN space_blueprint_runtime AS r USING (template_key, blueprint_version)
        WHERE b.template_key = christmas_template AND b.blueprint_version = entrance_version
            AND (b.geometry, b.geometry_schema_version, r.spawn, r.default_room)
                IS NOT DISTINCT FROM (entrance_geometry, source_schema_version, source_spawn, source_room)
    ) THEN
        RAISE EXCEPTION 'Blueprint version % is already reserved for different data', entrance_version;
    END IF;

    UPDATE group_space
    SET blueprint_version = entrance_version, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
    WHERE group_id = 40 AND blueprint_version = source_version;
END
$place$;

COMMIT;

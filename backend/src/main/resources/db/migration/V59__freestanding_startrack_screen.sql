WITH changes AS (
    SELECT $screen_plinth$
           {"id":"screen-plinth","minX":-4.85,"maxX":4.85,"minZ":-10.55,"maxZ":-8.15}
           $screen_plinth$::jsonb AS plinth,
           $planter_position$
           {"x":7.25}
           $planter_position$::jsonb AS planter
), plan AS (
    SELECT template_key, geometry_schema_version, spawn,
           geometry || jsonb_build_object('facilityWalk', facilities.areas, 'facilityPlacement', facilities.areas) AS geometry,
           jsonb_set(default_room, '{items}', furniture.items) AS room
    FROM space_blueprint JOIN space_blueprint_runtime USING (template_key, blueprint_version)
    CROSS JOIN changes
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(CASE WHEN area->>'id'='screen-plinth' THEN plinth ELSE area END ORDER BY ordinal) AS areas
        FROM jsonb_array_elements(geometry->'facilityWalk') WITH ORDINALITY AS entries(area, ordinal)
    ) facilities
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(CASE WHEN item->>'id'='planter-bench' THEN item || planter ELSE item END ORDER BY ordinal) AS items
        FROM jsonb_array_elements(default_room->'items') WITH ORDINALITY AS entries(item, ordinal)
    ) furniture
    WHERE template_key='startrack' AND blueprint_version=16
), published AS (
    INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
    SELECT template_key, 17, geometry_schema_version, geometry FROM plan RETURNING template_key, blueprint_version
)
INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT template_key, blueprint_version, spawn, room FROM published JOIN plan USING (template_key);

UPDATE space_blueprint_default SET blueprint_version=17 WHERE template_key='startrack';

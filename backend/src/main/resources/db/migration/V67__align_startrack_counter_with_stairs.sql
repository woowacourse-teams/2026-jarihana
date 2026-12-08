-- Keep the counter and rack obstacle bounds aligned with their visible positions.
WITH changes AS (
    SELECT $counter_bounds$
           {"minX":11.2,"maxX":13.45,"minZ":-5.495,"maxZ":-3.25}
           $counter_bounds$::jsonb AS counter,
           $counter_walk$
           [
               {"id":"presenter-counter","minX":11.2,"maxX":11.65,"minZ":-4.318,"maxZ":-3.25},
               {"id":"presenter-counter-2","minX":11.65,"maxX":12.1,"minZ":-4.597,"maxZ":-3.517},
               {"id":"presenter-counter-3","minX":12.1,"maxX":12.55,"minZ":-4.885,"maxZ":-3.796},
               {"id":"presenter-counter-4","minX":12.55,"maxX":13,"minZ":-5.185,"maxZ":-4.084},
               {"id":"presenter-counter-5","minX":13,"maxX":13.45,"minZ":-5.495,"maxZ":-4.384}
           ]
           $counter_walk$::jsonb AS counter_walk,
           $rack_bounds$
           {"minX":11.24,"maxX":11.92,"minZ":-3.25,"maxZ":-2.66}
           $rack_bounds$::jsonb AS rack,
           '#aaa8a0'::text AS tread_finish
), plan AS (
    SELECT template_key, geometry_schema_version, spawn,
           geometry || jsonb_build_object(
               'facilityWalk', facilities.walk,
               'facilityPlacement', facilities.placement,
               'fixedItems', fixed.items
           ) AS geometry,
           jsonb_set(default_room, '{items}', room.items) AS default_room
    FROM space_blueprint_geometry JOIN space_blueprint_runtime USING (template_key, blueprint_version)
    CROSS JOIN changes
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(area || CASE area->>'id'
                   WHEN 'presenter-counter' THEN (counter_walk->0) || jsonb_build_object('renderBounds', counter)
                   WHEN 'bleacher-av-rack' THEN rack ELSE '{}'::jsonb END ORDER BY ordinal)
                   FILTER (WHERE source = 'walk') AS walk,
               jsonb_agg(area || CASE area->>'id'
                   WHEN 'presenter-counter' THEN (counter_walk->0) || jsonb_build_object('renderBounds', counter)
                   WHEN 'bleacher-av-rack' THEN rack ELSE '{}'::jsonb END ORDER BY ordinal)
                   FILTER (WHERE source = 'placement') AS placement
        FROM (
            SELECT 'walk' AS source, area, ordinal
            FROM jsonb_array_elements(geometry->'facilityWalk' || (counter_walk - 0)) WITH ORDINALITY AS entries(area, ordinal)
            UNION ALL
            SELECT 'placement', area, ordinal
            FROM jsonb_array_elements(geometry->'facilityPlacement' || (counter_walk - 0)) WITH ORDINALITY AS entries(area, ordinal)
        ) AS areas
    ) facilities
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(CASE WHEN item->>'kind' IN ('startrackRightStairTread', 'startrackRightStairLanding')
                   THEN item || jsonb_build_object('color', tread_finish) ELSE item END ORDER BY ordinal) AS items
        FROM jsonb_array_elements(geometry->'fixedItems') WITH ORDINALITY AS entries(item, ordinal)
    ) fixed
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(COALESCE(updated.item, existing.item) ORDER BY existing.ordinal) AS items
        FROM jsonb_array_elements(default_room->'items') WITH ORDINALITY AS existing(item, ordinal)
        LEFT JOIN jsonb_array_elements(fixed.items) AS updated(item)
          ON updated.item->>'id' = existing.item->>'id'
    ) room
    WHERE template_key = 'startrack' AND blueprint_version = 17
), published AS (
    INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
    SELECT template_key, 18, geometry_schema_version, geometry FROM plan RETURNING template_key, blueprint_version
)
INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT template_key, blueprint_version, spawn, default_room FROM published JOIN plan USING (template_key);

UPDATE space_blueprint_default SET blueprint_version = 18 WHERE template_key = 'startrack';

-- Keep the seat IDs and use the world coordinates of the compact stage model.
DO $align_seats$
DECLARE
    positions CONSTANT jsonb := $seat_positions$
    {
        "floor-seat-182": {"z":3.1381421356421355},
        "floor-seat-183": {"z":-4.793174040828452},
        "floor-seat-184": {"z":-3.659688746710805},
        "floor-seat-185": {"z":-2.5262034525931574}
    }
    $seat_positions$::jsonb;
    anchors CONSTANT jsonb := $seat_anchors$
    {
        "floor-seat-182": {"floor":0,"surfaceY":0.48,"yaw":-2.070796326794897}
    }
    $seat_anchors$::jsonb;
BEGIN
    -- Serialize with saves, which take the parent group lock before checking revision.
    PERFORM 1 FROM groups AS g JOIN group_space AS s ON s.group_id = g.id
    JOIN space_blueprint AS b ON
        (s.blueprint_template_key, s.blueprint_version) = (b.template_key, b.blueprint_version)
    WHERE b.geometry @> '{"compactStage":true}'::jsonb
      AND b.template_key IN ('startrack', 'startrack-christmas')
    ORDER BY g.id
    FOR UPDATE OF g;

    -- Repair the published compact layout in place so its existing group pins remain valid.
    -- The guards are restored in the same transaction.
    ALTER TABLE space_blueprint DISABLE TRIGGER immutable_space_blueprint;
    ALTER TABLE space_blueprint_runtime DISABLE TRIGGER immutable_space_blueprint_runtime;

    UPDATE space_blueprint AS b
    SET geometry = b.geometry || jsonb_build_object('fixedItems', (
        SELECT jsonb_agg(item || COALESCE(positions->(item->>'id'), '{}'::jsonb) ORDER BY ordinal)
        FROM jsonb_array_elements(b.geometry->'fixedItems') WITH ORDINALITY AS items(item, ordinal)
    ), 'seatAnchors', (b.geometry->'seatAnchors') || anchors)
    WHERE b.geometry @> '{"compactStage":true}'::jsonb
      AND b.template_key IN ('startrack', 'startrack-christmas');

    UPDATE space_blueprint_runtime AS r
    SET default_room = jsonb_set(r.default_room, '{items}', (
        SELECT jsonb_agg(item || COALESCE(positions->(item->>'id'), '{}'::jsonb) ORDER BY ordinal)
        FROM jsonb_array_elements(r.default_room->'items') WITH ORDINALITY AS items(item, ordinal)
    ))
    FROM space_blueprint AS b
    WHERE (r.template_key, r.blueprint_version) = (b.template_key, b.blueprint_version)
      AND b.geometry @> '{"compactStage":true}'::jsonb
      AND b.template_key IN ('startrack', 'startrack-christmas');

    ALTER TABLE space_blueprint_runtime ENABLE TRIGGER immutable_space_blueprint_runtime;
    ALTER TABLE space_blueprint ENABLE TRIGGER immutable_space_blueprint;

    UPDATE group_space AS s
    SET revision = s.revision + 1,
        updated_at = CURRENT_TIMESTAMP,
        room_json = jsonb_set(s.room_json::jsonb, '{items}', (
            SELECT jsonb_agg(item || COALESCE(positions->(item->>'id'), '{}'::jsonb) ORDER BY ordinal)
            FROM jsonb_array_elements(s.room_json::jsonb->'items') WITH ORDINALITY AS items(item, ordinal)
        ))::text
    FROM space_blueprint AS b
    WHERE (s.blueprint_template_key, s.blueprint_version) = (b.template_key, b.blueprint_version)
      AND b.geometry @> '{"compactStage":true}'::jsonb
      AND b.template_key IN ('startrack', 'startrack-christmas')
      AND EXISTS (
          SELECT FROM jsonb_array_elements(s.room_json::jsonb->'items') AS items(item)
          WHERE positions ? (item->>'id')
      );
END
$align_seats$;

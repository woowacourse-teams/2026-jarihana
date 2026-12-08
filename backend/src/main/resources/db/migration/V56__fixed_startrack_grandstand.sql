-- Keep the published room items and seat IDs readable by existing clients.
-- Only the new blueprint grants the grandstand the status of a fixed installation.
WITH retired AS (
    UPDATE space_furniture_catalog SET placeable = false
    WHERE kind IN (SELECT jsonb_array_elements_text($grandstand_kinds$
        ["startrackBench","startrackTier","startrackStep","startrackCurvedBench","startrackCurvedTier",
         "startrackDeckExtension","startrackLandingBench","startrackWingBench","startrackWingDeck"]
        $grandstand_kinds$::jsonb))
    RETURNING kind
)
INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
SELECT template_key, 14, geometry_schema_version, geometry || jsonb_build_object('fixedItems', (
    SELECT jsonb_agg(item ORDER BY ordinal)
    FROM jsonb_array_elements(default_room->'items') WITH ORDINALITY AS items(item, ordinal)
    WHERE item->>'kind' IN (SELECT kind FROM retired)
))
FROM space_blueprint JOIN space_blueprint_runtime USING (template_key, blueprint_version)
WHERE template_key = 'startrack' AND blueprint_version = 13;

INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT template_key, 14, spawn, default_room
FROM space_blueprint_runtime WHERE template_key = 'startrack' AND blueprint_version = 13;

UPDATE space_blueprint_default SET blueprint_version = 14 WHERE template_key = 'startrack';

ALTER TABLE space_furniture_catalog
    DROP CONSTRAINT space_furniture_interaction_shape,
    ADD CONSTRAINT space_furniture_interaction_shape CHECK ((
        NOT (definition ? 'interaction') OR (
            jsonb_typeof(definition->'interaction') = 'object'
            AND jsonb_typeof(definition #> '{interaction,capabilities}') = 'array'
            AND NOT jsonb_path_exists(definition, 'strict $.interaction.capabilities[*] ? (
                @.type() != "string" || (
                    @ != "seatable" && @ != "surface" && @ != "storage" && @ != "openable" &&
                    @ != "producer" && @ != "careable" && @ != "switchable" && @ != "panelEntry" && @ != "camera" &&
                    @ != "screenShare"
                )
            )', '{}', true)
            AND (definition #> '{interaction,capabilities}' ? 'seatable') = (definition->'interaction' ? 'seatCount')
            AND (NOT (definition->'interaction' ? 'seatCount') OR (
                jsonb_path_exists(definition, 'strict $.interaction.seatCount ? (
                    @.type() == "number" && @ >= 1 && @ <= $anchors && @ % 1 == 0
                )', jsonb_build_object('anchors', seat_anchor_count), true)
            ))
            AND (definition #> '{interaction,capabilities}' ? 'surface') = (definition->'interaction' ? 'surface')
            AND (NOT (definition->'interaction' ? 'surface') OR (
                jsonb_path_exists(definition, 'strict $.interaction.surface.slots ? (
                    @.type() == "number" && @ >= 1 && @ <= $anchors && @ % 1 == 0
                )', jsonb_build_object('anchors', surface_anchor_count), true)
            ))
            AND (definition #> '{interaction,capabilities}' ? 'storage') = (definition->'interaction' ? 'storage')
            AND (NOT (definition->'interaction' ? 'storage') OR (
                jsonb_path_exists(definition, 'strict $.interaction.storage.capacity ? (
                    @.type() == "number" && @ >= 1 && @ <= 64 && @ % 1 == 0
                )', '{}', true)
                AND jsonb_typeof(definition #> '{interaction,storage,kinds}') = 'array'
                AND NOT jsonb_path_exists(definition, 'strict $.interaction.storage.kinds[*] ? (
                    @.type() != "string" || @ == ""
                )', '{}', true)
            ))
            AND (definition #> '{interaction,capabilities}' ? 'producer') = (definition->'interaction' ? 'producer')
            AND (NOT (definition->'interaction' ? 'producer') OR (
                jsonb_path_exists(definition, 'strict $.interaction.producer.durationMs ? (
                    @.type() == "number" && @ >= 1 && @ <= 2147483647 && @ % 1 == 0
                )', '{}', true)
                AND jsonb_typeof(definition #> '{interaction,producer,kinds}') = 'array'
                AND NOT jsonb_path_exists(definition, 'strict $.interaction.producer.kinds[*] ? (
                    @.type() != "string" || @ == ""
                )', '{}', true)
                AND (definition #> '{interaction,capabilities}' ? 'surface')
            ))
            AND (definition #> '{interaction,capabilities}' ? 'careable') = (definition->'interaction' ? 'cooldownMs')
            AND (NOT (definition->'interaction' ? 'cooldownMs') OR (
                jsonb_path_exists(definition, 'strict $.interaction.cooldownMs ? (
                    @.type() == "number" && @ >= 1 && @ <= 2147483647 && @ % 1 == 0
                )', '{}', true)
            ))
            AND (definition #> '{interaction,capabilities}' ? 'panelEntry') = (definition->'interaction' ? 'panel')
            AND (NOT (definition->'interaction' ? 'panel') OR
                definition #>> '{interaction,panel}' IN ('dashboard', 'activities', 'music'))
        )
    ) IS TRUE);

UPDATE space_furniture_catalog
SET definition = jsonb_set(definition, '{interaction}',
    COALESCE(definition->'interaction', '{}'::jsonb) || jsonb_build_object(
        'capabilities', COALESCE(definition #> '{interaction,capabilities}', '[]'::jsonb) || '["screenShare"]'::jsonb
    ))
WHERE kind = 'projectScreen'
  AND NOT COALESCE(definition #> '{interaction,capabilities}' ? 'screenShare', false);

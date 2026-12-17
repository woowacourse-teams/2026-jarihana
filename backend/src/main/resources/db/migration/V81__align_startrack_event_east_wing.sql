-- The rendered east wing shares the same collision for browsers and realtime.
-- Repair existing event layouts without changing their published group pins.
CREATE FUNCTION pg_temp.patch_startrack_event_east_wing(areas jsonb, patch jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
    kept jsonb;
    removed integer;
BEGIN
    WITH entries AS (
        SELECT area, ordinal, (patch->'remove') @> jsonb_build_array(area) AS matches
        FROM jsonb_array_elements(areas) WITH ORDINALITY AS bounds(area, ordinal)
    )
    SELECT jsonb_agg(area ORDER BY ordinal) FILTER (WHERE NOT matches),
           count(*) FILTER (WHERE matches)
    INTO kept, removed
    FROM entries;

    IF removed <> jsonb_array_length(patch->'remove') THEN
        RAISE EXCEPTION 'Unexpected Startrack east wing collision: % matching areas', removed;
    END IF;
    RETURN kept || (patch->'add');
END
$$;

DO $repair$
DECLARE
    patch CONSTANT jsonb := $east_wing$
    {
      "remove": [
        {"minX":19.560606060606062,"maxX":33.015151515151516,"minZ":-25.045454545454547,"maxZ":-13.126623384665272,"level":1},
        {"minX":24.424242424242426,"maxX":33.015151515151516,"minZ":-4.18181813479005,"maxZ":2.493181818181818,"level":1},
        {"minX":19.46060606060606,"maxX":33.11515151515152,"minZ":-13.226623384665272,"maxZ":-13.026623384665273,"level":1},
        {"minX":19.46060606060606,"maxX":19.660606060606064,"minZ":-13.226623384665272,"maxZ":-12.495398433237707,"level":1},
        {"minX":19.46060606060606,"maxX":19.660606060606064,"minZ":-10.770033623005538,"maxZ":-6.218181771153687,"level":1},
        {"minX":19.46060606060606,"maxX":19.660606060606064,"minZ":-5.125813645452228,"maxZ":-4.08181813479005,"level":1},
        {"minX":19.46060606060606,"maxX":33.11515151515152,"minZ":-4.28181813479005,"maxZ":-4.08181813479005,"level":1},
        {"minX":19.46060606060606,"maxX":33.11515151515152,"minZ":-8.580920267225515,"maxZ":-8.380920267225516,"level":1},
        {"minX":19.46060606060606,"maxX":22.842424242424247,"minZ":-12.695398433237706,"maxZ":-12.495398433237707,"level":1},
        {"minX":19.46060606060606,"maxX":22.842424242424247,"minZ":-10.770033623005538,"maxZ":-10.57003362300554,"level":1},
        {"minX":19.46060606060606,"maxX":22.842424242424247,"minZ":-6.418181771153686,"maxZ":-6.218181771153687,"level":1},
        {"minX":19.46060606060606,"maxX":22.842424242424247,"minZ":-5.125813645452228,"maxZ":-4.925813645452228,"level":1},
        {"minX":25.28787878787879,"maxX":32.60606060606061,"minZ":-13.097041855083743,"maxZ":-11.962401748706997,"level":1}
      ],
      "add": [
        {"minX":19.560606060606062,"maxX":33.015151515151516,"minZ":-25.045454545454547,"maxZ":-12.22662343648414,"level":1},
        {"minX":19.660606060606064,"maxX":33.015151515151516,"minZ":-12.32662343648414,"maxZ":-12.12662343648414,"level":1},
        {"minX":19.46060606060606,"maxX":19.660606060606064,"minZ":-12.22662343648414,"maxZ":-11.595398419192344,"level":1},
        {"minX":19.46060606060606,"maxX":19.660606060606064,"minZ":-9.87003366049425,"maxZ":-5.318181808642399,"level":1},
        {"minX":19.46060606060606,"maxX":19.660606060606064,"minZ":-4.22581368294094,"maxZ":-3.381818048520522,"level":1},
        {"minX":19.46060606060606,"maxX":33.015151515151516,"minZ":-3.381818048520522,"maxZ":-3.1818180485205216,"level":1},
        {"minX":19.660606060606064,"maxX":33.015151515151516,"minZ":-7.6809203047142285,"maxZ":-7.480920304714229,"level":1},
        {"minX":19.660606060606064,"maxX":22.742424242424246,"minZ":-11.795398419192344,"maxZ":-11.595398419192344,"level":1},
        {"minX":19.660606060606064,"maxX":22.742424242424246,"minZ":-9.87003366049425,"maxZ":-9.670033660494251,"level":1},
        {"minX":19.660606060606064,"maxX":22.742424242424246,"minZ":-5.518181808642399,"maxZ":-5.318181808642399,"level":1},
        {"minX":19.660606060606064,"maxX":22.742424242424246,"minZ":-4.22581368294094,"maxZ":-4.0258136829409406,"level":1},
        {"minX":25.28787878787879,"maxX":32.60606060606061,"minZ":-12.197041855182176,"maxZ":-11.062401786195709,"level":1},
        {"minX":19.625606060606064,"maxX":20.835606060606064,"minZ":-11.605398419192342,"maxZ":-11.525398419192344,"level":1},
        {"minX":22.725606060606065,"maxX":23.775606060606062,"minZ":-9.877533660494251,"maxZ":-9.84253366049425,"level":1},
        {"minX":19.625606060606064,"maxX":20.835606060606064,"minZ":-5.328181808642399,"maxZ":-5.248181808642399,"level":1},
        {"minX":22.725606060606065,"maxX":23.775606060606062,"minZ":-4.23331368294094,"maxZ":-4.19831368294094,"level":1},
        {"minX":24.324242424242424,"maxX":24.524242424242427,"minZ":-3.2818180485205217,"maxZ":-1.10777783894486,"level":1},
        {"minX":24.324242424242424,"maxX":24.524242424242427,"minZ":0.052727223417975685,"maxZ":2.493181818181818,"level":1},
        {"minX":24.424242424242426,"maxX":33.015151515151516,"minZ":2.393181818181818,"maxZ":2.5931818181818183,"level":1},
        {"minX":24.424242424242426,"maxX":25.584747486605263,"minZ":-1.1352778389448601,"maxZ":-1.08027783894486,"level":1},
        {"minX":28.369696969696967,"maxX":29.46969696969697,"minZ":-1.6943181151693518,"maxZ":1.105681884830648,"level":1},
        {"minX":27.419696969696968,"maxX":30.01969696969697,"minZ":-3.171818048520522,"maxZ":-2.7318180485205215,"level":1},
        {"minX":27.744696969696967,"maxX":28.27469696969697,"minZ":-1.479318115169352,"maxZ":-0.9493181151693518,"level":1},
        {"minX":27.744696969696967,"maxX":28.27469696969697,"minZ":-0.5593181151693518,"maxZ":-0.02931811516935179,"level":1},
        {"minX":27.744696969696967,"maxX":28.27469696969697,"minZ":0.3606818848306482,"maxZ":0.8906818848306483,"level":1},
        {"minX":29.564696969696968,"maxX":30.09469696969697,"minZ":-1.479318115169352,"maxZ":-0.9493181151693518,"level":1},
        {"minX":29.564696969696968,"maxX":30.09469696969697,"minZ":-0.5593181151693518,"maxZ":-0.02931811516935179,"level":1},
        {"minX":29.564696969696968,"maxX":30.09469696969697,"minZ":0.3606818848306482,"maxZ":0.8906818848306483,"level":1}
      ]
    }
    $east_wing$::jsonb;
BEGIN
    -- Use the same group lock order as saves before changing the layout revision.
    PERFORM 1
    FROM groups AS g JOIN group_space AS s ON s.group_id = g.id
    JOIN space_blueprint AS b ON
        (s.blueprint_template_key, s.blueprint_version) = (b.template_key, b.blueprint_version)
    WHERE b.template_key = 'startrack-christmas'
      AND b.geometry ? 'grandstandCamera' AND b.geometry ? 'christmasScenery'
    ORDER BY g.id
    FOR UPDATE OF g;

    ALTER TABLE space_blueprint DISABLE TRIGGER immutable_space_blueprint;
    ALTER TABLE space_blueprint_movement DISABLE TRIGGER immutable_space_blueprint_movement;

    UPDATE space_blueprint AS b
    SET geometry = b.geometry || jsonb_build_object(
        'facilityWalk', pg_temp.patch_startrack_event_east_wing(b.geometry->'facilityWalk', patch),
        'facilityPlacement', pg_temp.patch_startrack_event_east_wing(b.geometry->'facilityPlacement', patch),
        'galaxyMeetingRoom', true
    )
    WHERE b.template_key = 'startrack-christmas'
      AND b.geometry ? 'grandstandCamera' AND b.geometry ? 'christmasScenery';

    UPDATE space_blueprint_movement AS m
    SET facility_walk = pg_temp.patch_startrack_event_east_wing(m.facility_walk, patch)
    FROM space_blueprint AS b
    WHERE (m.template_key, m.blueprint_version) = (b.template_key, b.blueprint_version)
      AND b.template_key = 'startrack-christmas' AND b.geometry @> '{"galaxyMeetingRoom":true}';

    ALTER TABLE space_blueprint_movement ENABLE TRIGGER immutable_space_blueprint_movement;
    ALTER TABLE space_blueprint ENABLE TRIGGER immutable_space_blueprint;

    UPDATE group_space AS s
    SET revision = s.revision + 1, updated_at = CURRENT_TIMESTAMP
    FROM space_blueprint AS b
    WHERE (s.blueprint_template_key, s.blueprint_version) = (b.template_key, b.blueprint_version)
      AND b.template_key = 'startrack-christmas' AND b.geometry @> '{"galaxyMeetingRoom":true}';
END
$repair$;

DROP FUNCTION pg_temp.patch_startrack_event_east_wing(jsonb, jsonb);

-- Model elevations for freestanding furniture whose usable top differs from its prop slots.
UPDATE space_furniture_catalog AS catalog
SET definition = jsonb_set(definition, '{interaction}',
    COALESCE(definition->'interaction', '{"capabilities":[]}'::jsonb) || tops.value)
FROM jsonb_each($catalog_tops$
{
  "musicConsole": {"topHeight":0.925},
  "bench": {"topHeight":0.78},
  "sofa": {"topHeight":0.675},
  "armchair": {"topHeight":0.66},
  "beanbag": {"topHeight":0.63, "roundTop":true},
  "stool": {"topHeight":0.70, "roundTop":true},
  "roundChair": {"topHeight":0.62, "roundTop":true},
  "clubSofa": {"topHeight":0.635},
  "gameChair": {"topHeight":0.548},
  "startrackPlanterBench": {"topHeight":0.49, "roundTop":true},
  "startrackBench": {"topHeight":0.50},
  "startrackCurvedBench": {"topHeight":0.50},
  "startrackLandingBench": {"topHeight":0.50},
  "startrackWingBench": {"topHeight":0.50},
  "kitchenCounter": {"topHeight":1.015}
}
$catalog_tops$::jsonb) AS tops
WHERE catalog.kind = tops.key;

-- The 13th-floor fixed furniture uses the model footprints, including the open
-- center of each curved bench. Remove the old full-height obstacles they replace.
-- Connect both stair lanes to the curved grandstand, and allow jumps between its tiers.
WITH replaced AS (
    SELECT value AS area FROM jsonb_array_elements($replaced_furniture$
    [
        {"maxX":-13.118181818181819,"maxZ":1.7622727272727268,"minX":-19.181818181818183,"minZ":1.0072727272727269,"level":1},
        {"maxX":-13.118181818181819,"maxZ":7.837272727272727,"minX":-19.181818181818183,"minZ":7.082272727272727,"level":1},
        {"maxX":-5.454545454545454,"maxZ":1.7622727272727268,"minX":-11.518181818181818,"minZ":1.0072727272727269,"level":1},
        {"maxX":-5.454545454545454,"maxZ":7.837272727272727,"minX":-11.518181818181818,"minZ":7.082272727272727,"level":1},
        {"maxX":11.811912225705328,"maxZ":10.456818181818182,"minX":4.9655172413793105,"minZ":9.560079805690492,"level":1},
        {"maxX":21.60606060606061,"maxZ":10.456818181818182,"minX":14.445141065830722,"minZ":9.560079805690492,"level":1},
        {"maxX":24.242424242424246,"maxZ":10.456818181818182,"minX":22.37878787878788,"minZ":9.560079805690492,"level":1}
    ]
    $replaced_furniture$::jsonb)
), tops AS (
    SELECT jsonb_agg(area ORDER BY name, ordinal) AS areas
    FROM jsonb_each($fixed_furniture_tops$
    {
        "Co-working lounge bench": [
          {"level":1,"minX":-19.18181818,"maxX":-13.11818182,"minZ":1.21227273,"maxZ":1.76227273,"topHeight":0.53},
          {"level":1,"minX":-19.18181818,"maxX":-13.11818182,"minZ":7.08227273,"maxZ":7.63227273,"topHeight":0.53},
          {"level":1,"minX":-22.39181818,"maxX":-19.18181818,"minZ":1.21227273,"maxZ":7.63227273,"topHeight":0.53,"radial":{"x":-19.18181818,"z":4.42227273,"outerRadius":3.21,"innerRadius":2.66}},
          {"level":1,"minX":-19.18181818,"maxX":-13.11818182,"minZ":1.00727273,"maxZ":1.38227273,"topHeight":0.99},
          {"level":1,"minX":-19.18181818,"maxX":-13.11818182,"minZ":7.46227273,"maxZ":7.83727273,"topHeight":0.99},
          {"level":1,"minX":-22.59681818,"maxX":-19.18181818,"minZ":1.00727273,"maxZ":7.83727273,"topHeight":0.99,"radial":{"x":-19.18181818,"z":4.42227273,"outerRadius":3.415,"innerRadius":3.04}},
          {"level":1,"minX":-11.51818182,"maxX":-5.45454545,"minZ":1.21227273,"maxZ":1.76227273,"topHeight":0.53},
          {"level":1,"minX":-11.51818182,"maxX":-5.45454545,"minZ":7.08227273,"maxZ":7.63227273,"topHeight":0.53},
          {"level":1,"minX":-5.45454545,"maxX":-2.24454545,"minZ":1.21227273,"maxZ":7.63227273,"topHeight":0.53,"radial":{"x":-5.45454545,"z":4.42227273,"outerRadius":3.21,"innerRadius":2.66}},
          {"level":1,"minX":-11.51818182,"maxX":-5.45454545,"minZ":1.00727273,"maxZ":1.38227273,"topHeight":0.99},
          {"level":1,"minX":-11.51818182,"maxX":-5.45454545,"minZ":7.46227273,"maxZ":7.83727273,"topHeight":0.99},
          {"level":1,"minX":-5.45454545,"maxX":-2.03954545,"minZ":1.00727273,"maxZ":7.83727273,"topHeight":0.99,"radial":{"x":-5.45454545,"z":4.42227273,"outerRadius":3.415,"innerRadius":3.04}}
        ],
        "Co-working lounge tables and chairs": [
          {"level":1,"minX":-21.02818182,"maxX":-19.60818182,"minZ":3.23227273,"maxZ":4.65227273,"topHeight":0.898,"radial":{"x":-20.31818182,"z":3.94227273,"outerRadius":0.71}},
          {"level":1,"minX":-21.13564035,"maxX":-20.42122032,"minZ":4.42953275,"maxZ":5.13997122,"topHeight":0.52},
          {"level":1,"minX":-18.39181818,"maxX":-16.97181818,"minZ":4.19227273,"maxZ":5.61227273,"topHeight":0.898,"radial":{"x":-17.68181818,"z":4.90227273,"outerRadius":0.71}},
          {"level":1,"minX":-18.685496,"maxX":-17.94415893,"minZ":5.2537998,"maxZ":5.99421265,"topHeight":0.52},
          {"level":1,"minX":-15.61909091,"maxX":-14.19909091,"minZ":3.41227273,"maxZ":4.83227273,"topHeight":0.898,"radial":{"x":-14.90909091,"z":4.12227273,"outerRadius":0.71}},
          {"level":1,"minX":-14.84323352,"maxX":-14.13981448,"minZ":4.63731983,"maxZ":5.33608406,"topHeight":0.52},
          {"level":1,"minX":-10.34636364,"maxX":-8.92636364,"minZ":4.19227273,"maxZ":5.61227273,"topHeight":0.898,"radial":{"x":-9.63636364,"z":4.90227273,"outerRadius":0.71}},
          {"level":1,"minX":-9.53332514,"maxX":-8.8189051,"minZ":5.38953275,"maxZ":6.09997122,"topHeight":0.52},
          {"level":1,"minX":-7.66454545,"maxX":-6.24454545,"minZ":3.38227273,"maxZ":4.80227273,"topHeight":0.898,"radial":{"x":-6.95454545,"z":4.09227273,"outerRadius":0.71}},
          {"level":1,"minX":-7.92772971,"maxX":-7.1886438,"minZ":4.46994348,"maxZ":5.2075416,"topHeight":0.52},
          {"level":1,"minX":-5.02818182,"maxX":-3.60818182,"minZ":4.11227273,"maxZ":5.53227273,"topHeight":0.898,"radial":{"x":-4.31818182,"z":4.82227273,"outerRadius":0.71}},
          {"level":1,"minX":-4.03493224,"maxX":-3.29268498,"minZ":5.15382066,"maxZ":5.89556742,"topHeight":0.52}
        ],
        "Focus window tables": [
          {"level":1,"minX":4.96551724,"maxX":11.81191223,"minZ":9.56007981,"maxZ":10.3287127,"topHeight":1.17},
          {"level":1,"minX":4.96551724,"maxX":11.81191223,"minZ":10.3287127,"maxZ":10.45681818,"topHeight":1.42},
          {"level":1,"minX":14.44514107,"maxX":21.60606061,"minZ":9.56007981,"maxZ":10.3287127,"topHeight":1.17},
          {"level":1,"minX":14.44514107,"maxX":21.60606061,"minZ":10.3287127,"maxZ":10.45681818,"topHeight":1.42},
          {"level":1,"minX":22.37878788,"maxX":24.24242424,"minZ":9.56007981,"maxZ":10.3287127,"topHeight":1.17},
          {"level":1,"minX":22.37878788,"maxX":24.24242424,"minZ":10.3287127,"maxZ":10.45681818,"topHeight":1.42}
        ],
        "Focus benches and desks": [
          {"level":1,"minX":4.96551724,"maxX":11.81191223,"minZ":2.53971201,"maxZ":3.17607564,"topHeight":0.58},
          {"level":1,"minX":4.96551724,"maxX":7.15012191,"minZ":4.76698473,"maxZ":5.99425746,"topHeight":0.915},
          {"level":1,"minX":5.29356148,"maxX":5.82356148,"minZ":6.27971201,"maxZ":6.79971201,"topHeight":0.52},
          {"level":1,"minX":6.27434201,"maxX":6.86278094,"minZ":6.47985803,"maxZ":7.05956599,"topHeight":0.52},
          {"level":1,"minX":7.3256705,"maxX":9.51027517,"minZ":4.76698473,"maxZ":5.99425746,"topHeight":0.915},
          {"level":1,"minX":7.65371473,"maxX":8.18371473,"minZ":6.27971201,"maxZ":6.79971201,"topHeight":0.52},
          {"level":1,"minX":8.61734306,"maxX":9.2400864,"minZ":6.46224732,"maxZ":7.07717669,"topHeight":0.52},
          {"level":1,"minX":9.68582375,"maxX":11.87042842,"minZ":4.76698473,"maxZ":5.99425746,"topHeight":0.915},
          {"level":1,"minX":10.01386799,"maxX":10.54386799,"minZ":6.27971201,"maxZ":6.79971201,"topHeight":0.52},
          {"level":1,"minX":10.99464853,"maxX":11.58308745,"minZ":6.47985803,"maxZ":7.05956599,"topHeight":0.52},
          {"level":1,"minX":14.44514107,"maxX":24.24242424,"minZ":2.53971201,"maxZ":3.17607564,"topHeight":0.58},
          {"level":1,"minX":14.44514107,"maxX":17.03030303,"minZ":4.76698473,"maxZ":5.99425746,"topHeight":0.915},
          {"level":1,"minX":14.76830895,"maxX":15.29830895,"minZ":6.27971201,"maxZ":6.79971201,"topHeight":0.52},
          {"level":1,"minX":15.74908949,"maxX":16.33752841,"minZ":6.47985803,"maxZ":7.05956599,"topHeight":0.52},
          {"level":1,"minX":17.3030303,"maxX":20.68181818,"minZ":4.76698473,"maxZ":5.99425746,"topHeight":0.915},
          {"level":1,"minX":18.2119697,"maxX":18.7419697,"minZ":6.27971201,"maxZ":6.79971201,"topHeight":0.52},
          {"level":1,"minX":19.17559803,"maxX":19.79834137,"minZ":6.46224732,"maxZ":7.07717669,"topHeight":0.52},
          {"level":1,"minX":20.95454545,"maxX":24.33333333,"minZ":4.76698473,"maxZ":5.99425746,"topHeight":0.915},
          {"level":1,"minX":21.86348485,"maxX":22.39348485,"minZ":6.27971201,"maxZ":6.79971201,"topHeight":0.52},
          {"level":1,"minX":22.84426539,"maxX":23.43270431,"minZ":6.47985803,"maxZ":7.05956599,"topHeight":0.52}
        ],
        "Focus window stools": [
          {"level":1,"minX":5.16864681,"maxX":5.69864681,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":6.28045455,"maxX":6.81045455,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":7.39226228,"maxX":7.92226228,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":8.50407001,"maxX":9.03407001,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":9.61587774,"maxX":10.14587774,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":10.72768548,"maxX":11.25768548,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":14.64827064,"maxX":15.17827064,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":15.84106061,"maxX":16.37106061,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":17.56833333,"maxX":18.09833333,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":19.29560606,"maxX":19.82560606,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":21.02287879,"maxX":21.55287879,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79},
          {"level":1,"minX":22.75015152,"maxX":23.28015152,"minZ":8.85171062,"maxZ":9.37171062,"topHeight":0.79}
        ],
        "Focus group tables and chairs": [
          {"level":1,"minX":5.61674504,"maxX":7.76674504,"minZ":0.19471201,"maxZ":1.34471201,"topHeight":0.9},
          {"level":1,"minX":5.85674504,"maxX":6.38674504,"minZ":-0.42028799,"maxZ":0.09971201,"topHeight":0.52},
          {"level":1,"minX":5.85674504,"maxX":6.38674504,"minZ":1.43971201,"maxZ":1.95971201,"topHeight":0.52},
          {"level":1,"minX":6.99674504,"maxX":7.52674504,"minZ":-0.42028799,"maxZ":0.09971201,"topHeight":0.52},
          {"level":1,"minX":6.99674504,"maxX":7.52674504,"minZ":1.43971201,"maxZ":1.95971201,"topHeight":0.52},
          {"level":1,"minX":9.06920063,"maxX":11.21920063,"minZ":0.19471201,"maxZ":1.34471201,"topHeight":0.9},
          {"level":1,"minX":9.30920063,"maxX":9.83920063,"minZ":-0.42028799,"maxZ":0.09971201,"topHeight":0.52},
          {"level":1,"minX":9.30920063,"maxX":9.83920063,"minZ":1.43971201,"maxZ":1.95971201,"topHeight":0.52},
          {"level":1,"minX":10.44920063,"maxX":10.97920063,"minZ":-0.42028799,"maxZ":0.09971201,"topHeight":0.52},
          {"level":1,"minX":10.44920063,"maxX":10.97920063,"minZ":1.43971201,"maxZ":1.95971201,"topHeight":0.52},
          {"level":1,"minX":15.25833333,"maxX":17.40833333,"minZ":0.19471201,"maxZ":1.34471201,"topHeight":0.9},
          {"level":1,"minX":15.49833333,"maxX":16.02833333,"minZ":-0.42028799,"maxZ":0.09971201,"topHeight":0.52},
          {"level":1,"minX":15.49833333,"maxX":16.02833333,"minZ":1.43971201,"maxZ":1.95971201,"topHeight":0.52},
          {"level":1,"minX":16.63833333,"maxX":17.16833333,"minZ":-0.42028799,"maxZ":0.09971201,"topHeight":0.52},
          {"level":1,"minX":16.63833333,"maxX":17.16833333,"minZ":1.43971201,"maxZ":1.95971201,"topHeight":0.52},
          {"level":1,"minX":20.57651515,"maxX":22.72651515,"minZ":0.19471201,"maxZ":1.34471201,"topHeight":0.9},
          {"level":1,"minX":20.81651515,"maxX":21.34651515,"minZ":-0.42028799,"maxZ":0.09971201,"topHeight":0.52},
          {"level":1,"minX":20.81651515,"maxX":21.34651515,"minZ":1.43971201,"maxZ":1.95971201,"topHeight":0.52},
          {"level":1,"minX":21.95651515,"maxX":22.48651515,"minZ":-0.42028799,"maxZ":0.09971201,"topHeight":0.52},
          {"level":1,"minX":21.95651515,"maxX":22.48651515,"minZ":1.43971201,"maxZ":1.95971201,"topHeight":0.52}
        ]
    }
    $fixed_furniture_tops$::jsonb) AS furniture(name, pieces)
    CROSS JOIN LATERAL jsonb_array_elements(pieces) WITH ORDINALITY AS surface(area, ordinal)
), grandstand AS (
    SELECT $tiers$
        [
          {"height":0.8400000041723251, "minX":-34.85, "maxX":-33.53},
          {"height":1.680000004172325, "minX":-36.65, "maxX":-35.07},
          {"height":2.520000000447035, "minX":-38.55, "maxX":-36.92}
        ]
    $tiers$::jsonb AS tiers, $stair_edges$
        [{"minZ":-9.37, "maxZ":-8.8}, {"minZ":1.6, "maxZ":2.17}]
    $stair_edges$::jsonb AS stair_edges, $fixture_tops$
        [
          {"minX":-42.78529179415656, "minZ":-13.270398950853206, "height":0.767},
          {"minX":-43.37496885755204, "minZ":-10.522821096794623, "height":0.767},
          {"minX":-42.21854977481572, "minZ":6.985356380373894, "height":0.767},
          {"minX":-37.28971212661462, "minZ":9.01906188571851, "height":0.767},
          {"minX":-23.584090904322533, "minZ":-5.53685785482112, "height":1.11},
          {"minX":-23.584090904322533, "minZ":-5.839913000386321, "height":1.11}
        ]
    $fixture_tops$::jsonb AS fixture_tops, '{"maxStepHeight":1.05}'::jsonb AS jump
), landings AS (
    SELECT jsonb_agg(jsonb_build_object('level', 1, 'walkSurface', '{"shape":"rect"}'::jsonb || tier || edge || jump)) AS surfaces
    FROM grandstand
    CROSS JOIN LATERAL jsonb_array_elements(tiers) AS tier
    CROSS JOIN LATERAL jsonb_array_elements(stair_edges) AS edge
)
INSERT INTO space_blueprint_movement (template_key, blueprint_version, facility_walk)
SELECT template_key, blueprint_version, walk.surfaces || landings.surfaces || tops.areas
FROM space_blueprint CROSS JOIN grandstand CROSS JOIN landings CROSS JOIN tops
CROSS JOIN LATERAL (
    SELECT jsonb_agg(
        CASE WHEN area->'walkSurface'->>'shape' = 'rect'
                  AND area->>'level' = '1'
                  AND (area->'walkSurface'->>'maxX')::numeric < -34
                  AND EXISTS (SELECT 1 FROM jsonb_array_elements(tiers) AS tier
                              WHERE tier->'height' = area->'walkSurface'->'height')
             THEN jsonb_set(area, '{walkSurface}', (area->'walkSurface') || jump)
             WHEN top.value IS NOT NULL THEN area || jsonb_build_object('topHeight', top.value->'height')
             ELSE area END ORDER BY ordinal) AS surfaces
    FROM jsonb_array_elements(geometry->'facilityWalk') WITH ORDINALITY AS entries(area, ordinal)
    LEFT JOIN LATERAL jsonb_array_elements(fixture_tops) AS top(value)
      ON area->>'level' = '1' AND NOT (area ? 'walkSurface')
      AND top.value->'minX' = area->'minX' AND top.value->'minZ' = area->'minZ'
    WHERE NOT EXISTS (SELECT 1 FROM replaced WHERE entries.area @> replaced.area)
) AS walk
WHERE template_key IN ('startrack', 'startrack-christmas')
  AND geometry ? 'grandstandCamera'
  AND geometry->'seatAnchors' ? 'floor-seat-156';

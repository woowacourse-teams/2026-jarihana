WITH steps AS (
    SELECT * FROM jsonb_each($plank_steps$
      {"startrackPlank":1.05,"startrackLandingPlank":1.05,"startrackWingPlank":1.05}
    $plank_steps$::jsonb)
)
UPDATE space_furniture_catalog AS furniture
SET definition = jsonb_set(definition, '{interaction,maxStepHeight}', steps.value)
FROM steps WHERE furniture.kind = steps.key;

-- Published blueprint rows and existing group pins are immutable. Extend their
-- movement geometry without replacing the blueprint or rewriting saved rooms.
CREATE TABLE space_blueprint_movement (
    template_key VARCHAR(32) NOT NULL,
    blueprint_version INTEGER NOT NULL,
    facility_walk JSONB NOT NULL CHECK (jsonb_typeof(facility_walk) = 'array'),
    PRIMARY KEY (template_key, blueprint_version),
    FOREIGN KEY (template_key, blueprint_version) REFERENCES space_blueprint
);
CREATE TRIGGER immutable_space_blueprint_movement BEFORE UPDATE OR DELETE ON space_blueprint_movement
FOR EACH ROW EXECUTE FUNCTION keep_published_space_blueprint();
CREATE TRIGGER retain_space_blueprint_movement BEFORE TRUNCATE ON space_blueprint_movement
FOR EACH STATEMENT EXECUTE FUNCTION keep_published_space_blueprint();

INSERT INTO space_blueprint_movement (template_key, blueprint_version, facility_walk)
SELECT template_key, blueprint_version, jsonb_agg(
    CASE WHEN area->>'id' = 'screen-plinth' THEN area || $surface$
        {"walkSurface":{"shape":"roundFront","x":0,"minZ":-10.505,"arcStartZ":-10.055,"halfWidth":4.73,"radiusZ":1.84,"height":0.22},
         "obstacle":{"x":0,"z":-10.075,"width":8.6,"depth":0.14}}
    $surface$::jsonb ELSE area END ORDER BY ordinal)
FROM space_blueprint CROSS JOIN LATERAL jsonb_array_elements(geometry->'facilityWalk')
    WITH ORDINALITY AS entries(area, ordinal)
WHERE template_key = 'startrack' AND blueprint_version = 17
GROUP BY template_key, blueprint_version;

-- Both readers see the same geometry and need access to its source columns.
-- New blueprints declare the shapes inline in facilityWalk.
CREATE VIEW space_blueprint_geometry WITH (security_invoker = true) AS
SELECT b.template_key, b.blueprint_version, b.geometry_schema_version,
       CASE WHEN m.facility_walk IS NULL THEN b.geometry
            ELSE jsonb_set(b.geometry, '{facilityWalk}', m.facility_walk) END AS geometry
FROM space_blueprint b LEFT JOIN space_blueprint_movement m USING (template_key, blueprint_version);

DO $$
DECLARE reader RECORD;
BEGIN
    FOR reader IN
        SELECT DISTINCT grantee FROM information_schema.column_privileges
        WHERE table_schema = current_schema() AND table_name = 'space_blueprint'
          AND privilege_type = 'SELECT' AND column_name = 'geometry'
          AND grantee NOT IN ('PUBLIC', current_user)
    LOOP
        EXECUTE format('GRANT SELECT ON space_blueprint_movement TO %I', reader.grantee);
        EXECUTE format('GRANT SELECT ON space_blueprint_geometry TO %I', reader.grantee);
    END LOOP;
END
$$;

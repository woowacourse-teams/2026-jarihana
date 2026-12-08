ALTER TABLE member_avatar
    ADD COLUMN details JSONB,
    ALTER COLUMN hair TYPE VARCHAR(24);

-- The realtime reader is granted individual columns and reads the same avatar appearance as the API.
DO $$
DECLARE
    reader RECORD;
BEGIN
    FOR reader IN
        SELECT columns.grantee FROM information_schema.column_privileges columns
        WHERE columns.table_schema = current_schema() AND columns.table_name = 'member_avatar'
            AND columns.column_name IN ('member_id', 'hair') AND columns.privilege_type = 'SELECT'
            AND columns.grantee NOT IN ('PUBLIC', current_user)
            AND NOT EXISTS (
                SELECT 1 FROM information_schema.table_privileges tables
                WHERE tables.table_schema = columns.table_schema AND tables.table_name = columns.table_name
                    AND tables.grantee = columns.grantee AND tables.privilege_type = 'SELECT'
            )
        GROUP BY columns.grantee
        HAVING count(DISTINCT columns.column_name) = 2
    LOOP
        EXECUTE format('GRANT SELECT (details) ON %I.member_avatar TO %I', current_schema(), reader.grantee);
    END LOOP;
END
$$;

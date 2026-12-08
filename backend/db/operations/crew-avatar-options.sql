-- Shared campaign setup. Included after setting ON_ERROR_STOP.
\if :{?apply}
\else
    \set apply false
\endif
\if :{?campaign}
\else
    \set campaign ''
\endif

BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TEMP TABLE crew_avatar_operation (
    campaign VARCHAR(64) NOT NULL CHECK (campaign ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
    apply BOOLEAN NOT NULL
) ON COMMIT DROP;
INSERT INTO crew_avatar_operation VALUES (:'campaign', :'apply');
SELECT apply AS persist_changes FROM crew_avatar_operation \gset

-- Share the same lock as the manifest writer. Dry runs leave application and operation rows unlocked.
\if :persist_changes
    SELECT pg_advisory_xact_lock(hashtextextended('crew-avatar-operations', 0));
    \set member_lock 'FOR UPDATE OF m'
\else
    \set member_lock ''
\endif

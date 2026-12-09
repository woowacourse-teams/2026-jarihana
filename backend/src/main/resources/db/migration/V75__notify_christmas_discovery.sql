-- Discovery notifications are delivered only after the finding is committed.
CREATE FUNCTION jarihana_notify_christmas_discovery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM pg_notify('jarihana_space_change', 'christmas-discovery:' || NEW.group_id || ':' || NEW.target_id);
    RETURN NULL;
END
$$;

CREATE TRIGGER notify_christmas_discovery AFTER INSERT ON group_christmas_action
FOR EACH ROW WHEN (NEW.event_key = 'christmas-2026' AND NEW.action_type IN ('FIND_GIFT', 'CHECK_SNOWMAN'))
EXECUTE FUNCTION jarihana_notify_christmas_discovery();

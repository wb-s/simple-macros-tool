-- Trigger: provision default workspaces and note for new organic users.
--
-- Fires after every INSERT on auth.users. Skipped for bulk-imported users:
-- set raw_app_meta_data = '{"skip_provisioning": true}' on any imported user
-- to prevent creating default workspaces or overwriting imported data.

CREATE OR REPLACE FUNCTION provision_new_user()
RETURNS TRIGGER AS $$
DECLARE
    meals_id    UUID;
    workouts_id UUID;
    note_name   TEXT;
BEGIN
    IF (NEW.raw_app_meta_data->>'skip_provisioning')::boolean IS TRUE THEN
        RETURN NEW;
    END IF;

    note_name := to_char(NOW(), 'FMMonth YYYY');

    INSERT INTO public.workspaces (user_id, name)
    VALUES (NEW.id, 'Meals')
    RETURNING id INTO meals_id;

    INSERT INTO public.notes (workspace_id, user_id, name)
    VALUES (meals_id, NEW.id, note_name);

    INSERT INTO public.workspaces (user_id, name)
    VALUES (NEW.id, 'Workouts')
    RETURNING id INTO workouts_id;

    INSERT INTO public.notes (workspace_id, user_id, name)
    VALUES (workouts_id, NEW.id, note_name);

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION provision_new_user();

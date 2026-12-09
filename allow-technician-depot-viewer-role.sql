BEGIN;

ALTER TABLE public.users DROP CONSTRAINT users_role_check;
ALTER TABLE public.users ADD CONSTRAINT users_role_check
  CHECK (role::text IN ('admin', 'user', 'manager', 'allconnect_viewer', 'technician_depot_viewer'));

COMMIT;

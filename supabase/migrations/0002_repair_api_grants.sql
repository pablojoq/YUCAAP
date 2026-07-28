-- Reparación segura para proyectos donde 0001 creó los objetos,
-- pero PostgREST responde "permission denied for table ...".
-- Puede ejecutarse más de una vez.

grant usage on schema public to authenticated, service_role;
grant select, insert, update on all tables in schema public to authenticated;
grant all privileges on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update on tables to authenticated;
alter default privileges in schema public
  grant all privileges on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;

-- Las funciones nuevas reciben EXECUTE de PUBLIC por defecto. Se conserva
-- únicamente lo requerido por la aplicación para crear la primera organización.
revoke all on function public.crear_organizacion(text) from public;
grant execute on function public.crear_organizacion(text) to authenticated;

notify pgrst, 'reload schema';

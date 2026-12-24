-- Deshacer 0005 (roles del piloto y privacidad de costos).
--
-- 0005 no cambia filas: sólo permisos y la función operar_campo. Para volver
-- exactamente al estado posterior a 0004:
--   1. Ejecutar este archivo completo (devuelve la lectura de costos por API).
--   2. Ejecutar de nuevo supabase/migrations/0004_multi_tenant_auth.sql completo
--      (reinstala operar_campo sin los controles de administrador; es repetible).

begin;
do $$
declare tabla text;
begin
  foreach tabla in array array['actividades_planificadas','ejecucion_productos','productos'] loop
    execute format('revoke select on public.%I from authenticated', tabla);
    execute format('grant select on public.%I to authenticated', tabla);
  end loop;
end $$;
grant select on public.costos, public.precios_producto to authenticated;
notify pgrst, 'reload schema';
commit;

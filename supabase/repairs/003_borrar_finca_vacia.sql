-- Borrar una finca creada por error, solo si está vacía.
-- Uso: cambia el nombre en la línea marcada, pega todo en Supabase → SQL Editor → Run.
-- Seguro: si hay más de una finca con ese nombre, o si la finca tiene lotes, planes,
-- productos, registros o cualquier otro dato, se detiene y no borra nada.
begin;
do $$
declare
  nombre_finca text := 'Lote #2';  -- ← nombre exacto de la finca a borrar
  finca uuid;
  cuantas int;
begin
  select count(*), min(id::text)::uuid into cuantas, finca
  from public.organizaciones where nombre = nombre_finca;
  if cuantas <> 1 then
    raise exception 'Hay % fincas llamadas «%». No se borró nada.', cuantas, nombre_finca;
  end if;
  delete from public.invitaciones_finca where organizacion_id = finca;
  delete from public.miembros_organizacion where organizacion_id = finca;
  -- Cualquier dato de la finca (lotes, planes, productos…) bloquea este borrado.
  delete from public.organizaciones where id = finca;
  raise notice 'Finca «%» borrada.', nombre_finca;
exception when foreign_key_violation then
  raise exception 'La finca «%» tiene datos; no se borró nada.', nombre_finca;
end $$;
commit;

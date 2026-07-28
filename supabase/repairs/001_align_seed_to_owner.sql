-- YucaApp · alinear la semilla con la organización del propietario.
--
-- Precondiciones:
--   1. Existe exactamente una membresía propietaria activa.
--   2. seed.sql ya creó la organización, programa y lote de demostración.
--
-- Es idempotente: puede ejecutarse nuevamente sin duplicar actividades.

do $$
declare
  target_org uuid;
  target_lot uuid;
  seed_org constant uuid := '00000000-0000-4000-8000-000000000001';
begin
  select organizacion_id
    into target_org
  from public.miembros_organizacion
  where rol = 'propietario'
    and activo
    and eliminado_en is null
  order by aceptado_en nulls last, creado_en
  limit 1;

  if target_org is null then
    raise exception 'No existe una membresía propietaria activa.';
  end if;

  -- Traslada todos los datos sembrados. Las tablas vacías se incluyen para que
  -- el bloque siga siendo seguro si ya hubo alguna captura de prueba.
  update public.productos set organizacion_id = target_org where organizacion_id = seed_org;
  update public.precios_producto set organizacion_id = target_org where organizacion_id = seed_org;
  update public.programas_base set organizacion_id = target_org where organizacion_id = seed_org;
  update public.actividades_base set organizacion_id = target_org where organizacion_id = seed_org;
  update public.actividad_base_productos set organizacion_id = target_org where organizacion_id = seed_org;
  update public.lotes set organizacion_id = target_org where organizacion_id = seed_org;
  update public.actividades_planificadas set organizacion_id = target_org where organizacion_id = seed_org;
  update public.planificada_productos set organizacion_id = target_org where organizacion_id = seed_org;
  update public.reprogramaciones set organizacion_id = target_org where organizacion_id = seed_org;
  update public.actividades_ejecutadas set organizacion_id = target_org where organizacion_id = seed_org;
  update public.ejecucion_productos set organizacion_id = target_org where organizacion_id = seed_org;
  update public.costos set organizacion_id = target_org where organizacion_id = seed_org;
  update public.pendientes set organizacion_id = target_org where organizacion_id = seed_org;
  update public.archivos set organizacion_id = target_org where organizacion_id = seed_org;
  update public.cosechas set organizacion_id = target_org where organizacion_id = seed_org;
  update public.historial_cambios set organizacion_id = target_org where organizacion_id = seed_org;

  select id into target_lot
  from public.lotes
  where organizacion_id = target_org
    and codigo = 'YUCA L-01'
    and eliminado_en is null
  limit 1;

  if target_lot is null then
    raise exception 'No se encontró el lote sembrado YUCA L-01.';
  end if;

  insert into public.actividades_planificadas (
    organizacion_id,
    lote_id,
    actividad_base_id,
    codigo,
    nombre,
    categoria,
    etapa,
    tipo_momento,
    valor_momento,
    fecha_objetivo_original,
    ventana_min_dias,
    ventana_max_dias,
    fecha_programada,
    tipo_disparador,
    condicion_texto,
    obligatoria,
    volumen_solucion_l,
    decision,
    origen
  )
  select
    target_org,
    l.id,
    a.id,
    a.codigo,
    a.nombre,
    a.categoria,
    a.etapa,
    a.tipo_momento,
    a.valor_momento,
    l.fecha_siembra + coalesce(a.valor_momento, 0),
    a.ventana_min_dias,
    a.ventana_max_dias,
    l.fecha_siembra + coalesce(a.valor_momento, 0),
    case a.tipo_momento
      when 'condicional' then 'condicional'
      when 'monitoreo' then 'monitoreo'
      when 'dependiente' then 'dependiente'
      else 'fecha_relativa'
    end,
    a.condicion_texto,
    a.obligatoria,
    case
      when a.volumen_aplicacion is not null
        and lower(coalesce(a.volumen_aplicacion_unidad, '')) = 'l/ha'
      then a.volumen_aplicacion * (l.area_m2 / 10000.0)
      else null
    end,
    'ninguna',
    'programa_base'
  from public.lotes l
  join public.programas_base p
    on p.organizacion_id = target_org
   and p.cultivo = l.cultivo
   and p.activo
   and p.eliminado_en is null
  join public.actividades_base a
    on a.programa_id = p.id
   and a.eliminado_en is null
  where l.id = target_lot
  on conflict (lote_id, codigo) do nothing;

  perform pg_notify('pgrst', 'reload schema');
end $$;

-- Resultado esperado: 29 actividades planificadas para YUCA L-01.
select
  o.nombre as organizacion,
  l.codigo as lote,
  count(ap.id) as actividades_planificadas
from public.organizaciones o
join public.lotes l on l.organizacion_id = o.id
left join public.actividades_planificadas ap
  on ap.lote_id = l.id
 and ap.eliminado_en is null
where exists (
  select 1
  from public.miembros_organizacion m
  where m.organizacion_id = o.id
    and m.rol = 'propietario'
    and m.activo
    and m.eliminado_en is null
)
group by o.nombre, l.codigo;

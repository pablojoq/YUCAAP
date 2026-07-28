-- YucaApp v2 · esquema inicial del piloto
create extension if not exists pgcrypto;

create type public.rol_organizacion as enum ('propietario', 'operador');
create type public.dimension_producto as enum ('masa', 'volumen');
create type public.tipo_dosis as enum ('superficie', 'planta', 'concentracion_mezcla', 'tanque', 'total');
create type public.decision_actividad as enum ('ninguna', 'cancelada', 'no_requerida');
create type public.resultado_ejecucion as enum ('completa', 'parcial', 'no_realizada');
create type public.estado_costo as enum ('real', 'estimado', 'por_confirmar');
create type public.estado_pendiente as enum ('pendiente', 'por_confirmar', 'resuelto', 'no_aplica');

create table public.organizaciones (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  moneda_default text not null default 'CRC',
  unidad_area_default text not null default 'm2',
  zona_horaria text not null default 'America/Costa_Rica',
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.miembros_organizacion (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  usuario_id uuid not null references auth.users on delete restrict,
  rol public.rol_organizacion not null,
  activo boolean not null default true,
  invitado_por uuid references auth.users,
  aceptado_en timestamptz,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (organizacion_id, usuario_id)
);

create or replace function public.es_miembro(org_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (
  select 1 from public.miembros_organizacion m
  where m.organizacion_id = org_id and m.usuario_id = auth.uid()
    and m.activo and m.eliminado_en is null
) $$;

create or replace function public.es_propietario(org_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (
  select 1 from public.miembros_organizacion m
  where m.organizacion_id = org_id and m.usuario_id = auth.uid()
    and m.rol = 'propietario' and m.activo and m.eliminado_en is null
) $$;

create or replace function public.crear_organizacion(nombre_organizacion text)
returns uuid language plpgsql security definer set search_path = public as $$
declare nueva_id uuid; usuario uuid := auth.uid();
begin
  if usuario is null then raise exception 'Autenticación requerida'; end if;
  if length(trim(nombre_organizacion)) < 2 then raise exception 'Nombre inválido'; end if;
  insert into organizaciones(nombre) values (trim(nombre_organizacion)) returning id into nueva_id;
  insert into miembros_organizacion(organizacion_id, usuario_id, rol, activo, aceptado_en)
  values (nueva_id, usuario, 'propietario', true, now());
  return nueva_id;
end $$;
revoke all on function public.crear_organizacion(text) from public;
grant execute on function public.crear_organizacion(text) to authenticated;

create table public.productos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  nombre_comercial text not null,
  categoria text not null,
  ingrediente_activo text,
  formulacion text,
  dimension public.dimension_producto not null,
  unidad_base text not null check (unidad_base in ('g', 'ml')),
  densidad_g_ml numeric check (densidad_g_ml > 0),
  contenido_ia numeric,
  contenido_ia_unidad text,
  composicion_nutrientes jsonb not null default '{}'::jsonb,
  dosis_recomendada_min numeric,
  dosis_recomendada_max numeric,
  dosis_tipo public.tipo_dosis,
  dosis_unidad text,
  precio_referencia numeric check (precio_referencia >= 0),
  carencia_dias integer check (carencia_dias >= 0),
  reingreso_horas integer check (reingreso_horas >= 0),
  estado text not null default 'activo' check (estado in ('activo', 'descontinuado')),
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (organizacion_id, nombre_comercial),
  check ((dimension = 'masa' and unidad_base = 'g') or (dimension = 'volumen' and unidad_base = 'ml'))
);

create table public.precios_producto (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  producto_id uuid not null references public.productos on delete restrict,
  fecha date not null,
  proveedor text,
  presentacion text,
  cantidad numeric not null check (cantidad > 0),
  unidad text not null,
  precio_total numeric not null check (precio_total >= 0),
  moneda text not null default 'CRC',
  precio_unitario_normalizado numeric generated always as (precio_total / cantidad) stored,
  origen text not null check (origen in ('compra', 'cotizacion', 'estimado')),
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.programas_base (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  nombre text not null,
  cultivo text not null,
  version integer not null default 1 check (version > 0),
  activo boolean not null default true,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (organizacion_id, nombre, version)
);

create table public.actividades_base (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  programa_id uuid not null references public.programas_base on delete restrict,
  codigo text not null,
  nombre text not null,
  categoria text not null,
  etapa text,
  tipo_momento text not null check (tipo_momento in ('dias_siembra', 'dependiente', 'condicional', 'monitoreo')),
  valor_momento integer,
  ventana_min_dias integer not null default 5 check (ventana_min_dias >= 0),
  ventana_max_dias integer not null default 5 check (ventana_max_dias >= 0),
  depende_de uuid references public.actividades_base,
  condicion_texto text,
  detalles text,
  obligatoria boolean not null default true,
  volumen_aplicacion numeric check (volumen_aplicacion >= 0),
  volumen_aplicacion_unidad text,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (programa_id, codigo)
);

create table public.actividad_base_productos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  actividad_base_id uuid not null references public.actividades_base on delete restrict,
  producto_id uuid not null references public.productos on delete restrict,
  dosis numeric not null check (dosis >= 0),
  dosis_unidad text not null,
  dosis_tipo public.tipo_dosis not null,
  obligatorio boolean not null default true,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (actividad_base_id, producto_id)
);

create table public.lotes (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  codigo text not null,
  nombre text not null,
  cultivo text not null default 'yuca',
  area_m2 numeric not null check (area_m2 > 0),
  distancia_surco_m numeric check (distancia_surco_m > 0),
  distancia_planta_m numeric check (distancia_planta_m > 0),
  plantas_teoricas integer check (plantas_teoricas >= 0),
  plantas_reales integer check (plantas_reales >= 0),
  fecha_siembra date not null,
  fecha_cosecha_estimada date,
  estado text not null default 'planificado' check (estado in ('planificado', 'activo', 'finalizado')),
  variedad text,
  variedad_por_confirmar boolean not null default false,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (organizacion_id, codigo)
);

create table public.actividades_planificadas (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  lote_id uuid not null references public.lotes on delete restrict,
  actividad_base_id uuid references public.actividades_base on delete restrict,
  codigo text not null,
  nombre text not null,
  categoria text not null,
  etapa text,
  tipo_momento text not null,
  valor_momento integer,
  fecha_objetivo_original date not null,
  ventana_min_dias integer not null check (ventana_min_dias >= 0),
  ventana_max_dias integer not null check (ventana_max_dias >= 0),
  fecha_programada date not null,
  tipo_disparador text not null check (tipo_disparador in ('fecha_relativa', 'dependiente', 'condicional', 'monitoreo')),
  condicion_texto text,
  depende_de uuid references public.actividades_planificadas,
  obligatoria boolean not null default true,
  costo_planificado numeric check (costo_planificado >= 0),
  volumen_solucion_l numeric check (volumen_solucion_l >= 0),
  decision public.decision_actividad not null default 'ninguna',
  decision_motivo text,
  decision_por uuid references auth.users,
  decision_en timestamptz,
  ultimo_recordatorio_en timestamptz,
  origen text not null check (origen in ('programa_base', 'manual', 'retroactiva')),
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (lote_id, codigo),
  check (
    decision = 'ninguna'
    or (decision_motivo is not null and decision_por is not null and decision_en is not null)
  )
);

create table public.planificada_productos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  planificada_id uuid not null references public.actividades_planificadas on delete restrict,
  producto_id uuid not null references public.productos on delete restrict,
  cantidad_original numeric not null check (cantidad_original >= 0),
  unidad_original text not null,
  cantidad_normalizada numeric,
  unidad_normalizada text,
  dosis_tipo public.tipo_dosis not null,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.reprogramaciones (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  planificada_id uuid not null references public.actividades_planificadas on delete restrict,
  fecha_anterior date not null,
  fecha_nueva date not null,
  motivo text not null check (length(trim(motivo)) > 0),
  usuario_id uuid not null references auth.users,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (fecha_anterior <> fecha_nueva)
);

create table public.actividades_ejecutadas (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  lote_id uuid not null references public.lotes on delete restrict,
  planificada_id uuid references public.actividades_planificadas on delete restrict,
  client_id uuid not null,
  resultado public.resultado_ejecucion not null,
  fecha_ejecucion date not null,
  fecha_estimada boolean not null default false,
  fecha_registro timestamptz not null default now(),
  responsable_id uuid references auth.users,
  registrado_por uuid not null references auth.users,
  reportado_por text,
  registro_indirecto boolean not null default false,
  duracion_registro_seg integer check (duracion_registro_seg > 0),
  area_m2 numeric check (area_m2 > 0),
  hora time,
  volumen_solucion_l numeric check (volumen_solucion_l >= 0),
  metodo text,
  equipo text,
  clima text,
  motivo_desviacion text,
  notas text,
  registro_completo boolean not null default false,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  unique (organizacion_id, client_id)
);

create table public.ejecucion_productos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  ejecucion_id uuid not null references public.actividades_ejecutadas on delete restrict,
  producto_id uuid not null references public.productos on delete restrict,
  producto_planificado_id uuid references public.planificada_productos on delete restrict,
  aplicado boolean not null,
  motivo_no_aplicado text,
  motivo_sustitucion text,
  cantidad numeric check (cantidad >= 0),
  unidad text,
  cantidad_normalizada numeric check (cantidad_normalizada >= 0),
  dosis_real_calculada numeric,
  precio_id uuid references public.precios_producto on delete restrict,
  costo_calculado numeric check (costo_calculado >= 0),
  costo_estado public.estado_costo,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (aplicado or motivo_no_aplicado is not null)
);

create table public.costos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  lote_id uuid not null references public.lotes on delete restrict,
  costo_padre_id uuid references public.costos on delete restrict,
  es_grupo boolean not null default false,
  descripcion text not null,
  categoria text not null check (categoria in ('producto', 'mano_obra', 'maquinaria', 'transporte', 'analisis', 'servicio', 'otro')),
  monto numeric not null check (monto >= 0),
  moneda text not null default 'CRC',
  metodo_reparto text check (metodo_reparto in ('igual', 'manual', 'por_area')),
  ejecucion_id uuid references public.actividades_ejecutadas on delete restrict,
  planificada_id uuid references public.actividades_planificadas on delete restrict,
  fecha_gasto date not null,
  fecha_uso date,
  estado public.estado_costo not null,
  notas text,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (
    (es_grupo and costo_padre_id is null and ejecucion_id is null and planificada_id is null)
    or not es_grupo
  ),
  check (estado <> 'estimado' or notas is not null)
);

create table public.pendientes (
  id uuid primary key default gen_random_uuid(),
  codigo bigint generated always as identity,
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  lote_id uuid not null references public.lotes on delete restrict,
  tema text not null,
  tipo text not null,
  dato_faltante text not null,
  prioridad text not null check (prioridad in ('baja', 'media', 'alta')),
  planificada_id uuid references public.actividades_planificadas on delete restrict,
  ejecucion_id uuid references public.actividades_ejecutadas on delete restrict,
  costo_id uuid references public.costos on delete restrict,
  producto_id uuid references public.productos on delete restrict,
  responsable_id uuid references auth.users,
  fecha_limite date,
  accion_recomendada text,
  estado public.estado_pendiente not null default 'pendiente',
  valor_resolucion text,
  resuelto_por uuid references auth.users,
  resuelto_en timestamptz,
  generado_automaticamente boolean not null default false,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (num_nonnulls(planificada_id, ejecucion_id, costo_id, producto_id) >= 1),
  check (
    estado not in ('resuelto', 'no_aplica')
    or (valor_resolucion is not null and resuelto_por is not null and resuelto_en is not null)
  )
);

create table public.archivos (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  nombre text not null,
  tipo_mime text not null,
  tamano_bytes integer not null check (tamano_bytes > 0 and tamano_bytes <= 10485760),
  ruta_storage text not null,
  ejecucion_id uuid references public.actividades_ejecutadas on delete restrict,
  costo_id uuid references public.costos on delete restrict,
  lote_id uuid references public.lotes on delete restrict,
  subido_por uuid not null references auth.users,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (num_nonnulls(ejecucion_id, costo_id, lote_id) >= 1)
);

create table public.cosechas (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  lote_id uuid not null references public.lotes on delete restrict,
  fecha date not null,
  area_cosechada_m2 numeric not null check (area_cosechada_m2 > 0),
  cantidad_kg numeric not null check (cantidad_kg >= 0),
  cantidad_vendida_kg numeric check (cantidad_vendida_kg >= 0),
  perdida_kg numeric check (perdida_kg >= 0),
  precio_unitario numeric check (precio_unitario >= 0),
  ingreso_total numeric check (ingreso_total >= 0),
  moneda text not null default 'CRC',
  comprador text,
  notas text,
  eliminado_en timestamptz,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create table public.historial_cambios (
  id bigint generated always as identity primary key,
  organizacion_id uuid not null references public.organizaciones on delete restrict,
  tabla text not null,
  registro_id uuid not null,
  accion text not null check (accion in ('insert', 'update', 'delete_logico')),
  cambios jsonb not null,
  usuario_id uuid references auth.users,
  creado_en timestamptz not null default now()
);

-- Situaciones derivadas; decisiones humanas permanecen almacenadas.
create or replace function public.estado_actividad(a public.actividades_planificadas, fecha_actual date default current_date)
returns text language plpgsql stable as $$
declare resultado public.resultado_ejecucion;
begin
  if a.decision = 'cancelada' then return 'cancelada'; end if;
  if a.decision = 'no_requerida' then return 'no_requerida'; end if;
  select e.resultado into resultado from public.actividades_ejecutadas e
    where e.planificada_id = a.id and e.eliminado_en is null
    order by e.fecha_ejecucion desc limit 1;
  if resultado = 'completa' then return 'ejecutada'; end if;
  if resultado = 'parcial' then return 'parcial'; end if;
  if a.tipo_disparador in ('condicional', 'monitoreo') then return 'pendiente_decision'; end if;
  if fecha_actual > a.fecha_programada + a.ventana_max_dias then return 'atrasada'; end if;
  if fecha_actual >= a.fecha_programada - a.ventana_min_dias then return 'en_ventana'; end if;
  return 'programada';
end $$;

create or replace function public.verificar_prorrateo()
returns trigger language plpgsql as $$
declare padre uuid; esperado numeric; asignado numeric;
begin
  if tg_op = 'DELETE' then padre := old.costo_padre_id;
  else padre := new.costo_padre_id;
  end if;
  if padre is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;
  select monto into esperado from public.costos where id = padre and es_grupo;
  select coalesce(sum(monto), 0) into asignado from public.costos
    where costo_padre_id = padre and eliminado_en is null;
  if esperado is distinct from asignado then
    raise exception 'El prorrateo (%) no coincide con el total (%)', asignado, esperado;
  end if;
  if tg_op = 'DELETE' then return old; else return new; end if;
end $$;
create constraint trigger costos_cuadran
after insert or update or delete on public.costos
deferrable initially deferred for each row execute function public.verificar_prorrateo();

create or replace function public.auditar_cambio()
returns trigger language plpgsql security definer set search_path = public as $$
declare nuevo jsonb := to_jsonb(new); anterior jsonb := to_jsonb(old);
begin
  if tg_op = 'INSERT' then
    insert into historial_cambios(organizacion_id, tabla, registro_id, accion, cambios, usuario_id)
    values (new.organizacion_id, tg_table_name, new.id, 'insert', nuevo, auth.uid());
  elsif tg_op = 'UPDATE' and nuevo is distinct from anterior then
    insert into historial_cambios(organizacion_id, tabla, registro_id, accion, cambios, usuario_id)
    values (new.organizacion_id, tg_table_name, new.id,
      case when new.eliminado_en is not null and old.eliminado_en is null then 'delete_logico' else 'update' end,
      jsonb_build_object('antes', anterior, 'despues', nuevo), auth.uid());
  end if;
  return new;
end $$;
create trigger audit_planificadas after insert or update on public.actividades_planificadas for each row execute function public.auditar_cambio();
create trigger audit_ejecuciones after insert or update on public.actividades_ejecutadas for each row execute function public.auditar_cambio();
create trigger audit_costos after insert or update on public.costos for each row execute function public.auditar_cambio();

-- RLS por organización.
alter table public.organizaciones enable row level security;
alter table public.miembros_organizacion enable row level security;
create policy organizaciones_leer on public.organizaciones for select using (public.es_miembro(id));
create policy organizaciones_editar on public.organizaciones for update using (public.es_propietario(id));
create policy miembros_leer on public.miembros_organizacion for select using (public.es_miembro(organizacion_id));
create policy miembros_propietario on public.miembros_organizacion for all using (public.es_propietario(organizacion_id)) with check (public.es_propietario(organizacion_id));

do $$
declare tabla text;
begin
  foreach tabla in array array[
    'productos','programas_base','actividades_base','actividad_base_productos','lotes',
    'actividades_planificadas','planificada_productos','reprogramaciones','cosechas'
  ] loop
    execute format('alter table public.%I enable row level security', tabla);
    execute format('create policy %I on public.%I for select using (public.es_miembro(organizacion_id))', tabla || '_leer', tabla);
    execute format('create policy %I on public.%I for all using (public.es_propietario(organizacion_id)) with check (public.es_propietario(organizacion_id))', tabla || '_propietario', tabla);
  end loop;
end $$;

do $$
declare tabla text;
begin
  foreach tabla in array array['precios_producto','costos','historial_cambios'] loop
    execute format('alter table public.%I enable row level security', tabla);
    execute format('create policy %I on public.%I for all using (public.es_propietario(organizacion_id)) with check (public.es_propietario(organizacion_id))', tabla || '_solo_propietario', tabla);
  end loop;
end $$;

do $$
declare tabla text;
begin
  foreach tabla in array array['actividades_ejecutadas','ejecucion_productos','pendientes','archivos'] loop
    execute format('alter table public.%I enable row level security', tabla);
    execute format('create policy %I on public.%I for select using (public.es_miembro(organizacion_id))', tabla || '_leer', tabla);
    execute format('create policy %I on public.%I for insert with check (public.es_miembro(organizacion_id))', tabla || '_crear', tabla);
    execute format('create policy %I on public.%I for update using (public.es_miembro(organizacion_id)) with check (public.es_miembro(organizacion_id))', tabla || '_editar', tabla);
  end loop;
end $$;

insert into storage.buckets (id, name, public, file_size_limit)
values ('evidencias', 'evidencias', false, 10485760)
on conflict (id) do update set public = false, file_size_limit = 10485760;

create policy evidencias_leer on storage.objects for select
using (
  bucket_id = 'evidencias'
  and public.es_miembro((storage.foldername(name))[1]::uuid)
);
create policy evidencias_crear on storage.objects for insert
with check (
  bucket_id = 'evidencias'
  and public.es_miembro((storage.foldername(name))[1]::uuid)
);

-- PostgREST exige privilegios SQL además de RLS.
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

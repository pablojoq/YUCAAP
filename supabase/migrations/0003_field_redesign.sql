-- Rediseño Plan → Lote → Ejecución. Migración aditiva; no elimina historia.
begin;
alter table public.programas_base add column if not exists familia_id uuid;
update public.programas_base set familia_id = id where familia_id is null;
alter table public.programas_base alter column familia_id set not null;
alter table public.programas_base alter column familia_id set default gen_random_uuid();
alter table public.actividades_base add column if not exists configuracion_campo jsonb;
alter table public.lotes add column if not exists programa_id uuid references public.programas_base(id),
  add column if not exists plan_snapshot jsonb;
alter table public.actividades_planificadas add column if not exists configuracion_campo jsonb;
alter table public.actividades_ejecutadas add column if not exists detalle_campo jsonb;
-- Vincular lotes antiguos por su referencia existente, sin regenerar cronogramas.
update public.lotes l set programa_id = (
  select b.programa_id from public.actividades_planificadas a join public.actividades_base b on b.id = a.actividad_base_id
  where a.lote_id = l.id and a.eliminado_en is null order by a.creado_en limit 1
) where programa_id is null;
create index if not exists programas_familia_idx on public.programas_base(organizacion_id, familia_id, version desc);
drop trigger if exists audit_programas_campo on public.programas_base;
create trigger audit_programas_campo after insert or update on public.programas_base for each row execute function public.auditar_cambio();
drop trigger if exists audit_lotes_campo on public.lotes;
create trigger audit_lotes_campo after insert or update on public.lotes for each row execute function public.auditar_cambio();
drop trigger if exists audit_productos_campo on public.productos;
create trigger audit_productos_campo after insert or update on public.productos for each row execute function public.auditar_cambio();

create table if not exists public.operaciones_campo (
  id uuid not null, organizacion_id uuid not null references public.organizaciones(id),
  usuario_id uuid not null references auth.users(id), resultado jsonb not null,
  creado_en timestamptz not null default now(), primary key(organizacion_id, id)
);
alter table public.operaciones_campo enable row level security;
drop policy if exists operaciones_campo_lectura on public.operaciones_campo;
create policy operaciones_campo_lectura on public.operaciones_campo for select using
  (public.es_miembro(organizacion_id) and usuario_id = auth.uid());
grant select on public.operaciones_campo to authenticated;
grant all on public.operaciones_campo to service_role;

create or replace function public.operar_campo(org uuid, command jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  actor uuid := auth.uid(); action text := command->>'type'; op uuid := (command->>'clientId')::uuid;
  result jsonb; source public.programas_base%rowtype; target_lot public.lotes%rowtype;
  target public.actividades_planificadas%rowtype; existing public.actividades_ejecutadas%rowtype;
  item jsonb; recipe jsonb; ex jsonb; new_id uuid; activity_id uuid; execution_id uuid;
  family uuid; revision integer; name text; lot_data jsonb; old_date date; new_date date;
  product_id uuid; affected integer := 0; ids jsonb := '{}'::jsonb;
begin
  if actor is null or not public.es_miembro(org) then raise exception 'Acceso requerido'; end if;
  -- Serializa reintentos/concurrencia dentro de la organización.
  perform pg_advisory_xact_lock(hashtextextended(org::text, 0));
  select resultado into result from operaciones_campo where organizacion_id = org and id = op;
  if found then return result; end if;
  if action in ('savePlan','createLot','plantingDate') and not public.es_propietario(org) then raise exception 'Acción del propietario'; end if;

  if action = 'savePlan' then
    if nullif(command->>'sourceId','') is not null then
      select * into strict source from programas_base where id = (command->>'sourceId')::uuid and organizacion_id = org and eliminado_en is null for update;
      family := source.familia_id;
      if exists(select 1 from programas_base where familia_id = family and version > source.version and eliminado_en is null) then raise exception 'Existe una versión más reciente'; end if;
    else family := op; end if;
    select coalesce(max(version),0)+1 into revision from programas_base where familia_id = family and organizacion_id = org;
    name := trim(command->>'name');
    if length(name) < 2 or jsonb_array_length(command->'activities') > 250 then raise exception 'Plan inválido'; end if;
    insert into programas_base(id,organizacion_id,nombre,cultivo,version,familia_id) values(op,org,name,'yuca',revision,family);
    for item in select value from jsonb_array_elements(command->'activities') loop
      ids := ids || jsonb_build_object(item->>'id', gen_random_uuid());
    end loop;
    for item in select value from jsonb_array_elements(command->'activities') loop
      activity_id := (ids->>(item->>'id'))::uuid;
      insert into actividades_base(id,organizacion_id,programa_id,codigo,nombre,categoria,etapa,tipo_momento,valor_momento,ventana_min_dias,ventana_max_dias,detalles,obligatoria,volumen_aplicacion,volumen_aplicacion_unidad,configuracion_campo)
      values(activity_id,org,op,activity_id::text,item->>'name','labor',item->>'phase',coalesce(item->>'kind','dias_siembra'),(item->>'day')::int,
        coalesce((item->>'before')::int,0),coalesce((item->>'endDay')::int-(item->>'day')::int,(item->>'after')::int,0),
        item->>'description',coalesce((item->>'mandatory')::boolean,true),(item->>'solutionL')::numeric,item->>'solutionUnit',jsonb_set(item,'{id}',to_jsonb(activity_id::text)));
      for recipe in select value from jsonb_array_elements(coalesce(item->'inputs','[]')) loop
        product_id := (recipe->>'productId')::uuid;
        if not exists(select 1 from productos where id=product_id and organizacion_id=org) then raise exception 'Producto ajeno al catálogo'; end if;
        insert into actividad_base_productos(organizacion_id,actividad_base_id,producto_id,dosis,dosis_unidad,dosis_tipo)
        values(org,activity_id,product_id,(recipe->>'dose')::numeric,recipe->>'unit',(recipe->>'basis')::tipo_dosis);
      end loop;
    end loop;
    for item in select value from jsonb_array_elements(command->'activities') loop
      if nullif(item->>'dependsOn','') is not null then
        update actividades_base set depende_de=(ids->>(item->>'dependsOn'))::uuid,
          configuracion_campo=jsonb_set(configuracion_campo,'{dependsOn}',coalesce(ids->(item->>'dependsOn'),'null'::jsonb)) where id=(ids->>(item->>'id'))::uuid;
      end if;
    end loop;
    result := jsonb_build_object('id',op,'version',revision);

  elsif action = 'product' then
    item := command->'product'; product_id := (item->>'id')::uuid;
    if exists(select 1 from productos where id=product_id and organizacion_id<>org) then raise exception 'Producto ajeno'; end if;
    if exists(select 1 from productos where id=product_id) and not public.es_propietario(org) then raise exception 'Acción del propietario'; end if;
    if exists(select 1 from productos where organizacion_id=org and lower(trim(nombre_comercial))=lower(trim(item->>'name')) and id<>product_id) then raise exception 'Producto duplicado'; end if;
    insert into productos(id,organizacion_id,nombre_comercial,categoria,ingrediente_activo,dimension,unidad_base,dosis_recomendada_max,dosis_unidad,estado)
    values(product_id,org,item->>'name',coalesce(nullif(item->>'category',''),'Insumo'),item->>'ingredient',
      case when item->>'unit' in ('cc','ml','L') then 'volumen'::dimension_producto else 'masa'::dimension_producto end,
      case when item->>'unit' in ('cc','ml','L') then 'ml' else 'g' end,(item->>'dose')::numeric,item->>'doseUnit',case when (item->>'active')::boolean then 'activo' else 'descontinuado' end)
    on conflict(id) do update set nombre_comercial=excluded.nombre_comercial,categoria=excluded.categoria,ingrediente_activo=excluded.ingrediente_activo,
      dosis_recomendada_max=excluded.dosis_recomendada_max,dosis_unidad=excluded.dosis_unidad,estado=excluded.estado,actualizado_en=now();
    result := jsonb_build_object('id',product_id);

  elsif action = 'createLot' then
    select * into strict source from programas_base where id=(command->>'planId')::uuid and organizacion_id=org and eliminado_en is null;
    lot_data := command->'lotSnapshot';
    if jsonb_array_length(lot_data->'activities')=0 then raise exception 'Plan sin actividades'; end if;
    insert into lotes(id,organizacion_id,codigo,nombre,area_m2,fecha_siembra,variedad,estado,programa_id,plan_snapshot)
    values(op,org,'L-'||op::text,command->>'name',(command->>'areaHa')::numeric*10000,(command->>'plantingDate')::date,command->>'variety','activo',source.id,
      jsonb_build_object('id',source.id,'name',source.nombre,'version',source.version));
    for item in select value from jsonb_array_elements(lot_data->'activities') loop
      activity_id := (item->>'id')::uuid;
      insert into actividades_planificadas(id,organizacion_id,lote_id,codigo,nombre,categoria,etapa,tipo_momento,valor_momento,fecha_objetivo_original,fecha_programada,ventana_min_dias,ventana_max_dias,tipo_disparador,obligatoria,origen,configuracion_campo)
      values(activity_id,org,op,activity_id::text,item->>'name','labor',item->>'phase',item->>'kind',(item->>'day')::int,(item->>'originalDate')::date,(item->>'date')::date,
        coalesce((item->>'before')::int,0),coalesce((item->>'endDay')::int-(item->>'day')::int,(item->>'after')::int,0),
        case when item->>'kind'='dias_siembra' then 'fecha_relativa' else item->>'kind' end,coalesce((item->>'mandatory')::boolean,true),'programa_base',item);
      for recipe in select value from jsonb_array_elements(coalesce(item->'quantities','[]')) loop
        product_id := (recipe->>'productId')::uuid;
        if not exists(select 1 from productos where id=product_id and organizacion_id=org) then raise exception 'Producto ajeno'; end if;
        insert into planificada_productos(organizacion_id,planificada_id,producto_id,cantidad_original,unidad_original,dosis_tipo)
        values(org,activity_id,product_id,(recipe->>'value')::numeric,recipe->>'unit',(recipe->>'basis')::tipo_dosis);
      end loop;
    end loop;
    for item in select value from jsonb_array_elements(lot_data->'activities') loop
      if nullif(item->>'dependsOn','') is not null then
        if not exists(select 1 from actividades_planificadas where id=(item->>'dependsOn')::uuid and lote_id=op) then raise exception 'Dependencia ajena al lote'; end if;
        update actividades_planificadas set depende_de=(item->>'dependsOn')::uuid where id=(item->>'id')::uuid and lote_id=op;
      end if;
    end loop;
    result := jsonb_build_object('id',op);

  elsif action in ('plantingDate','execute','extra','decision','details') then
    select * into strict target_lot from lotes where id=(command->>'lotId')::uuid and organizacion_id=org and eliminado_en is null for update;
    if action='plantingDate' then
      if target_lot.fecha_siembra <> (command->>'expectedDate')::date or target_lot.fecha_siembra < (now() at time zone 'America/Costa_Rica')::date then raise exception 'Cambio de siembra no permitido'; end if;
      for target in select * from actividades_planificadas a where lote_id=target_lot.id and eliminado_en is null and origen='programa_base' and decision='ninguna'
        and fecha_programada >= (now() at time zone 'America/Costa_Rica')::date and not exists(select 1 from actividades_ejecutadas e where e.planificada_id=a.id and e.eliminado_en is null) for update loop
        new_date := (command->>'date')::date + coalesce(target.valor_momento,0);
        if new_date<>target.fecha_programada then
          insert into reprogramaciones(organizacion_id,planificada_id,fecha_anterior,fecha_nueva,motivo,usuario_id) values(org,target.id,target.fecha_programada,new_date,'Cambio explícito de fecha de siembra',actor);
          update actividades_planificadas set fecha_programada=new_date,actualizado_en=now() where id=target.id;
          affected:=affected+1;
        end if;
      end loop;
      update lotes set fecha_siembra=(command->>'date')::date,actualizado_en=now() where id=target_lot.id;
      result:=jsonb_build_object('id',target_lot.id,'affected',affected);
    else
      if action='extra' then
        item:=command->'activity'; ex:=command->'execution'; activity_id:=op;
        insert into actividades_planificadas(id,organizacion_id,lote_id,codigo,nombre,categoria,etapa,tipo_momento,valor_momento,fecha_objetivo_original,fecha_programada,ventana_min_dias,ventana_max_dias,tipo_disparador,origen,configuracion_campo)
        values(op,org,target_lot.id,'EX-'||op::text,item->>'name','labor',item->>'phase','dias_siembra',((ex->>'date')::date-target_lot.fecha_siembra),(ex->>'date')::date,(ex->>'date')::date,0,0,'fecha_relativa','manual',item);
      else
        select * into strict target from actividades_planificadas where id=(command->>'activityId')::uuid and lote_id=target_lot.id and organizacion_id=org and eliminado_en is null for update;
        activity_id:=target.id;
      end if;
      if action='decision' then
        if exists(select 1 from actividades_ejecutadas where planificada_id=activity_id and eliminado_en is null) then raise exception 'La actividad ya tiene ejecución'; end if;
        update actividades_planificadas set decision='no_requerida',decision_motivo=command->>'reason',decision_por=actor,decision_en=now(),actualizado_en=now() where id=activity_id;
        result:=jsonb_build_object('id',activity_id);
      else
        ex:=command->'execution'; execution_id:=(ex->>'id')::uuid;
        if action='details' then
          select * into strict existing from actividades_ejecutadas where id=execution_id and lote_id=target_lot.id and organizacion_id=org and planificada_id=activity_id and eliminado_en is null for update;
          update actividades_ejecutadas set notas=ex->>'note',detalle_campo=ex,actualizado_en=now() where id=execution_id;
          update ejecucion_productos set eliminado_en=now() where ejecucion_id=execution_id and eliminado_en is null;
        else
          if action<>'extra' and target.decision<>'ninguna' then raise exception 'Actividad no requerida'; end if;
          if exists(select 1 from actividades_ejecutadas where planificada_id=activity_id and resultado='completa' and eliminado_en is null) then raise exception 'Actividad ya registrada'; end if;
          insert into actividades_ejecutadas(id,organizacion_id,lote_id,planificada_id,client_id,resultado,fecha_ejecucion,registrado_por,responsable_id,notas,registro_completo,detalle_campo)
          values(execution_id,org,target_lot.id,activity_id,op,(ex->>'outcome')::resultado_ejecucion,(ex->>'date')::date,actor,actor,ex->>'note',true,ex);
        end if;
        for recipe in select value from jsonb_array_elements(coalesce(ex->'inputs','[]')) loop
          product_id:=(recipe->>'productId')::uuid;
          if not exists(select 1 from productos where id=product_id and organizacion_id=org) then raise exception 'Producto ajeno'; end if;
          if (recipe->>'applied')::boolean and exists(select 1 from productos where id=product_id and (estado<>'activo' or eliminado_en is not null))
            and not exists(select 1 from ejecucion_productos where ejecucion_id=execution_id and producto_id=product_id) then raise exception 'Producto retirado'; end if;
          insert into ejecucion_productos(organizacion_id,ejecucion_id,producto_id,aplicado,cantidad,unidad,motivo_no_aplicado)
          values(org,execution_id,product_id,(recipe->>'applied')::boolean,(recipe->>'amount')::numeric,recipe->>'unit',case when (recipe->>'applied')::boolean then null else coalesce(recipe->>'reason','No utilizado') end);
        end loop;
        result:=jsonb_build_object('id',execution_id);
      end if;
    end if;
  else raise exception 'Operación desconocida'; end if;
  insert into operaciones_campo(id,organizacion_id,usuario_id,resultado) values(op,org,actor,result);
  return result;
end $$;
revoke all on function public.operar_campo(uuid,jsonb) from public;
grant execute on function public.operar_campo(uuid,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;

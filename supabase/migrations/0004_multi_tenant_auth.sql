-- Finca = organización existente. No se recrea ni elimina ningún registro agrícola.
begin;
create table if not exists public.perfiles (
 id uuid primary key references auth.users(id), nombre text not null default '',
 creado_en timestamptz not null default now(), actualizado_en timestamptz not null default now()
);
insert into public.perfiles(id,nombre) select id, coalesce(raw_user_meta_data->>'display_name','') from auth.users on conflict do nothing;
alter table public.perfiles enable row level security;
drop policy if exists perfil_propio on public.perfiles;
create policy perfil_propio on public.perfiles for select using(id=auth.uid());
create or replace function public.perfil_nuevo() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into public.perfiles(id,nombre) values(new.id,coalesce(new.raw_user_meta_data->>'display_name','')) on conflict do nothing; return new; end $$;
drop trigger if exists yuca_perfil on auth.users;
create trigger yuca_perfil after insert on auth.users for each row execute function public.perfil_nuevo();
alter table public.organizaciones add column if not exists creada_por uuid references auth.users;
update public.organizaciones o set creada_por=(select usuario_id from public.miembros_organizacion m where m.organizacion_id=o.id and rol='propietario' and activo and eliminado_en is null order by creado_en,id limit 1) where creada_por is null;
-- Si hay una organización sin propietario NO se inventa su identidad.
create index if not exists miembros_usuario_idx on public.miembros_organizacion(usuario_id) where activo and eliminado_en is null;
create index if not exists organizaciones_creador_idx on public.organizaciones(creada_por);
create table if not exists public.invitaciones_finca (
 id uuid primary key default gen_random_uuid(), organizacion_id uuid not null references public.organizaciones,
 email text not null check(email=lower(trim(email))), invitado_por uuid not null references auth.users,
 estado text not null default 'pending' check(estado in ('pending','accepted','cancelled','expired')),
 creado_en timestamptz not null default now(), expira_en timestamptz not null default now()+interval '7 days', aceptado_en timestamptz
);
create unique index if not exists invitacion_activa_idx on public.invitaciones_finca(organizacion_id,email) where estado='pending';
alter table public.invitaciones_finca enable row level security;
drop policy if exists invitaciones_admin on public.invitaciones_finca;
create policy invitaciones_admin on public.invitaciones_finca for select using(public.es_propietario(organizacion_id));
-- La membresía no se puede editar por REST: RPC controla último administrador y revocación.
revoke insert,update,delete on public.miembros_organizacion,public.organizaciones,public.perfiles,public.invitaciones_finca from authenticated;
revoke execute on function public.crear_organizacion(text) from authenticated;
create or replace function public.crear_finca(solicitud uuid,nombre text) returns uuid language plpgsql security definer set search_path=public as $$
declare actor uuid:=auth.uid(); existente uuid;
begin
 if actor is null or length(trim(nombre)) not between 2 and 100 then raise exception 'Datos inválidos'; end if;
 perform pg_advisory_xact_lock(hashtextextended(solicitud::text,0));
 select id into existente from public.organizaciones where id=solicitud and creada_por=actor;
 if found then return existente; end if;
 insert into public.organizaciones(id,nombre,creada_por) values(solicitud,trim(nombre),actor);
 insert into public.miembros_organizacion(organizacion_id,usuario_id,rol,aceptado_en) values(solicitud,actor,'propietario',now());
 return solicitud;
end $$;
create or replace function public.preparar_invitacion(org uuid,correo text) returns jsonb language plpgsql security definer set search_path=public as $$
declare destino text:=lower(trim(correo)); invitacion uuid; cuenta uuid;
begin
 if not public.es_propietario(org) or destino !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(destino)>254 then raise exception 'Acceso requerido'; end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text,0));
 select id into cuenta from auth.users where lower(email)=destino;
 if exists(select 1 from public.miembros_organizacion where organizacion_id=org and usuario_id=cuenta and activo and eliminado_en is null) then return jsonb_build_object('member',true); end if;
 update public.invitaciones_finca set estado='expired' where organizacion_id=org and email=destino and estado='pending' and expira_en<=now();
 insert into public.invitaciones_finca(organizacion_id,email,invitado_por) values(org,destino,auth.uid()) on conflict(organizacion_id,email) where estado='pending' do nothing returning id into invitacion;
 if invitacion is null then select id into invitacion from public.invitaciones_finca where organizacion_id=org and email=destino and estado='pending'; end if;
 return jsonb_build_object('id',invitacion,'existing',cuenta is not null);
end $$;
create or replace function public.mis_invitaciones() returns table(id uuid,nombre text) language sql stable security definer set search_path=public as $$
 select i.id,o.nombre from public.invitaciones_finca i join public.organizaciones o on o.id=i.organizacion_id
 join auth.users u on u.id=auth.uid() and u.email_confirmed_at is not null and lower(u.email)=i.email
 where i.estado='pending' and i.expira_en>now() and o.eliminado_en is null
$$;
create or replace function public.aceptar_invitacion(invitacion uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare i public.invitaciones_finca%rowtype; correo text; actor uuid:=auth.uid();
begin
 select lower(email) into correo from auth.users where id=actor and email_confirmed_at is not null;
 if correo is null then raise exception 'Confirma tu correo'; end if;
 select * into strict i from public.invitaciones_finca where id=invitacion for update;
 if i.email<>correo or i.estado not in ('pending','accepted') then raise exception 'Invitación no disponible'; end if;
 if i.estado='accepted' then
   if not public.es_miembro(i.organizacion_id) then raise exception 'Acceso retirado'; end if;
   return i.organizacion_id;
 end if;
 if i.expira_en<=now() or not public.es_propietario_invitador(i.organizacion_id,i.invitado_por) then raise exception 'Invitación vencida'; end if;
 insert into public.miembros_organizacion as membresia(organizacion_id,usuario_id,rol,activo,aceptado_en,invitado_por)
 values(i.organizacion_id,actor,'operador',true,now(),i.invitado_por)
 -- Una membresía retirada vuelve como operador, nunca con su rol administrativo anterior.
 -- Si otra transacción ya la activó, no cambiar su rol ni sobrescribir su auditoría.
 on conflict(organizacion_id,usuario_id) do update
 set rol=excluded.rol,activo=true,eliminado_en=null,
     aceptado_en=excluded.aceptado_en,invitado_por=excluded.invitado_por,actualizado_en=now()
 where not membresia.activo or membresia.eliminado_en is not null;
 update public.invitaciones_finca set estado='accepted',aceptado_en=now() where id=i.id;
 return i.organizacion_id;
end $$;
create or replace function public.es_propietario_invitador(org uuid,actor uuid) returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.miembros_organizacion where organizacion_id=org and usuario_id=actor and rol='propietario' and activo and eliminado_en is null)
$$;
create or replace function public.lista_miembros(org uuid) returns table(id uuid,nombre text,rol text) language plpgsql stable security definer set search_path=public as $$
begin
 if not public.es_miembro(org) then raise exception 'Acceso requerido'; end if;
 return query select m.usuario_id,coalesce(nullif(p.nombre,''),'Persona de la finca'),m.rol::text from public.miembros_organizacion m left join public.perfiles p on p.id=m.usuario_id where m.organizacion_id=org and m.activo and m.eliminado_en is null order by m.creado_en;
end $$;
create or replace function public.administrar_finca(org uuid,accion text,valor text) returns void language plpgsql security definer set search_path=public as $$
declare objetivo public.miembros_organizacion%rowtype;
begin
 perform pg_advisory_xact_lock(hashtextextended(org::text,0));
 if not public.es_propietario(org) then raise exception 'Acceso requerido'; end if;
 if accion='rename' then
   if length(trim(valor)) not between 2 and 100 then raise exception 'Nombre inválido'; end if;
   update public.organizaciones set nombre=trim(valor),actualizado_en=now() where id=org;
 elsif accion='remove' then
   select * into strict objetivo from public.miembros_organizacion where organizacion_id=org and usuario_id=valor::uuid and activo and eliminado_en is null for update;
   if objetivo.rol='propietario' and (select count(*) from public.miembros_organizacion where organizacion_id=org and rol='propietario' and activo and eliminado_en is null)<=1 then raise exception 'Último administrador'; end if;
   update public.miembros_organizacion set activo=false,actualizado_en=now() where id=objetivo.id;
   update public.invitaciones_finca set estado='cancelled' where organizacion_id=org and estado='pending' and email=(select lower(email) from auth.users where id=valor::uuid);
 elsif accion='cancel' then update public.invitaciones_finca set estado='cancelled' where id=valor::uuid and organizacion_id=org and estado='pending';
 else raise exception 'Acción inválida'; end if;
end $$;
-- Sólo RPC transaccional escribe datos agrícolas; evita referencias cruzadas por REST.
do $$ declare t text; begin
 foreach t in array array['productos','programas_base','actividades_base','actividad_base_productos','lotes','actividades_planificadas','planificada_productos','reprogramaciones','actividades_ejecutadas','ejecucion_productos','operaciones_campo'] loop
 execute format('revoke insert,update,delete on public.%I from authenticated',t);
 end loop;
end $$;

-- Definición explícita y versionada: mismo motor de 0003, sin los dos límites
-- operativos de propietario. No depende del texto ni del formato de la función remota.
-- CREATE OR REPLACE conserva su identidad, dependencias y privilegios existentes.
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
  -- Todos los miembros activos tienen las mismas capacidades agrícolas.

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
    -- Todos los miembros activos tienen las mismas capacidades agrícolas.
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
revoke all on function public.perfil_nuevo(),public.es_propietario_invitador(uuid,uuid),public.crear_finca(uuid,text),public.preparar_invitacion(uuid,text),public.mis_invitaciones(),public.aceptar_invitacion(uuid),public.lista_miembros(uuid),public.administrar_finca(uuid,text,text) from public;
grant execute on function public.crear_finca(uuid,text),public.preparar_invitacion(uuid,text),public.mis_invitaciones(),public.aceptar_invitacion(uuid),public.lista_miembros(uuid),public.administrar_finca(uuid,text,text) to authenticated;
grant select on public.perfiles,public.invitaciones_finca to authenticated;
notify pgrst,'reload schema';
commit;

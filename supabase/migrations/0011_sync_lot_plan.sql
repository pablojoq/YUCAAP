-- YucaApp 0011 · Actualizar un lote al plan nuevo.
--
-- Acción syncLotPlan en operar_campo (sólo administrador): el lote pasa a otro plan
-- (normalmente la versión más reciente del suyo). Se conservan las labores con historia
-- (registros vigentes, decisiones «no requerida», adicionales); las pendientes del plan
-- anterior se retiran (eliminado_en) y se agregan las del plan nuevo que el lote no tenga
-- ya con el mismo nombre. Repetible. Requiere 0010.

begin;

-- Definición completa de 0010 con la acción syncLotPlan (0011).
create or replace function public.operar_campo(org uuid, command jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  actor uuid := auth.uid(); action text := command->>'type'; op uuid := (command->>'clientId')::uuid;
  result jsonb; source public.programas_base%rowtype; target_lot public.lotes%rowtype;
  target public.actividades_planificadas%rowtype; existing public.actividades_ejecutadas%rowtype;
  item jsonb; recipe jsonb; ex jsonb; new_id uuid; activity_id uuid; execution_id uuid;
  family uuid; revision integer; name text; lot_data jsonb; old_date date; new_date date;
  product_id uuid; affected integer := 0; ids jsonb := '{}'::jsonb;
  responsible uuid; captured timestamptz; duration integer; reason text := nullif(trim(coalesce(command->>'reason','')),'');
  before jsonb;
begin
  if actor is null or not public.es_miembro(org) then raise exception 'Acceso requerido'; end if;
  -- Serializa reintentos/concurrencia dentro de la organización.
  perform pg_advisory_xact_lock(hashtextextended(org::text, 0));
  select resultado into result from operaciones_campo where organizacion_id = org and id = op;
  if found then return result; end if;
  -- 0007: lotes y planes completos, sólo administrador; planificación, técnico o administrador.
  if action in ('createLot','syncLotPlan','plantingDate','editLot','archiveLot','restoreLot','archivePlan','restorePlan') and not public.es_propietario(org) then raise exception 'Acción del propietario'; end if;
  if action in ('savePlan','decision','reschedule','undoDecision','removeExtra') and not public.es_planificador(org) then raise exception 'Acción del técnico o administrador'; end if;
  if action in ('archiveLot','archivePlan','annul','reschedule','removeExtra') and (reason is null or length(reason)>300) then raise exception 'Motivo requerido'; end if;

  if action = 'savePlan' then
    if nullif(command->>'sourceId','') is not null then
      select * into strict source from programas_base where id = (command->>'sourceId')::uuid and organizacion_id = org and eliminado_en is null for update;
      family := source.familia_id;
      if exists(select 1 from programas_base where familia_id = family and version > source.version and eliminado_en is null) then raise exception 'Existe una versión más reciente'; end if;
    else family := op; end if;
    select coalesce(max(version),0)+1 into revision from programas_base where familia_id = family and organizacion_id = org;
    name := trim(command->>'name');
    if length(name) < 2 or jsonb_array_length(command->'activities') > 250 then raise exception 'Plan inválido'; end if;
    -- 0008: límites de etapa y cosecha prevista; si no llegan, se heredan de la versión anterior.
    insert into programas_base(id,organizacion_id,nombre,cultivo,version,familia_id,configuracion)
    values(op,org,name,'yuca',revision,family,
      case when jsonb_typeof(command->'config')='object'
        and (command->'config'->>'prepStart')::int < 0
        and (command->'config'->>'engStart')::int > 0
        and (command->'config'->>'harvest')::int > (command->'config'->>'engStart')::int
      then jsonb_build_object('prepStart',(command->'config'->>'prepStart')::int,'engStart',(command->'config'->>'engStart')::int,'harvest',(command->'config'->>'harvest')::int)
      else source.configuracion end);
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
    -- 0005: editar un producto existente es acción del administrador.
    if exists(select 1 from productos where id=product_id) and not public.es_planificador(org) then raise exception 'Acción del técnico o administrador'; end if;
    if exists(select 1 from productos where organizacion_id=org and lower(trim(nombre_comercial))=lower(trim(item->>'name')) and id<>product_id) then raise exception 'Producto duplicado'; end if;
    insert into productos(id,organizacion_id,nombre_comercial,categoria,ingrediente_activo,dimension,unidad_base,dosis_recomendada_max,dosis_unidad,estado,catalogo_id)
    values(product_id,org,item->>'name',coalesce(nullif(item->>'category',''),'Insumo'),item->>'ingredient',
      case when item->>'unit' in ('cc','ml','L') then 'volumen'::dimension_producto else 'masa'::dimension_producto end,
      case when item->>'unit' in ('cc','ml','L') then 'ml' else 'g' end,(item->>'dose')::numeric,item->>'doseUnit',case when (item->>'active')::boolean then 'activo' else 'descontinuado' end,
      -- 0010: vínculo opcional con la ficha del catálogo SFE (se ignora si no existe).
      (select c.id from catalogo_sfe c where c.id=nullif(item->>'catalogId','')))
    on conflict(id) do update set nombre_comercial=excluded.nombre_comercial,categoria=excluded.categoria,ingrediente_activo=excluded.ingrediente_activo,
      dosis_recomendada_max=excluded.dosis_recomendada_max,dosis_unidad=excluded.dosis_unidad,estado=excluded.estado,catalogo_id=excluded.catalogo_id,actualizado_en=now();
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

  -- 0011: pasar un lote existente a otro plan (p. ej. la versión nueva del suyo).
  -- Se conserva lo que tiene historia; lo pendiente del plan anterior se reemplaza.
  elsif action = 'syncLotPlan' then
    select * into strict target_lot from lotes where id=(command->>'lotId')::uuid and organizacion_id=org and eliminado_en is null for update;
    select * into strict source from programas_base where id=(command->>'planId')::uuid and organizacion_id=org and eliminado_en is null;
    lot_data := command->'lotSnapshot';
    if jsonb_typeof(lot_data->'activities') <> 'array' then raise exception 'Plan inválido'; end if;
    update actividades_planificadas ap set eliminado_en=now(),actualizado_en=now()
     where ap.lote_id=target_lot.id and ap.eliminado_en is null and ap.origen='programa_base' and ap.decision='ninguna'
       and not exists(select 1 from actividades_ejecutadas e where e.planificada_id=ap.id and e.eliminado_en is null);
    for item in select value from jsonb_array_elements(lot_data->'activities') loop
      activity_id := (item->>'id')::uuid;
      -- No repetir una labor que el lote ya conserva (mismo nombre) ni reutilizar ids.
      if exists(select 1 from actividades_planificadas where id=activity_id)
        or exists(select 1 from actividades_planificadas where lote_id=target_lot.id and eliminado_en is null
                  and lower(trim(nombre))=lower(trim(item->>'name'))) then continue; end if;
      insert into actividades_planificadas(id,organizacion_id,lote_id,codigo,nombre,categoria,etapa,tipo_momento,valor_momento,fecha_objetivo_original,fecha_programada,ventana_min_dias,ventana_max_dias,tipo_disparador,obligatoria,origen,configuracion_campo)
      values(activity_id,org,target_lot.id,activity_id::text,item->>'name','labor',item->>'phase',item->>'kind',(item->>'day')::int,(item->>'originalDate')::date,(item->>'date')::date,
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
      if nullif(item->>'dependsOn','') is not null
        and exists(select 1 from actividades_planificadas where id=(item->>'dependsOn')::uuid and lote_id=target_lot.id and eliminado_en is null) then
        update actividades_planificadas set depende_de=(item->>'dependsOn')::uuid where id=(item->>'id')::uuid and lote_id=target_lot.id;
      end if;
    end loop;
    update lotes set programa_id=source.id,plan_snapshot=jsonb_build_object('id',source.id,'name',source.nombre,'version',source.version),actualizado_en=now()
     where id=target_lot.id;
    result := jsonb_build_object('id',target_lot.id);

  -- 0006: gestión de lotes y planes (archivar con motivo, restaurar, editar).
  elsif action in ('editLot','archiveLot') then
    select * into strict target_lot from lotes where id=(command->>'lotId')::uuid and organizacion_id=org and eliminado_en is null for update;
    if action='editLot' then
      name := trim(coalesce(command->>'name',''));
      if length(name) not between 2 and 120 or length(trim(coalesce(command->>'variety',''))) not between 1 and 80
        or (command->>'areaHa')::numeric <= 0 or (command->>'areaHa')::numeric > 1000 then raise exception 'Datos del lote inválidos'; end if;
      update lotes set nombre=name,variedad=trim(command->>'variety'),area_m2=(command->>'areaHa')::numeric*10000,actualizado_en=now() where id=target_lot.id;
    else
      update lotes set eliminado_en=now(),archivado_motivo=reason,archivado_por=actor,actualizado_en=now() where id=target_lot.id;
    end if;
    result := jsonb_build_object('id',target_lot.id);

  elsif action = 'restoreLot' then
    select * into strict target_lot from lotes where id=(command->>'lotId')::uuid and organizacion_id=org and eliminado_en is not null for update;
    update lotes set eliminado_en=null,archivado_motivo=null,archivado_por=null,actualizado_en=now() where id=target_lot.id;
    result := jsonb_build_object('id',target_lot.id);

  elsif action in ('archivePlan','restorePlan') then
    family := (command->>'familyId')::uuid;
    if action='archivePlan' then
      update programas_base set eliminado_en=now(),archivado_motivo=reason,archivado_por=actor,actualizado_en=now()
        where familia_id=family and organizacion_id=org and eliminado_en is null;
    else
      update programas_base set eliminado_en=null,archivado_motivo=null,archivado_por=null,actualizado_en=now()
        where familia_id=family and organizacion_id=org and eliminado_en is not null and archivado_por is not null;
    end if;
    get diagnostics affected = row_count;
    if affected = 0 then raise exception 'Plan no encontrado'; end if;
    result := jsonb_build_object('familyId',family,'versions',affected);

  -- 0006: correcciones sobre una actividad del lote.
  elsif action in ('annul','reschedule','undoDecision','removeExtra') then
    select * into strict target_lot from lotes where id=(command->>'lotId')::uuid and organizacion_id=org and eliminado_en is null for update;
    select * into strict target from actividades_planificadas where id=(command->>'activityId')::uuid and lote_id=target_lot.id and organizacion_id=org and eliminado_en is null for update;
    if action='annul' then
      select * into strict existing from actividades_ejecutadas where id=(command->>'executionId')::uuid and planificada_id=target.id and organizacion_id=org and eliminado_en is null for update;
      if not public.es_propietario(org) and not (existing.registrado_por=actor and existing.fecha_registro > now() - interval '24 hours') then
        raise exception 'Sólo puedes anular tus registros de las últimas 24 horas'; end if;
      update actividades_ejecutadas set eliminado_en=now(),anulado_por=actor,anulado_motivo=reason,actualizado_en=now() where id=existing.id;
      update ejecucion_productos set eliminado_en=now() where ejecucion_id=existing.id and eliminado_en is null;
      -- Una actividad adicional sin registros vivos deja de existir en el lote.
      if target.origen='manual' and not exists(select 1 from actividades_ejecutadas where planificada_id=target.id and eliminado_en is null) then
        update actividades_planificadas set eliminado_en=now(),actualizado_en=now() where id=target.id;
      end if;
      result := jsonb_build_object('id',existing.id);
    elsif action='reschedule' then
      new_date := (command->>'date')::date;
      if target.fecha_programada <> (command->>'expectedDate')::date then raise exception 'La fecha cambió'; end if;
      if new_date = target.fecha_programada then raise exception 'Elige una fecha diferente'; end if;
      if exists(select 1 from actividades_ejecutadas where planificada_id=target.id and eliminado_en is null) then raise exception 'La actividad ya tiene ejecución'; end if;
      insert into reprogramaciones(organizacion_id,planificada_id,fecha_anterior,fecha_nueva,motivo,usuario_id) values(org,target.id,target.fecha_programada,new_date,reason,actor);
      update actividades_planificadas set fecha_programada=new_date,actualizado_en=now() where id=target.id;
      result := jsonb_build_object('id',target.id);
    elsif action='undoDecision' then
      if target.decision='ninguna' then raise exception 'La actividad no tiene decisión'; end if;
      update actividades_planificadas set decision='ninguna',decision_motivo=null,decision_por=null,decision_en=null,actualizado_en=now() where id=target.id;
      result := jsonb_build_object('id',target.id);
    else
      if target.origen<>'manual' then raise exception 'Sólo se quitan actividades adicionales'; end if;
      update ejecucion_productos ep set eliminado_en=now() from actividades_ejecutadas e
        where ep.ejecucion_id=e.id and e.planificada_id=target.id and ep.eliminado_en is null;
      update actividades_ejecutadas set eliminado_en=now(),anulado_por=actor,anulado_motivo=reason,actualizado_en=now() where planificada_id=target.id and eliminado_en is null;
      update actividades_planificadas set eliminado_en=now(),actualizado_en=now() where id=target.id;
      result := jsonb_build_object('id',target.id);
    end if;

  -- 0009: corregir un registro (fecha, resultado, quién, nota e insumos) con historial.
  elsif action = 'correct' then
    if reason is not null and length(reason)>300 then raise exception 'Motivo demasiado largo'; end if;
    select * into strict target_lot from lotes where id=(command->>'lotId')::uuid and organizacion_id=org and eliminado_en is null for update;
    select * into strict target from actividades_planificadas where id=(command->>'activityId')::uuid and lote_id=target_lot.id and organizacion_id=org and eliminado_en is null for update;
    ex:=command->'execution'; execution_id:=(ex->>'id')::uuid;
    select * into strict existing from actividades_ejecutadas where id=execution_id and planificada_id=target.id and organizacion_id=org and eliminado_en is null for update;
    if not public.es_propietario(org) and not (existing.registrado_por=actor and existing.fecha_registro > now() - interval '24 hours') then
      raise exception 'Sólo puedes corregir tus registros de las últimas 24 horas'; end if;
    new_date := (ex->>'date')::date;
    if new_date > (now() at time zone 'America/Costa_Rica')::date then raise exception 'La fecha no puede ser futura'; end if;
    if new_date < target_lot.fecha_siembra - 400 then raise exception 'Fecha fuera del ciclo del lote'; end if;
    if (ex->>'outcome')='completa' and exists(select 1 from actividades_ejecutadas where planificada_id=target.id and resultado='completa' and eliminado_en is null and id<>existing.id)
      then raise exception 'Actividad ya registrada'; end if;
    if ex ? 'responsibleId' then responsible := nullif(ex->>'responsibleId','')::uuid; else responsible := existing.responsable_id; end if;
    if responsible is not null and not exists(select 1 from miembros_organizacion
      where organizacion_id=org and usuario_id=responsible and eliminado_en is null) then raise exception 'Responsable ajeno a la finca'; end if;
    before := jsonb_build_object('date',existing.fecha_ejecucion,'outcome',existing.resultado,'responsibleId',existing.responsable_id,
      'reportedBy',existing.reportado_por,'note',existing.notas,'inputs',coalesce((select jsonb_agg(jsonb_build_object('productId',producto_id,'applied',aplicado,'amount',cantidad,'unit',unidad))
        from ejecucion_productos where ejecucion_id=existing.id and eliminado_en is null),'[]'::jsonb));
    update actividades_ejecutadas set fecha_ejecucion=new_date,resultado=(ex->>'outcome')::resultado_ejecucion,responsable_id=responsible,
      reportado_por=nullif(left(trim(coalesce(ex->>'reportedBy','')),120),''),registro_indirecto=coalesce(responsible is distinct from existing.registrado_por,false),
      notas=ex->>'note',detalle_campo=coalesce(existing.detalle_campo,'{}'::jsonb)||(ex-'capturedAt'-'durationSec'),actualizado_en=now() where id=existing.id;
    update ejecucion_productos set eliminado_en=now() where ejecucion_id=existing.id and eliminado_en is null;
    for recipe in select value from jsonb_array_elements(coalesce(ex->'inputs','[]')) loop
      product_id:=(recipe->>'productId')::uuid;
      if not exists(select 1 from productos where id=product_id and organizacion_id=org) then raise exception 'Producto ajeno'; end if;
      if (recipe->>'applied')::boolean and exists(select 1 from productos where id=product_id and (estado<>'activo' or eliminado_en is not null))
        and not exists(select 1 from ejecucion_productos where ejecucion_id=existing.id and producto_id=product_id) then raise exception 'Producto retirado'; end if;
      insert into ejecucion_productos(organizacion_id,ejecucion_id,producto_id,aplicado,cantidad,unidad,motivo_no_aplicado)
      values(org,existing.id,product_id,(recipe->>'applied')::boolean,(recipe->>'amount')::numeric,recipe->>'unit',case when (recipe->>'applied')::boolean then null else coalesce(recipe->>'reason','No utilizado') end);
    end loop;
    insert into correcciones_ejecucion(organizacion_id,ejecucion_id,usuario_id,motivo,antes,despues)
    values(org,existing.id,actor,reason,before,ex-'capturedAt'-'durationSec');
    result:=jsonb_build_object('id',existing.id);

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
          -- 0006: medición del piloto. Quién hizo la labor (miembro, o nadie si fue
          -- otra persona), cuánto tardó el registro y cuándo se capturó en el teléfono.
          if ex ? 'responsibleId' then responsible := nullif(ex->>'responsibleId','')::uuid; else responsible := actor; end if;
          if responsible is not null and responsible<>actor and not exists(select 1 from miembros_organizacion
            where organizacion_id=org and usuario_id=responsible and activo and eliminado_en is null) then raise exception 'Responsable ajeno a la finca'; end if;
          duration := round(nullif(ex->>'durationSec','')::numeric)::int;
          if duration is not null and (duration < 1 or duration > 86400) then duration := null; end if;
          captured := nullif(ex->>'capturedAt','')::timestamptz;
          if captured is null or captured > now() + interval '10 minutes' or captured < now() - interval '60 days' then captured := now(); end if;
          insert into actividades_ejecutadas(id,organizacion_id,lote_id,planificada_id,client_id,resultado,fecha_ejecucion,registrado_por,responsable_id,reportado_por,registro_indirecto,duracion_registro_seg,capturado_en,notas,registro_completo,detalle_campo)
          values(execution_id,org,target_lot.id,activity_id,op,(ex->>'outcome')::resultado_ejecucion,(ex->>'date')::date,actor,responsible,
            nullif(left(trim(coalesce(ex->>'reportedBy','')),120),''),coalesce(responsible<>actor,false),duration,captured,ex->>'note',true,ex);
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

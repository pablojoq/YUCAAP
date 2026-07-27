-- Datos semilla de desarrollo. Reemplazar los UUID de usuario por auth.users reales.
-- La semilla agronómica completa debe importarse desde data/programa-yuca.csv.

insert into public.organizaciones (id, nombre)
values ('00000000-0000-4000-8000-000000000001', 'Finca Pablo')
on conflict do nothing;

insert into public.lotes (
  id, organizacion_id, codigo, nombre, cultivo, area_m2,
  distancia_surco_m, distancia_planta_m, plantas_teoricas,
  fecha_siembra, fecha_cosecha_estimada, estado
) values (
  '00000000-0000-4000-8000-000000000101',
  '00000000-0000-4000-8000-000000000001',
  'YUCA L-01', 'Lote de yuca norte', 'yuca', 3000,
  1.5, 0.55, 3636, '2026-05-24', '2027-03-01', 'activo'
) on conflict do nothing;

insert into public.programas_base (id, organizacion_id, nombre, cultivo, version)
values (
  '00000000-0000-4000-8000-000000000201',
  '00000000-0000-4000-8000-000000000001',
  'Programa base de yuca', 'yuca', 1
) on conflict do nothing;

insert into public.actividades_base (
  organizacion_id, programa_id, codigo, nombre, categoria,
  tipo_momento, valor_momento, ventana_min_dias, ventana_max_dias, obligatoria, condicion_texto
) values
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-001','Analizar suelo','pre_siembra','dias_siembra',-45,0,15,true,'Define encalado, enmiendas y fertilización.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-001A','Quemar malezas','pre_siembra','condicional',-36,0,6,false,'Solo según programa aprobado y condiciones de viento y lluvia.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-002','Rastrear terreno','pre_siembra','dias_siembra',-35,0,5,true,'Dos pases; registrar implemento, pases y humedad.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-003','Subsolar y enmendar','pre_siembra','dias_siembra',-25,0,10,true,'Referencia: cal dolomítica 300 kg y cuita 750 kg por 3.000 m².'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-004','Preparar camas','pre_siembra','dias_siembra',-12,0,5,true,'Rastra final, camas y selección de estacas.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-005','Curar semilla','pre_siembra','dias_siembra',-8,0,7,true,'Registrar concentración, agua, inmersión y estacas.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-006','Sembrar','establecimiento','dias_siembra',0,0,0,true,'Estacas de 20–25 cm; referencia 1,40 × 0,60 m.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-007','Fertilizar arranque','establecimiento','dias_siembra',0,0,0,true,'Referencia: Tigsafos 5E + Nitrosuelo, 12 g/planta.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-008','Controlar plagas de suelo','establecimiento','condicional',0,0,0,false,'Solo cuando esté justificado y autorizado.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-009','Aplicar preemergente','establecimiento','condicional',0,0,1,false,'Confirmar objetivo, clima y área efectiva.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-010','Desyerbar','establecimiento_temprano','monitoreo',12,0,0,true,'Registrar maleza, cobertura, método y horas.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-011','Atomizar 1','establecimiento_temprano','condicional',16,0,0,false,'Referencia: volumen de solución 300 L/ha; confirmar diagnóstico.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-012','Medir emergencia 1','vegetativo_temprano','monitoreo',24,0,0,true,'Medir emergencia, faltantes, vigor y causa.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-013','Fertilizar 1','vegetativo_temprano','dias_siembra',24,0,0,true,'Referencia: 11-9-23, 12 g/planta.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-014','Medir emergencia 2','vegetativo_temprano','monitoreo',31,0,0,true,'Confirmar emergencia y justificar resiembra.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-015','Atomizar 2','vegetativo_temprano','condicional',32,0,0,false,'Referencia: volumen de solución 300 L/ha; confirmar diagnóstico.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-016','Drench 1','vegetativo_temprano','condicional',32,0,0,false,'Referencia: volumen de solución 400 L/ha.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-017','Drench 2','vegetativo_temprano','condicional',41,0,0,false,'Referencia: volumen de solución 400 L/ha.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-018','Fertilizar 2','vegetativo_intermedio','dias_siembra',51,0,0,true,'Referencia: 11-9-23, 19 g/planta.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-019','Atomizar 3','vegetativo_intermedio','condicional',52,0,0,false,'Referencia: volumen de solución 300 L/ha; confirmar diagnóstico.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-020','Muestrear follaje','monitoreo','monitoreo',65,0,0,true,'Registrar incidencia, severidad, síntomas y daño nuevo.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-021','Fertilizar 3','monitoreo','dias_siembra',79,0,0,true,'Referencia: 16-5-24, 19 g/planta.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-022','Muestrear raíces','investigacion','condicional',79,0,0,false,'Opcional: muestreo destructivo de nueve plantas.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-023','Evaluar raíces','investigacion','condicional',79,0,0,false,'Contar raíces por planta y clasificar diferenciación.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-024','Atomizar 4','fase_media','condicional',87,0,0,false,'Programable; receta por definir según diagnóstico.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-025','Medir brotación','fase_media','monitoreo',90,0,0,true,'Registrar plantas establecidas, vigor y uniformidad.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-026','Monitorear lote','fase_media','monitoreo',120,0,0,true,'Revisar malezas, plagas, nutrición, stand y crecimiento.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-027','Observar senescencia','fase_media','monitoreo',150,0,30,true,'Registrar hojas, tallo y observaciones de campo.'),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','YUC-028','Atomizar 6','fase_media','condicional',207,0,0,false,'Condicional; registrar dosis, volumen, objetivo y respuesta.')
on conflict do nothing;

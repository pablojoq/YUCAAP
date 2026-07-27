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
  tipo_momento, valor_momento, ventana_min_dias, ventana_max_dias, obligatoria
) values
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','A-001','Preparación del terreno','preparacion','dias_siembra',-35,5,5,true),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','A-011','Siembra','siembra','dias_siembra',0,0,0,true),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','A-014','Atomizado 1','fitosanitario','dias_siembra',16,5,5,true),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','A-019','Fertilización edáfica 1','fertilizacion','dias_siembra',24,4,4,true),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','A-021','Drench 1','fitosanitario','dias_siembra',32,5,5,true),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','A-022','Drench 2','fitosanitario','dias_siembra',41,5,5,true),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','A-024','Muestreo foliar','monitoreo','monitoreo',51,5,5,false),
('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000201','A-026','Fertilización edáfica 2','fertilizacion','dias_siembra',65,2,3,true)
on conflict do nothing;

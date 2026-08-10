-- Captura sencilla de campo: cobertura, mezclas y trabajo separados de la dosis.

alter table public.actividades_ejecutadas
  add column if not exists plantas_tratadas integer check (plantas_tratadas > 0),
  add column if not exists numero_tanques numeric check (numero_tanques > 0),
  add column if not exists capacidad_tanque_l numeric check (capacidad_tanque_l > 0),
  add column if not exists trabajadores integer check (trabajadores > 0),
  add column if not exists trabajo_cantidad numeric check (trabajo_cantidad > 0),
  add column if not exists trabajo_unidad text check (trabajo_unidad in ('hora', 'jornada', 'fijo'));

alter table public.costos
  add column if not exists cantidad numeric check (cantidad >= 0),
  add column if not exists unidad text,
  add column if not exists costo_unitario numeric check (costo_unitario >= 0),
  add column if not exists personas integer check (personas > 0),
  add column if not exists origen text not null default 'manual'
    check (origen in ('manual', 'ejecucion', 'prorrateo')),
  add column if not exists producto_id uuid references public.productos on delete restrict,
  add column if not exists ejecucion_producto_id uuid references public.ejecucion_productos on delete restrict;

create unique index if not exists costos_producto_ejecucion_unico
  on public.costos(ejecucion_producto_id)
  where origen = 'ejecucion' and categoria = 'producto' and eliminado_en is null;

create unique index if not exists costos_mano_obra_ejecucion_unico
  on public.costos(ejecucion_id)
  where origen = 'ejecucion' and categoria = 'mano_obra' and eliminado_en is null;

comment on column public.actividades_ejecutadas.numero_tanques is
  'Cantidad real de estañones, tanques o cargas preparadas.';
comment on column public.actividades_ejecutadas.capacidad_tanque_l is
  'Capacidad declarada de cada tanque; nunca se asume silenciosamente.';
comment on column public.costos.origen is
  'Distingue gastos manuales, derivados de una ejecución y prorrateos.';

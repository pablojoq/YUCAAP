# Despliegue del piloto

## Antes de producción

- Node.js 20+, `npm install`, `npm run typecheck`, `npm test` y `npm run build`.
- Proyectos Supabase separados para desarrollo y producción.
- Migración SQL aplicada y respaldo verificado.
- Variables de entorno y secreto de cron configurados.
- Dominio HTTPS, PWA instalada y Storage privado probado.
- Dos usuarios invitados; nunca crear registro público.
- Consulta directa autenticada como operador confirma que `costos`,
  `precios_producto` e `historial_cambios` no son legibles.
- Los ocho casos de dosis pasan y el contrato de ₡70.000 cuadra al commit.
- Las 29 actividades disponibles cargadas; diferencia de dos contra la
  especificación reconciliada con los archivos 00–08 antes del piloto.
- Historial del lote validado en vista previa y reconciliado antes de confirmar.

## Trabajos programados

Invocar `GET /api/cron/alerts` con `Authorization: Bearer $CRON_SECRET` a las
06:00 de `America/Costa_Rica`. La ruta aplica una pausa mínima de siete días
por actividad. El resumen semanal se programa los lunes cuando los correos
diarios hayan sido validados con usuarios reales.

## Reversión

Markdown continúa como respaldo durante 30–45 días. No borrar ni reescribir
fuentes históricas. El prototipo anterior está en el tag `static-prototype-v0`.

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

`vercel.json` programa `GET /api/cron/alerts` los lunes a las 12:00 UTC (06:00 en
Costa Rica). Vercel envía `Authorization: Bearer $CRON_SECRET` automáticamente. En el
plan Hobby la hora exacta puede variar dentro de esa hora.

La ruta envía **un resumen semanal por persona**, sólo si su finca tiene pendientes:
labores de los próximos 7 días o en su ventana, atrasadas de los últimos 30 días y el
número de las más viejas. Nunca incluye labores registradas, «no requeridas» ni lotes
archivados. Sin pendientes no se envía nada. `?dry=1` devuelve lo que se enviaría sin
enviar. Para probarla: Vercel → yucaapp → Settings → Cron Jobs → Run.

## Reversión

Markdown continúa como respaldo durante 30–45 días. No borrar ni reescribir
fuentes históricas. El prototipo anterior está en el tag `static-prototype-v0`.

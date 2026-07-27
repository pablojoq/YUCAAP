# Fuentes y reconciliación

## Caso base de la especificación v2.0

- Lote: 3.000 m²
- Siembra: 24 de mayo de 2026
- Fuente declarada: sistema documental v3, archivos 00–08
- Programa esperado: 31 actividades

Los archivos 00–08 no están disponibles. El archivo
`Cronograma_Estandar_Yuca_DDS.md` sí está versionado y contiene 29 actividades
operativas. Es la fuente de `supabase/seed.sql`.

La expectativa de 31 actividades de la especificación y las 29 actividades
identificadas en el cronograma tienen una diferencia de dos. La semilla no
inventa esas filas: deben reconciliarse contra los archivos 00–08.

## PDF revisado durante la migración

El archivo temporal `CRONOGRAMA OPERATIVO DE MANEJO DE YUCA.pdf` describía
otro ciclo:

- Siembra: 19 de septiembre de 2025
- Espaciamiento: 1,4 × 0,60 m
- Incluye aproximadamente 14 hitos hasta DDS 150–180.

No se mezcla como ciclo ejecutado porque cambiaría fechas y densidad. Sí sirvió
como antecedente para el cronograma estándar. El PDF no forma parte del
repositorio actual; para importarlo como ciclo independiente deberá adjuntarse
de nuevo y confirmarse su organización y lote.

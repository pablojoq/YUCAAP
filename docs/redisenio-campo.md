# YucaApp: Plan → Lote → Ejecución

## Resultado

La navegación principal tiene tres destinos: `/hoy`, `/finca` y `/planes`.
Los planes y los lotes se presentan como tarjetas. El programa se muestra como
una línea de vida con Preparación, Vegetativo y Engrosamiento. Marcar una labor
con «Sí, hoy» guarda inmediatamente; los detalles son opcionales.

Los costos se retiraron de navegación, páginas, formularios y nuevas operaciones.
Sus tablas e historia permanecen en la base. La API financiera antigua responde
410 y las direcciones antiguas redirigen a las nuevas áreas.

## Auditoría y reutilización

Se revisaron rutas y componentes de `app/` y `components/`, las migraciones de
Supabase, acceso con cookies, roles y RLS, `lib/domain`, recetas, catálogo,
creación del lote, registro rápido/detallado, importador histórico, exportador,
service worker, cola de campo y las 42 pruebas originales.

Se conservan Next.js, React, TypeScript, Supabase Auth/PostgreSQL, Zod, IndexedDB
y Vitest. Se reutilizan `addDays`, la fecha de Costa Rica, las conversiones de
recetas, autenticación, tablas agrícolas y las referencias históricas existentes.
React Hook Form permanece disponible; los formularios breves usan controles
nativos y validación compartida con Zod.

Se reemplazan la navegación de seis áreas, tablas como vista inicial,
formularios largos obligatorios y flujo financiero automático. Los componentes
antiguos que todavía no se importan quedan como referencia; no llegan al bundle
de las pantallas nuevas. La cola antigua no se envía automáticamente porque no
identificaba al usuario de origen. Sus datos no se borran.

## Versiones y copias

`programas_base` sigue siendo el repositorio de planes. `familia_id` agrupa sus
versiones; **cada guardado crea una versión nueva**. «Usar un plan existente» crea
otra familia y nuevos identificadores. Las actividades y recetas se copian dentro
de una única transacción. Una versión anterior sigue disponible por su ID.

`lotes.programa_id` registra la versión seleccionada. Las actividades se copian a
`actividades_planificadas` con su configuración y recetas. Ninguna edición del plan
vuelve a generar actividades de lotes existentes. El adaptador traduce las filas
anteriores sin modificarlas. Los lotes antiguos se vinculan mediante sus referencias
a `actividades_base`.

La fecha original, la programada y la real son campos distintos. Cambiar la siembra
antes de D0 recalcula únicamente labores no ejecutadas, no adicionales y todavía
futuras; conserva la fecha original y crea `reprogramaciones`. La pantalla anticipa
el impacto. Una actividad adicional usa `origen='manual'` en el lote y nunca se
inserta en el plan maestro.

## Persistencia y seguridad

`POST /api/field` valida comandos con Zod y comprueba sesión, organización y rol.
`operar_campo` vuelve a validar el alcance y guarda la operación completa en una
transacción PostgreSQL. `operaciones_campo` evita repetir una operación al reintentar.
La función usa el usuario autenticado; no necesita exponer una clave de servicio.
No se envían campos financieros al cliente.

La lectura de planes, lotes/ejecuciones y productos se hace en paralelo y queda
adaptada en `lib/field/repository.ts`. Un fallo de conexión no se convierte
silenciosamente en datos de muestra.

## Cambio de base de datos

Aplicar **solo** `supabase/migrations/0003_field_redesign.sql` después de las migraciones
existentes. No ejecutar de nuevo `0001_pilot.sql` ni `seed.sql` sobre datos reales.
La migración añade columnas, la tabla de idempotencia, auditoría y la función
transaccional. Puede repetirse. No elimina tablas, registros ni secretos.

La migración se verificó en PostgreSQL temporal con PGlite, incluyendo segunda
ejecución, plan, copia de recetas, lote, ejecución, detalle, actividad adicional,
versiones, reintentos, cambio de fecha, roles y aislamiento. No se aplicó a la base
remota durante este rediseño.

## Operación sin señal

Se guarda una copia de los lotes recientes en el dispositivo. La cola de registros
se almacena en IndexedDB y se separa por usuario y organización. Al volver la red
se reintenta con el mismo identificador. La UI muestra el número pendiente.
No se permite salir desde la app mientras quedan envíos pendientes.

El service worker conserva recursos estáticos y la entrada `/offline`; no conserva
respuestas de API ni HTML autenticado. La navegación de los tres destinos funciona
con la copia local. Al salir se eliminan la copia y la cola de la sesión.

Crear/editar planes, productos, detalles y lotes requiere conexión. El registro
esencial «Sí, hoy / Otra fecha» puede quedar en cola. En la demostración los cambios
se guardan exclusivamente en el navegador y se identifican como demostración.

## Validación

- `npm run typecheck`
- `npm test`: 56 pruebas, incluidas 14 nuevas de dominio.
- `npm run build`
- `node scripts/test-field-sql.mjs`: PostgreSQL temporal, sin `.env.local`.
- `node scripts/verify-field-ui.mjs`: navegador en demostración y sesión offline
  simulada, sin escribir en Supabase. Requiere las herramientas de QA de `.tools`.

El recorrido de navegador crea Plan Pablo Test, Rastra D-30, Siembra D0 y Atomizo 1
D+20 con Mirador 25 SC a 200 cc/ha. Comprueba 200/100 cc por tanque de 200 L.
Asigna Lote Test a 24/05/2026 y 0,30 ha; comprueba 24/04, 24/05 y 13/06. Registra
15/06, observa +2 días, agrega Aplicación correctiva solo al lote y copia el plan.
También revisa 320, 390, 768 y 1280 px, ausencia de contenido financiero y sincronización
de un registro sin duplicación en una sesión simulada. En la compilación de producción,
con `FIELD_TEST_RELOAD=1`, también pasó la recarga completa sin señal conservando
el lote y el envío pendiente.

## Cómo probar sin saber programar

1. Abrir la demostración local indicada en la entrega.
   Desde la terminal del proyecto: `npm run dev:demo` y abrir `http://localhost:3040`.
2. Planes → Nuevo plan → Empezar de cero → «Plan Pablo Test».
3. Agregar Rastra (-30), Siembra (0), Atomizo 1 (20). En Atomizo elegir insumos,
   buscar Mirador o crear un producto con ingrediente Azoxystrobin, dosis 200 cc/ha.
4. Guardar versión. Abrir Finca → Nuevo lote: «Lote Test», siembra 24/05/2026,
   plan creado, Valencia, 0,30 hectáreas.
5. Abrir Atomizo → Otra fecha → 15/06/2026. Deben aparecer plan 13/06, real 15/06 y +2 días.
6. Agregar «Aplicación correctiva». Comprobar que el plan maestro aún tiene tres actividades.
7. Para la base real, aplicar 0003 en Supabase SQL Editor y reiniciar la app en modo normal.

## Límites pendientes de campo

La validación en teléfono físico, instalación HTTPS y medición de señal en finca
siguen siendo necesarias. El estado remoto y los registros históricos se verificarán
cuando Supabase esté accesible y se aplique la migración. Los datos de ejemplo no
se insertaron en la base real. Las recetas históricas sin datos suficientes se
muestran como referencia; no se inventa una conversión. Cambiar una siembra pasada
no está habilitado para evitar alterar el historial sin una revisión explícita.

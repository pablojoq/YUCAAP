# Acceso y fincas compartidas

## Auditoría y decisiones

Se conserva Next 16 / React 19, Supabase JS instalado 2.110.9 (`package.json` permite ^2.49.4), @supabase/ssr 0.6.1, Zod y PostgreSQL. No hay tipos DB generados. El acceso usaba contraseña, cookies SSR y proxy `getUser`; no existían signup, callback ni pantalla de recuperación. La primera membresía activa se elegía automáticamente. Los roles persistentes eran `propietario` / `operador`. La navegación y el motor Plan → versión → snapshot de lote → ejecución se mantienen.

**Finca = `organizaciones`**, **miembro = `miembros_organizacion`**. En interfaz se llaman Administrador y Miembro. No se crean tablas paralelas farms/farm_members, ni se mueven registros agrícolas. Todas las entidades agrícolas existentes ya tienen `organizacion_id`; las FK y el RPC validan padres y productos. El acceso directo de escritura a las tablas agrícolas desde authenticated queda revocado: las nuevas escrituras pasan por `operar_campo`, que verifica membresía y relaciones. Se conservan políticas RLS de lectura por finca. Los datos financieros históricos permanecen restringidos y fuera de la interfaz.

`Workspace.owner` se conserva por compatibilidad con las vistas existentes como habilitación de edición agrícola: ahora vale true para todos los miembros. **No es autorización administrativa**. Administración utiliza `es_propietario` en PostgreSQL.

## Migración 0004 (aplicada en producción el 6 de noviembre de 2026)

Aplicada desde el SQL Editor de Supabase en el proyecto Yucaapp, después de confirmación explícita del usuario. Resultado observado: `Success. No rows returned`. Una consulta de sólo lectura antes y después confirmó los mismos conteos: 4 lotes, 4 planes/versiones, 44 productos, 55 ejecuciones, 116 actividades planificadas, 0 adicionales y 1 membresía. Las tablas `perfiles` e `invitaciones_finca` pasaron de inexistentes a existentes. Esta comprobación valida aplicación y conteos; no sustituye la prueba de correo real ni una prueba multiusuario autenticada en producción. Las URLs y plantillas de correo todavía requieren configuración/verificación.

Evidencia local: `.tools/field-qa/screenshots/supabase-0004-success.png` y `supabase-0004-verified.png`. No se crearon cuentas de prueba ni se modificaron contraseñas reales.

Archivo: `supabase/migrations/0004_multi_tenant_auth.sql`. Aplicar DESPUÉS de 0003. Probada dos veces sobre PostgreSQL en memoria con datos previos representativos. Es transaccional y aditiva; no elimina datos ni altera IDs.

### Revisión local posterior: rol al reinvitar y definición explícita del motor

La versión aplicada anteriormente en producción NO incluye las siguientes correcciones locales. Esta revisión no se ha aplicado al Supabase remoto.

- `aceptar_invitacion`: el conflicto de una membresía inactiva o eliminada lógicamente la reactiva como `operador`, borra `eliminado_en` y renueva `invitado_por`, `aceptado_en` y `actualizado_en`, conservando ID y fecha de creación. Si la membresía ya está activa, el `DO UPDATE ... WHERE` no cambia su rol ni su auditoría, incluso si la invitación se preparó cuando estaba retirada. Repetir una aceptación ya completada no cambia estos datos.
- `operar_campo`: se sustituye `pg_get_functiondef()` + `replace()` por la definición SQL completa y versionada del motor de 0003. Sólo se retiran las dos restricciones operativas de propietario. La definición conserva las comprobaciones de membresía, pertenencia de recursos y reglas agrícolas. El script comprueba equivalencia con 0003 salvo esos dos controles y los comentarios. `BEGIN ... COMMIT` cubre toda la migración; cualquier error aborta la transacción.
- No se agregaron tablas, funcionalidades ni cambios agrícolas a los ya previstos por 0004.

Validación local: `npm run typecheck` PASS, `npm test` 61/61 en 11 archivos PASS, `npm run build` PASS, `node scripts/test-field-sql.mjs` PASS. El script PostgreSQL/PGlite arranca desde 0003 y datos de prueba representativos; compara todas las filas y valores de las tablas agrícolas, relaciones, historial y costos antes y después. Prueba también una definición remota con formato distinto, reaplicación de 0004, aislamiento A/B/C, invitaciones nuevas/existentes/duplicadas/ajenas/canceladas/vencidas, revocación, último administrador, propietario retirado y reinvitado como operador, y una intercalación determinista donde el propietario se activa antes de aceptar. Esta última prueba verifica la rama de carrera, no ejecuta dos conexiones concurrentes.

Se fuerza además un error al final de la migración y se comprueba el rollback de tablas nuevas, permisos, definición de función y filas agrícolas. El archivo corregido se puede copiar **completo** en SQL Editor y ejecutar con Run query después de 0003; su reaplicación también está probada. En tu proyecto, donde se confirmó aplicada la versión anterior de 0004, volver a ejecutar el archivo completo actualizado instalaría estas correcciones. Conserva una copia de seguridad y verifica el resultado; no ejecutes fragmentos aislados ni interpretes la prueba local como una ejecución remota.

- `perfiles`: nombre público, FK auth.users, lectura propia; trigger para nuevas cuentas y backfill.
- `organizaciones.creada_por`: toma el propietario activo más antiguo, no emails hardcodeados. No se inventa un usuario si no existe propietario; las membresías existentes se mantienen.
- `invitaciones_finca`: correo normalizado, invitador, expiración 7 días, estados e índice único de pendientes. Sólo administradores leen correos de invitaciones de su finca.
- Índices para membresías de usuario y creador.
- RPC crear_finca con UUID idempotente, preparar/aceptar invitaciones, listar miembros, renombrar y retirar acceso/cancelar invitaciones.
- Último administrador protegido con bloqueo transaccional; no existe borrado de finca ni cambio de roles desde UI.
- Helpers SECURITY DEFINER con search_path fijo, sin SQL dinámico basado en entradas del usuario; EXECUTE público revocado en funciones nuevas.

No es necesario crear una finca adicional para tu historial: **la organización existente ya es esa finca**. El propietario actual conserva su rol. Si una organización carece de propietario, un administrador de la base debe revisar sus membresías antes de asignarlo; la migración deja `creada_por` nulo y no adivina.

### Pasos en Supabase

Estado observado el 6 de noviembre de 2026: las cuatro Redirect URLs locales descritas abajo aparecen guardadas (`Total URLs: 4`); Site URL continúa en `http://localhost:3000`. Signups y Email están habilitados, Confirm email está activado y el acceso anónimo desactivado. No se cambiaron esos controles. SMTP personalizado está desactivado. La pantalla de plantillas indica «Set up custom SMTP to edit templates» y muestra Source/Save deshabilitados para Reset password; por ello no se modificaron las plantillas ni se configuraron credenciales SMTP. No se enviaron correos de prueba. Para uso desde teléfonos falta además una URL HTTPS pública. Evidencia: `.tools/field-qa/screenshots/supabase-auth-urls-saved.png` y `supabase-smtp-pending.png`.

1. Guarda una copia de seguridad/exportación antes de aplicar cualquier migración.
2. Abre SQL Editor → New query. Pega TODO el archivo 0004 y ejecuta. Espera `Success. No rows returned`.
3. Authentication → configuración de proveedores: permite email/password y registro de usuarios nuevos. Mantén confirmación de correo activada si deseas verificar cuentas. Política local mínima: 8 caracteres; Supabase puede exigir más.
4. Authentication → URL Configuration: Site URL = URL HTTPS real de YucaApp. Para este PC en desarrollo: `http://localhost:3000`.
5. Añade Redirect URLs exactas para cada origen autorizado:
   - `/auth/callback`
   - `/auth/callback?next=/bienvenida`
   - `/auth/update-password`
   - `/auth/invite`
6. Para abrir enlaces en otro teléfono/navegador sin depender del verificador PKCE del dispositivo original, configura las plantillas de correo usando TokenHash (sustituye sólo los enlaces, conserva el diseño):

   Recuperación:
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery`

   Invitación de cuenta nueva:
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=invite`

   Confirmar registro:
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=signup&next=/bienvenida`

   Magic Link (invitación para usuario que ya tiene cuenta):
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email&next=/bienvenida`

7. Configura SMTP real para uso de campo. Los límites del correo incorporado de Supabase pueden impedir envíos a personas no autorizadas o reintentos frecuentes.

No se modificó `.env.local`. Variables reutilizadas: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY sólo servidor. NEXT_PUBLIC_APP_URL permanece para integraciones anteriores; las rutas nuevas derivan origen de la petición. No se agrega ningún secreto al navegador. `lib/supabase/admin.ts` usa `server-only`.

## Flujos y rutas

- `/acceso`: login, recuperar contraseña, crear cuenta. Login limpia copias agrícolas visibles, sin destruir operaciones offline pendientes.
- `/auth/registro`: nombre, correo, contraseña y confirmación. Respeta confirmación de Supabase, no simula una sesión.
- `/auth/recuperar`: respuesta neutral para evitar enumeración de correos; redirect explícito `/auth/update-password`.
- `/auth/callback`: verifica TokenHash o intercambia código PKCE. Destinos en lista cerrada, sin open redirects. Para recuperación/invitación crea permiso HttpOnly de 15 minutos ligado al usuario verificado, no sólo al parámetro `type`.
- `/auth/update-password`, `/auth/invite`: nueva contraseña con confirmación. El endpoint servidor exige sesión y permiso de flujo. Compatibilidad con enlaces antiguos de fragmento: setSession valida tokens, getUser verifica cuenta; marcador temporal 15 minutos habilita updateUser del propio usuario. Nunca se considera válido un enlace sólo por parámetros de URL. El evento PASSWORD_RECOVERY también se reconoce.
- `/bienvenida`: crear finca/unirse; muestra invitaciones verificadas por correo confirmado. Si hay una sola finca y ninguna invitación entra directamente; `?elegir=1` permite administrar selección.
- `/finca/miembros`: personas, invitaciones, renombrar, revocar, cuenta y selección. Mantiene Hoy | Finca | Planes.
- `/api/farms`: GET sin caché, POST con origen mismo sitio y Zod. La cookie HttpOnly `yuca-farm` es sólo selección, se valida contra membresías reales en cada carga.
- Invitado existente: invitación pendiente + magic link sin crear otra cuenta. Puede entrar con su contraseña y aceptar en Bienvenida. Invitado nuevo: Supabase admin invite server-side, completa contraseña y acepta. El correo debe estar confirmado y coincidir en PostgreSQL. Reintentos reutilizan invitación pendiente; correo puede reenviarse con los límites de Supabase. No se cambia membership hasta aceptación.
- APIs antiguas de escritura lots/executions/members/pending quedan en 410 para no saltarse contexto/RPC. No se sincronizan colas legacy sin usuario/finca.

## Offline y sesión

- Clave de copia: `yucaapp-field:<userId>:<farmId>`. La copia antigua sin finca no se reutiliza automáticamente.
- Cola IndexedDB existente ya incluye actor y finca; su POST ahora exige `x-yuca-farm` coincidente con la selección server-side. Una operación no puede enviarse accidentalmente a otra finca aunque la cookie haya cambiado.
- Revocación bloquea RPC aun si el registro estaba guardado offline. La cola se conserva y muestra el fallo; no inventa sincronización exitosa.
- Logout borra copias visibles, marcador y cachés SW; operaciones pendientes se conservan aisladas por usuario/finca para no perder registros. Cambiar finca/salir desde el flujo normal exige enviar pendientes activos primero.
- SW v4 excluye APIs y todas las rutas de autenticación/bienvenida; no almacena HTML autenticado ni RSC. Sólo shell offline y estáticos.
- Límite inherente: un dispositivo totalmente offline no puede conocer una revocación remota hasta reconectar. Las copias sólo corresponden a la última sesión local, se borran al salir. No hay cifrado local ni cambio de usuario offline.

## Verificación y límites de evidencia

Resultados de esta entrega: **typecheck PASS; 61 tests en 11 archivos PASS; build PASS; SQL/RLS PASS; recorrido agrícola/PWA PASS; autenticación UI PASS**. Los errores encontrados en las primeras ejecuciones se corrigieron y las pruebas se repitieron. No hay lint configurado.

Auditoría del bundle compilado: valor de la service role key ausente en los 19 archivos JavaScript cliente examinados. `.env.local` se leyó sólo en memoria para comparar; no se mostró ni modificó. Archivos principales de la entrega: `components/auth-form.tsx`, `components/login-form.tsx`, `components/farm-account.tsx`, `app/auth/*`, `app/bienvenida/page.tsx`, `app/api/farms/route.ts`, `app/api/auth/password/*`, `lib/tenancy.ts`, `lib/auth-rules.ts`, `lib/field/repository.ts`, `lib/field/offline.ts`, `components/field/field-app.tsx`, `proxy.ts`, `public/sw.js`, migración 0004 y scripts de pruebas.

Referencia de compatibilidad: [recuperación oficial de Supabase](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail) y [SSR/PKCE](https://supabase.com/docs/guides/auth/server-side/advanced-guide). Las plantillas TokenHash evitan depender del verificador guardado en el navegador de origen.

- `npm run typecheck`, `npm test`, `npm run build`.
- `node scripts/test-field-sql.mjs`: migraciones 0003 y 0004 repetidas; conteos históricos sin cambio; RLS ejecutado como authenticated con A/B en finca 1 y C en finca 2; denegación directa INSERT/UPDATE y RPC ajenos; miembro edita plan; creación finca idempotente/admin; aceptación duplicada/ajena/cancelada/vencida, nuevo/existente, revocación y último administrador.
- `scripts/verify-field-ui.mjs`: escenario agrícola previo y offline, con navegador real y transporte local simulado para sincronización.
- `scripts/verify-auth-ui.mjs`: navegador 320/390/1280, solicitud recuperación y destino correcto, registro con confirmación, contraseñas diferentes, enlace inválido, aislamiento y limpieza de copias. Auth/entrega de correos **simulados**: no prueba SMTP, apertura de un email real, login con contraseña recién cambiada ni colaboración contra Supabase remoto.
- Pruebas unitarias auth-rules: normalización, contraseña, redirecciones, selección y revocación de contexto.
- No hay script lint configurado. No se agregaron dependencias al runtime ni se alteró el hosting.

## Prueba necesaria desde teléfono (después de aplicar 0004)

Usa una URL HTTPS accesible por el teléfono. `localhost` en el teléfono significa el teléfono, no este PC. Para PWA usa el alojamiento HTTPS de la app.

1. Recupera tu contraseña desde Acceso, abre el email, verifica que aparezca Crear nueva contraseña, guarda y comprueba login con la nueva. Prueba un enlace usado/vencido: debe pedir otro.
2. Registra un correo de prueba, confirma email, crea Finca Test. Comprueba que creador aparece como Administrador.
3. Crea un plan y lote de prueba sin alterar el historial de la finca real.
4. Invita un segundo correo desde Miembros. Abre con otro navegador/dispositivo; establece contraseña si es nuevo, acepta. Debe ver el mismo plan/lote y poder editar/registrar. Recarga como propietario y comprueba la ejecución.
5. Invita una cuenta ya existente: debe aceptar sin crear duplicado. Repetir aceptación no duplica membresía.
6. Crea una tercera cuenta y Otra Finca. Copia URL de un lote/plan ajeno: no debe mostrarlo. La prueba PostgreSQL incluida comprueba el rechazo de API/RLS; no basta sólo con ocultar la tarjeta.
7. Desconecta red, registra ejecución, reconecta: un solo envío. Retira acceso antes de reconectar: debe fallar sin escribir.
8. Sal de cuenta A y entra con C en el mismo teléfono: nunca deben verse lotes de A. Si tienes dos fincas, alterna desde Miembros y comprueba datos separados.
9. Revisa desde la finca original que sus planes, 4 lotes y registros históricos sigan presentes; los conteos remotos deben compararse antes/después al aplicar SQL, no se declaran verificados por una prueba local.

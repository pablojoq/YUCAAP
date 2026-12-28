# Plan de desarrollo — de hoy a la decisión go/no-go

| Variable | Valor |
|---|---|
| Fecha | 7 de diciembre de 2026 (actualizado con decisiones D1–D4) |
| Punto de partida | Rama `claude/spec-v2-agricultural-app-5c70iw` (trabajo del escritorio, 2–6 nov) |
| Referencia | Especificación funcional v2.0 |
| Pregunta del piloto | ¿Registra Andrey las labores el mismo día, sin que Pablo persiga la información? |

## 1. Dónde estamos

**Hecho y verificado** (tsc limpio, 61/61 pruebas, build OK, prueba SQL/RLS OK):

- Navegación de campo Hoy · Finca · Planes; planes versionados; registro de un toque («Sí, hoy»).
- Escrituras centralizadas en `operar_campo` (transaccional, idempotente, valida finca y rol).
- Cola sin conexión separada por usuario y finca.
- Cuentas, fincas compartidas, invitaciones y recuperación de contraseña (0004 aplicada en
  producción el 6 nov; la revisión local corregida **no** está aplicada).
- Producción: 4 lotes, 55 ejecuciones, 116 actividades, 44 productos, **1 membresía**.

**Lo que impide empezar el piloto hoy:**

1. El piloto no se puede medir. `operar_campo` guarda `responsable_id = registrado_por = actor`
   (todo cuenta como «directo»), no guarda la duración del registro y, para envíos en cola,
   `fecha_registro` es la hora de sincronización, no la de captura. O2 y O3 no son medibles;
   O1 queda sesgado. No existe panel de adopción.
2. Andrey no tiene cuenta.
3. No hay URL HTTPS pública, SMTP real ni prueba en teléfono físico.
4. La medición de señal (E0) no se ha hecho.

**Deuda conocida:**

- Cualquier miembro puede leer columnas de costo históricas de `ejecucion_productos`
  vía API (RLS por fila, no por columna).
- Dos migraciones con número `0002`.
- Componentes y páginas antiguas sin uso (`cost-ledger`, `execution-detail-form`,
  `quick-execution-form`, `product-catalog`, `pending-cards`, `lot-card`, `lot-tabs`,
  `new-lot-form`, rutas `/lotes/*`, `/panel`, `/costos`).
- `estado_actividad` y el dominio nuevo no distinguen «No registrada» (>14 días).

## 2. Decisiones (tomadas el 7 dic 2026)

| # | Decisión | Resultado |
|---|---|---|
| D1 | Costos | **Fuera sólo durante el piloto.** Vuelven con captura mínima antes de la cosecha |
| D2 | Registro público | **Cerrado.** Sólo por invitación. Código conservado tras `NEXT_PUBLIC_SIGNUP_ENABLED` |
| D3 | Editar planes | **Sólo el administrador** planifica, crea lotes, mueve la siembra, marca «no requerida» y edita productos. El miembro registra labores, detalles, actividades adicionales y productos nuevos. *Cambia lo acordado en noviembre (todos iguales).* |
| D4 | 0004 revisada en producción | **Sí.** Según el historial con Codex ya se ejecutó con «Success»; confirmar con la consulta de la fase 0 |

## 3. Fases

### Fase 0 — Asegurar y publicar (7–16 dic)

Hecho en la rama (`0005_pilot_roles_cost_privacy.sql` + código):
- [x] D1: ningún usuario de la app lee columnas de costo/precio por la API (privilegios por columna).
- [x] D3: reglas de administrador en `operar_campo`, en el dominio y en la interfaz.
- [x] D2: enlace «Crear cuenta» oculto y `/auth/registro` muestra «sólo por invitación».
- [x] Exportación plan vs real usaba una fecha fija (27 jul 2026); ahora usa la fecha actual.
- [x] Pruebas: 62 unitarias, prueba SQL ampliada con la finca D (roles y costos).

Pendiente, lo hace Pablo:
- [x] Rotar la clave de servicio de Supabase, la de Resend y `CRON_SECRET` (24 dic).
- [x] Confirmar 0004 revisada (24 dic: `true`). Consulta usada en SQL Editor,
      `select prosrc like '%where not membresia.activo%' from pg_proc where proname='aceptar_invitacion';`
      → `true` = aplicada. Si da `false`, ejecutar `0004` completo.
- [x] Ejecutar `0005` en producción (24 dic). Diagnóstico: 0005 aplicada, miembros sin lectura de costos.
      Para deshacerla: `supabase/repairs/002_revert_0005.sql` y luego `0004` completa.
- [x] Supabase → Authentication → «Allow new users to sign up» desactivado (24 dic).
- [ ] Fusionar la rama a `main`.
- [ ] **Publicar en Vercel desde GitHub** (adelantado desde la fase 2). Quita la necesidad de
      instalar Node en la computadora de UF, da HTTPS para el teléfono y permite probar los
      correos reales. Variables: las de `.env.example`, con la clave de servicio **nueva**.
- [ ] Supabase → URL Configuration: Site URL y Redirect URLs con el dominio de Vercel.
- [ ] Prueba real de recuperación de contraseña con el correo de Pablo.

Nota: la segunda migración `0002` no se renumera (los archivos se aplican a mano en el
SQL Editor y ya se aplicaron). Orden: 0001 → 0002_repair_api_grants → 0002_simple_field_capture
→ 0003 → 0004 → 0005 → 0006 → 0007 → 0008 → 0009 → 0010 (catálogo SFE; después se cargan las 4 partes de datos del catálogo, que no se guardan en el repositorio) → 0011 (actualizar un lote al plan nuevo).

**Criterio de salida:** app publicada en HTTPS con 0005 aplicada; recuperación de contraseña
probada con correo real; consulta directa como miembro no devuelve costos.

### Fase 1 — Hacer medible el piloto + gestión (código listo el 25 dic, migración `0006`)

Lo mínimo para que la decisión go/no-go sea posible, más la gestión pedida por Pablo.

- [x] En el registro: «¿Quién hizo la labor?» (Yo / otro miembro / otra persona sin cuenta);
      guarda `responsable_id`, `reportado_por` y `registro_indirecto`.
- [x] Duración del registro medida en el teléfono → `duracion_registro_seg`.
- [x] `capturado_en` enviado desde el teléfono (también en envíos que esperaron sin señal).
- [x] Panel de adopción en Finca (administrador, últimos 30 días): % directos, % a tiempo
      (máx. 1 día), mediana de segundos, vencidas sin registrar >14 días.
- [x] Gestión (decisión del 25 dic: archivar con restaurar, nada se borra):
      archivar/restaurar lote y plan completo, editar datos del lote, mover una actividad
      con motivo, revertir «no requerida», quitar actividad adicional.
- [x] Anular un registro: el autor durante 24 horas; el administrador siempre.
- [x] Mensajes de acceso más claros (límite de correos, enlace reemplazado).
- [x] Pruebas: 68 unitarias, SQL de 0006 (permisos, motivos, historia intacta), recorrido
      de navegador en demostración.
- [ ] Pablo: ejecutar `0006` en producción **antes** de unir el PR.

**Criterio de salida:** con dos cuentas de prueba, un registro hecho por el miembro y otro
hecho por el administrador «a nombre de» el miembro aparecen como directo e indirecto, con
duración y hora de captura correctas, también tras sincronizar sin señal.

### Fase 2 — Llevarlo al campo (28 dic – 10 ene)

- [x] SMTP real (Resend, `yucaapp@noesis-latam.com`) y plantillas TokenHash (24–25 dic).
- [ ] Correo diario 06:00 a quien tenga vencidas (la ruta `/api/cron/alerts` existe;
      programarla y validarla con correo real).
- [ ] Medición de señal E0 en el lote (`docs/E0-conectividad.md`) y decisión documentada.
- [ ] Recorrido completo en el teléfono de Andrey: instalar PWA, registrar con y sin señal.
- [ ] Invitar a Andrey como miembro. Medir tres registros cronometrados.

**Criterio de salida:** Andrey registra solo, en su teléfono, una labor real.

### Fase 3 — Piloto de campo (11 ene – 24 feb, 45 días)

- Alcance congelado: solo correcciones de errores que bloqueen la captura.
- Markdown en paralelo; diferencias se registran como incidencias, no se corrigen en silencio.
- Revisión semanal (lunes) de las métricas del panel de adopción.
- Señal de alarma: <50% de registros directos en la semana 3.

**Decisión (24 feb)** — metas de `docs/piloto-30-45-dias.md`. Por D1 la meta de costos
reconciliados se excluye: ≥5 de 7 para continuar, 3–4 para repetir, ≤2 para detener.

### Fase 4 — Antes de la cosecha (25 feb – mar 2027), solo si el piloto continúa

- [ ] Captura mínima de costos (D1): monto, categoría, actividad; sin prorrateo automático.
- [ ] Pantalla de cosecha (tabla `cosechas` ya existe) y costo por kilo / margen.
- [ ] Limpieza: retirar componentes y rutas antiguas sin uso.

## 4. Fuera de este plan

Inventario, reportes PDF, gráficos, WhatsApp, roles adicionales, comparación entre ciclos.
Se reevalúan con datos del piloto, siguiendo la hoja de ruta de la especificación v2.0.

## 5. Reglas de trabajo

1. Todo cambio va a una rama y se sube el mismo día. Nada vive solo en el escritorio.
2. Migraciones: respaldo antes, conteos antes/después, archivo completo en SQL Editor.
3. Ningún secreto en Drive, repositorio ni capturas.
4. Antes de dar acceso a alguien nuevo: consulta directa a la API como ese rol.

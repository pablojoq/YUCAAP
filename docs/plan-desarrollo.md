# Plan de desarrollo — de hoy a la decisión go/no-go

| Variable | Valor |
|---|---|
| Fecha | 7 de diciembre de 2026 |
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

## 2. Decisiones que necesito de Pablo antes de la fase 1

| # | Decisión | Mi recomendación | Por qué |
|---|---|---|---|
| D1 | ¿Costos fuera para siempre o temporal? | **Temporal.** Fuera del piloto; volver con captura mínima antes de la cosecha | Sin costos no hay O6, O7 ni costo por kilo. La cosecha es ~marzo 2027 |
| D2 | ¿Registro público abierto? | **Cerrarlo en Supabase** («Allow new users to sign up» = off) hasta que haya un tercero | Spec §3.3; reduce superficie de ataque. El código de registro se conserva |
| D3 | ¿Todos los miembros editan planes? | **Solo el administrador edita planes**; el miembro registra | Spec §3.1. Evita que el plan cambie sin rastro durante el piloto |
| D4 | ¿Aplicar la revisión local de 0004 en producción? | **Sí**, con respaldo previo y conteos antes/después | Corrige reinvitación y la definición frágil de `operar_campo` |

## 3. Fases

### Fase 0 — Asegurar (7–13 dic)

- [ ] Pablo revisa la rama y la fusiona a `main`. En el escritorio: `git fetch` y cambiar a
      `main` actualizado. **No volver a trabajar sin commit.**
- [ ] Confirmar que la clave de servicio de Supabase fue rotada y `.env.local` actualizado.
- [ ] Respaldo de producción → aplicar 0004 revisada (D4) → comparar conteos.
- [ ] Renumerar la segunda `0002` (`0002b_simple_field_capture.sql`) y documentar el orden.
- [ ] Restringir lectura de columnas de costo a administradores (grants por columna o vista).

**Criterio de salida:** `main` contiene todo; producción con 0004 revisada; costos no
legibles por un miembro (probado con consulta directa como miembro).

### Fase 1 — Hacer medible el piloto (14–27 dic)

Lo mínimo para que la decisión go/no-go sea posible. Nada más.

- [ ] En el registro: «¿Quién hizo la labor?» con valor por defecto = usuario actual;
      guardar `responsable_id` y `reportado_por` reales.
- [ ] Medir duración en el cliente (abrir registro → guardar) y enviarla en el comando;
      guardar `duracion_registro_seg`.
- [ ] Enviar `capturado_en` desde el dispositivo; usarlo en el indicador de 24 h.
- [ ] Panel de adopción para el administrador (últimos 30 días): % directos, % dentro de 24 h,
      mediana de segundos, vencidas sin registrar >14 días.
- [ ] Aplicar D3 en `operar_campo` y en la interfaz.
- [ ] Pruebas: unidad para métricas, SQL para los campos nuevos.

**Criterio de salida:** con dos cuentas de prueba, un registro hecho por el miembro y otro
hecho por el administrador «a nombre de» el miembro aparecen como directo e indirecto, con
duración y hora de captura correctas, también tras sincronizar sin señal.

### Fase 2 — Llevarlo al campo (28 dic – 10 ene)

- [ ] Publicar en HTTPS (Vercel). Site URL y Redirect URLs de Supabase con ese dominio.
- [ ] SMTP real (Resend) y plantillas TokenHash (ver `docs/autenticacion-fincas.md`).
- [ ] Correo diario 06:00 a quien tenga vencidas (la ruta `/api/cron/alerts` existe;
      programarla y validarla con correo real).
- [ ] Medición de señal E0 en el lote (`docs/E0-conectividad.md`) y decisión documentada.
- [ ] Recorrido completo en el teléfono de Andrey: instalar PWA, registrar con y sin señal.
- [ ] Invitar a Andrey como miembro. Medir tres registros cronometrados.
- [ ] Aplicar D2.

**Criterio de salida:** Andrey registra solo, en su teléfono, una labor real.

### Fase 3 — Piloto de campo (11 ene – 24 feb, 45 días)

- Alcance congelado: solo correcciones de errores que bloqueen la captura.
- Markdown en paralelo; diferencias se registran como incidencias, no se corrigen en silencio.
- Revisión semanal (lunes) de las métricas del panel de adopción.
- Señal de alarma: <50% de registros directos en la semana 3.

**Decisión (24 feb)** — metas de `docs/piloto-30-45-dias.md`. Si D1 = costos fuera del
piloto, la meta de costos reconciliados se excluye y el umbral pasa a ≥5 de 7 para
continuar, 3–4 para repetir, ≤2 para detener.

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

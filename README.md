# YucaApp — piloto de campo v2

PWA para planificar lotes agrícolas, registrar labores en campo y comparar
lo planeado con lo que realmente ocurrió.

**Nueva experiencia de campo:** Planes → Finca → Hoy. Los costos quedaron fuera
del producto; su historial se conserva internamente. Consulta
[`docs/redisenio-campo.md`](docs/redisenio-campo.md) para arquitectura, migración
`0003_field_redesign.sql`, validación y prueba paso a paso.

## Desarrollo

Requiere Node.js 20 o posterior.

```bash
cp .env.example .env.local
npm install
npm run dev
```

Para explorar el rediseño sin cambiar Supabase: `npm run dev:demo`, luego abrir
`http://localhost:3040`. Los cambios de esa demostración quedan solo en el navegador.

Sin variables de Supabase la interfaz funciona en modo demostración. Para
activar autenticación y datos reales:

1. Crear proyectos Supabase separados para desarrollo y producción.
2. Ejecutar `supabase/migrations/0001_pilot.sql`.
3. Cargar `supabase/seed.sql` en desarrollo.
4. Configurar las variables de `.env.example`.

## Verificación

```bash
npm run typecheck
npm test
npm run build
```

La migración contiene las restricciones y políticas RLS. Los motores de
fechas, dosis, costos y métricas viven en `lib/domain` y no dependen de la UI.

## Operación del piloto

- Medición de señal: `docs/E0-conectividad.md`
- Lista de despliegue: `docs/despliegue-piloto.md`
- Criterios go/no-go: `docs/piloto-30-45-dias.md`
- Prototipo anterior: tag Git `static-prototype-v0`

## Acceso y fincas compartidas

La actualización multiusuario requiere aplicar `supabase/migrations/0004_multi_tenant_auth.sql` después de 0003 y configurar las URLs/plantillas de Auth. Instrucciones paso a paso, seguridad, pruebas y límites: [docs/autenticacion-fincas.md](docs/autenticacion-fincas.md).

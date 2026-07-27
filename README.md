# YucaApp — piloto de campo v2

PWA para planificar lotes agrícolas, registrar labores en campo y comparar
el plan con la ejecución y sus costos.

## Desarrollo

Requiere Node.js 20 o posterior.

```bash
cp .env.example .env.local
npm install
npm run dev
```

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

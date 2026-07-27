# E0 — medición de conectividad

No se debe declarar resuelta la operación offline sin esta medición.

1. Marcar diez puntos representativos del lote, incluidos extremos, desniveles y vegetación alta.
2. En cada punto, con el teléfono de Andrey, registrar tipo de red, velocidad de subida y si `/hoy` carga en menos de cinco segundos.
3. Repetir en dos momentos del día y, si es posible, con clima diferente.
4. Guardar los veinte resultados y calcular el porcentaje utilizable.

| Resultado | Decisión |
|---|---|
| ≥90% | Reintento simple; IndexedDB protege envíos fallidos. |
| 60–90% | Activar sincronización completa, contador persistente y bloqueo de edición hasta enviar. |
| <60% | Detener el piloto web y reevaluar una solución offline-first. |

También deben medirse tres intentos completos de registro y documentar teléfono,
navegador, experiencia del operador y mediana de segundos.

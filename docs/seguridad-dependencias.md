# Seguridad de dependencias

Revisión realizada el 27 de julio de 2026:

- SheetJS se retiró porque sus vulnerabilidades no tienen parche. La
  exportación XLSX se genera con XML escapado y `fflate`.
- PostCSS se fija mediante `overrides` a 8.5.18 o posterior.
- Next 16.2.12 incluye Sharp 0.34.5 como dependencia opcional. npm reporta
  vulnerabilidades heredadas de libvips y pide Sharp 0.35, versión que todavía
  no está publicada. YucaApp no utiliza `next/image` ni procesa imágenes en el
  servidor; las evidencias se comprimen en el cliente.
- No ejecutar `npm audit fix --force`: npm propone Next 9.3.3, incompatible y
  más antiguo.

Revisar al actualizar Next o cuando Sharp 0.35 esté disponible. Antes de
producción, ejecutar `npm audit --omit=dev` y documentar cualquier excepción.

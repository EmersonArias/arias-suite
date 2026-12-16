# Entornos de trabajo de Arias Suite

## Rama de trabajo

- Trabajar por defecto en `staging` o en ramas creadas desde ella.
- Antes de iniciar trabajo, verificar el SHA que sirve el dominio `arias-suite.vercel.app` en Vercel. No usar ramas historicas como base sin comprobar la version activa.
- No publicar, fusionar hacia produccion, promover despliegues ni cambiar dominios de produccion sin aprobacion expresa de Emerson de la version candidata concreta.
- `main` y las otras ramas historicas no son la base actual de desarrollo. No sustituirlas, borrarlas ni fusionarlas en bloque para preparar pruebas.

## Base de datos y servicios

- Una rama Git y una vista previa de Vercel no aislan por si solas Supabase.
- A fecha 2026-11-15, las variables de Supabase de Vercel se comparten entre Production, Preview y Development; no hay aislamiento de datos de staging verificado.
- Mientras no exista un Supabase de pruebas separado y comprobado, limitar las verificaciones a compilacion, pruebas locales con datos simulados y consultas de solo lectura. No ejecutar guardados, cambios de estado, RPC con efectos, migraciones, envios reales de correo ni despliegues de Edge Functions como pruebas contra el proyecto activo.
- Las migraciones 046-063 permanecen congeladas. Conservar los datos y el historial existentes.
- Antes de un cambio de esquema en produccion, revisar el impacto, probarlo en un entorno separado y verificar una copia recuperable.

## Costes

- Priorizar opciones gratuitas. No contratar planes, habilitar facturacion ni crear recursos de pago sin autorizacion expresa.

## Previsualizacion privada y aprobacion (15/12/2026)

- Usar una rama candidata derivada del SHA activo en produccion; no publicar automaticamente. Tras la compilacion, presentar un enlace de pruebas.
- Rama aislada `preview/pam-visual`: solo muestras ficticias, sin autenticacion de Arias Suite, sin Supabase ni operaciones reales. Reutiliza el componente visual de la candidata, pero tiene un punto de entrada separado. Nunca desplegar esta rama en produccion ni fusionar su punto de entrada de pruebas.
- No desactivar la proteccion de Vercel del proyecto. Si se necesita acceso sin contrasena, usar un enlace temporal compartible limitado exclusivamente a la muestra aislada. No incluir datos personales, datos reales del hotel, credenciales ni secretos en la muestra.
- Tras aprobacion explicita, publicar exclusivamente el SHA de la rama candidata validada (no el SHA de la maqueta), verificar el dominio real y conservar un punto de rollback. Sin aprobacion, dejar produccion intacta.
- Los cambios visuales de modulos siguientes se incorporan al entorno de pruebas con datos sinteticos. El entorno no equivale a una comprobacion de autenticacion, permisos ni integracion real con Supabase.

## Maestro y seguimiento obligatorio (16/12/2026)
- Leer y actualizar `docs/MAESTRO_CONTINUIDAD_ARIAS_SUITE.md` y, para PAM, `docs/MAESTRO_CONTINUIDAD_ARIAS_PAM_ACTIVO.md`. La sección de estado vigente prevalece sobre referencias históricas.
- Registrar cada decisión, cambio, fallo, pendiente, comprobación y bloqueo en el maestro; conservar fallos cerrados solo como historial. Marcar los trabajos realizados con evidencia y no repetirlos salvo regresión.
- Verificar commit y estado real de despliegue. Antes de finalizar el bloque, dejar documentado el siguiente paso. No declarar publicación ni pruebas funcionales sin confirmación. Mantener aprobación expresa y no tocar otros proyectos.

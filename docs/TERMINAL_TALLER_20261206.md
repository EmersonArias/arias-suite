# Terminal de taller — Arias Suite — 6 de diciembre de 2026

## Base y alcance

- Rama de desarrollo: feature/terminal-taller-20261206.
- Base de producción verificada: 964570b4c14f49402a70c85dbbcabc5893c503e1 (feature/arias-suite-common-ui-v1).
- No fusionar, promover ni aplicar migraciones a la base activa sin pruebas aisladas y autorización expresa de publicación.
- Sin Work, sin servicios adicionales de pago.

## Implementado

- URL de entrada prevista: /?terminal=taller. Activación aislada en sessionStorage, conservada durante redirección de login. El menú normal no cambia; se añaden los accesos a los nuevos módulos.
- Layout táctil independiente con ancho completo, inicio y cierre de sesión; selección de módulos por hotel, solo configurable por cuenta con maintenance.configure.
- Tarjetas de plantilla existente (staff_operators), contadores de órdenes correctivas abiertas y avisos de pizarra, enlace a filtros por operario. Sin cuentas ficticias.
- Pizarra: llamadas, avisos, fechas, condiciones, materiales, relevo, empresa externa, notas privadas, agenda, búsqueda, historial, actividad, recurrencia. Eventos vinculados desbloquean las tareas cuando se completan.
- Dictado opcional Web Speech API y reglas locales de interpretación; siempre revisión antes de guardar. El navegador puede usar un servicio externo; no guardar audio.
- Selección de notas de materiales e importación a borrador existente; revisar referencias/cantidades; no confirmar automáticamente ni cerrar anotaciones automáticamente.
- Seguimiento de solicitudes reales de material, fechas previstas, transporte, entrega parcial y recepción. Recepción de pedido no equivale a entrada de existencias.
- Migración aditiva supabase/migrations/20261206130000_workshop_notes_delivery.sql: RLS por hotel y permisos, privacidad por autor, roster mínimo, auditoría, condiciones, recurrencia sin duplicados. Todavía NO aplicada a producción.

## Verificaciones realizadas

- npm run build: correcto (TypeScript y Vite).
- node --test scripts/validate-workshop-ui.test.mjs: 4 pruebas correctas (rutas, dictado, fecha y condición).
- scripts/validate-workshop-sql.mjs: correcto en PostgreSQL WASM PGlite 0.3.14 con datos y permisos simulados; aislamiento hotel, privacidad, directorio, condición vinculada, recurrencia sin duplicados, auditoría, configuración y entrega.
- Las pruebas históricas validate-navigation.test.mjs y validate-demo-read-only.test.mjs fallan por mocks de lazy y resolución de importaciones Node también en la base 964570b, verificado por comparación.
- Docker local no iniciado. No se ha probado escritura en el Supabase activo ni se ha alterado producción.

## Pendientes imprescindibles antes de la publicación y uso compartido

1. Crear o seleccionar una cuenta dedicada no administrativa y auditar sus permisos reales (tablas, vistas, RPC y módulos antiguos). La lista visual de módulos NO es una barrera de seguridad por sí sola. No dejar una sesión de administrador abierta en el TPV.
2. Diseñar identificación individual segura para modificaciones (sesión individual existente o mecanismo PIN con limitación de intentos y gestión segura); no registrar acciones de varios operarios con una única cuenta compartida. PIN individual todavía no implementado.
3. Probar migración y políticas contra una copia aislada de la base real, verificar copia recuperable y ejecutar pruebas de regresión; el ensayo PGlite utiliza fixtures, no sustituye la prueba con esquema real.
4. Prueba funcional en navegador con datos de prueba, dimensiones 1024x768, Chrome en ICG Celeron J1900/4 GB, permisos y micrófono. Dictado en español depende de compatibilidad y autorización de audio.
5. Revisar vinculación de staff_operators a cuentas de usuario: las órdenes necesitan linked_user_id; los avisos admiten responsable por nombre.
6. Confirmar autorización de informática del hotel; el Windows 10 LTSB es antiguo. Configurar acceso directo de Chrome en modo quiosco tras inicio de sesión de Windows, sin borrar software original. No habilitar inicio de sesión automático de administrador ni almacenar contraseña en un acceso directo.
7. Publicar solo tras superar pruebas y autorización expresa del propietario.

## Arranque del TPV (posterior)

Usar Chrome --kiosk "https://arias-suite.vercel.app/?terminal=taller" desde un acceso directo de inicio de sesión de Windows, previa autorización, una vez esté publicada la versión. No utilizar esta dirección como prueba de disponibilidad hasta que se publique.

# Pizarra compartida en Supabase (2026-12-06)

## Alcance autorizado
Solo tareas y avisos creados para la pizarra de mantenimiento; no importar tickets, archivos corporativos, datos de huéspedes ni datos personales innecesarios. No reactivar las rutas de tickets retiradas. La bitácora permanece local.

## Cambios
- Tabla independiente workshop_board_entries con RLS por hotel activo y administrador de plataforma, permisos de mantenimiento existentes, restricciones de columnas y sin borrado directo.
- Se registran fechas y usuarios de creación/última modificación y fecha de finalización. El operario es una referencia al equipo real del mismo hotel. No permite asignar un operario de otro hotel.
- Pizarra con creación, prioridad, fecha prevista, asignación, estado, búsqueda por asunto, paginación y consulta automática cada 30 segundos. Confirmación del guardado desde el servidor; control optimista para cambio de estado.
- Se conserva el registro local anterior sin sincronizar automáticamente. Si existe, se muestra un enlace de recuperación; revisar el contenido antes de reproducir una anotación en la pizarra compartida.
- El control básico de direcciones de correo no garantiza que un texto no incluya datos personales. No introducir información de clientes ni detalles internos no autorizados.
- Acceso desde la cuenta de administración actual; la cuenta restringida de taller y los PIN siguen pendientes.

## Validación y despliegue
- Compilación correcta.
- Prueba SQL aislada en PGlite: separación de hoteles, permisos de administrador, autoría, asignación fuera del hotel rechazada, finalización/reapertura, conflicto de edición, no borrado, bloqueo de correos, acceso anónimo denegado.
- Funciones de permisos y tablas referenciadas comprobadas por consultas de solo lectura contra el proyecto activo; no se ha probado aún el flujo autenticado de extremo a extremo.
- Antes de aplicar la migración en producción: verificar copia recuperable de la base activa, revisar esquema real aislado y autorizar publicación conforme a AGENTS.md. No aplicar otras migraciones ni incorporar la rama de tickets.
- No se ha podido confirmar una copia recuperable con las herramientas disponibles. No se ha aplicado la migración ni se ha publicado esta rama en producción. La pizarra anterior sigue disponible en modo local.

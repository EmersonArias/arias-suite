# Módulos configurables del TPV
- Configuración por hotel y cuenta administrativa autorizada, sin módulos iniciales habilitados.
- Catálogo: equipo/turnos, pizarra, diario local, mensajes compartidos, LED, fancoils, horarios y registros.
- Si diario y mensajes están activos, se agrupan en un acceso y los mensajes aparecen debajo; si solo se activan mensajes, aparecen independientemente.
- Las tarjetas se reorganizan según el espacio y el número de módulos. No se muestran huecos ni módulos desactivados. El menú general de administración no cambia.
- El TPV comprueba configuración cada 15 segundos; sin conexión conserva la última configuración confirmada para notas locales. La desactivación oculta el módulo, conserva datos y bloquea sus consultas remotas y envío. Si existe un borrador local abierto, se permite concluirlo antes de volver a inicio; no se permite iniciar nuevas operaciones remotas tras la revocación.
- Los módulos locales nunca se envían a Supabase; solo se guarda la configuración de qué módulos están activos.
- Cambios de producción pendientes de copia recuperable y autorización de publicación.

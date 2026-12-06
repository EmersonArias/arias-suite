# Integración de informes de Ticketing - estado de desarrollo

Rama de desarrollo basada en producción b6be13f. No desplegar ni aplicar la migración a la base activa sin la autorización del hotel para el almacenamiento externo, revisión de seguridad, copia recuperable y validación de esquema en entorno aislado.

## Flujo
- Administración > Importación de tickets: lectura en memoria de XLSX/CSV/XML. No se transmite el fichero original ni se usa la fuente .atomsvc. Sin botón de ejemplos en la interfaz.
- Se permite únicamente la lista de campos operativos: referencia, centro, categoría, subcategoría, ubicación, departamento clasificado, descripción revisada, estado corporativo, criticidad y fechas.
- La sustitución de correos por departamentos y la detección de correos no garantizan la ausencia de nombres, teléfonos u otros datos personales. Revisión humana de todas las descripciones y de las ubicaciones antes de guardar.
- El servidor exige autorización registrada por hotel y el nombre exacto de su centro de origen; la casilla de revisión no habilita almacenamiento. No se crea ninguna autorización en esta migración.
- Solo administrador de plataforma con contexto de hotel puede importar. RLS de lectura por hotel y permisos; no se habilitan escrituras directas ni borrado.
- Informe parcial: actualiza referencias presentes. Informe completo de abiertos: señala ausentes para confirmar cierre. El cierre confirmado no inventa la fecha corporativa de resolución. Una referencia reaparecida conserva los eventos previos.
- El importador exige fecha/hora real del informe, un centro coincidente y referencias no ambiguas. Rechaza cargas antiguas y no acepta archivos vacíos como cierre masivo.
- Taller > Tickets del hotel: filtros por departamento, periodo (incluido año), estado corporativo, situación de cierre, criticidad, referencia y subcategoría exacta; paginación; impresión de la selección hasta 5.000 registros; consulta de eventos y confirmación de posibles cierres.
- Aún no están implementados en este módulo asignación por operario/gremio, estadísticas agregadas por habitación, histórico de actuaciones internas ni acceso de una cuenta compartida de taller.

## Validación
- Compilación y 12 pruebas del lector superadas.
- Prueba SQL en PGlite con esquema mínimo y permisos simulados: autorización por hotel, centro, importaciones parciales/completas, cierre/reaparición, historial, restricciones de escritura, exclusión de campos y correos, aislamiento y rollback.
- Las pruebas internas son exclusivamente técnicas, no datos de ejemplo visibles en la aplicación.
- No se ha leído el informe real: permanece en el ordenador del hotel. Validar encabezados y estados con una muestra autorizada, sin datos de huéspedes; validar también precisión de ubicaciones, fechas, impresión, permisos reales y rendimiento. El filtro por habitación usa subcategoría exacta, pendiente confirmar formato real.
- No se ha realizado ninguna migración, carga real ni despliegue a producción.

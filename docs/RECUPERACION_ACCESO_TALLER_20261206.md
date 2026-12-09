# Recuperación del control de acceso previo

Definición original consultada en producción antes de la migración del terminal. No restaurar mientras haya cuentas Terminal Taller activas o asignadas; primero desactivar las cuentas y sus asignaciones.

```sql
CREATE OR REPLACE FUNCTION public.has_hotel_access(target_hotel_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_hotel_context c
    JOIN public.hotels h
      ON h.id = c.hotel_id
     AND h.active = true
    WHERE c.user_id = auth.uid()
      AND c.hotel_id = target_hotel_id
  )
  AND (
    public.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.user_hotel_roles uhr
      JOIN public.profiles p
        ON p.id = uhr.user_id
       AND p.active = true
       AND p.account_status = 'ACTIVE'
      WHERE uhr.user_id = auth.uid()
        AND uhr.hotel_id = target_hotel_id
        AND uhr.active IS NOT FALSE
    )
  );
$function$;
```

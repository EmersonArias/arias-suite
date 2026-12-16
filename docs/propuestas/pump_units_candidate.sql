-- CANDIDATA: NO EJECUTAR EN PRODUCCION SIN APROBACION Y PRUEBA AISLADA.
-- Mantiene los activos padre y sus planes; no crea ejecuciones ni cierra tickets.
begin;
alter table public.technical_book_units drop constraint technical_book_units_book_id_check;
alter table public.technical_book_units add constraint technical_book_units_book_id_check
 check (book_id in ('extintores','bie','cuadros-bt','bombas'));
with groups(code,qty,title) as (values
 ('RA-0035',2,'Primario ACS -1'),('RA-0091',4,'Clima calor -1'),
 ('RA-0180',2,'Secundario ACS -1'),('RA-0196',4,'Clima frío -1'),
 ('RA-0072',2,'Jets piscina SPA'),('RA-0117',2,'Bombas fecales -2'),
 ('RA-0084',3,'Grupo AFSCH'),('RA-0101',1,'Bomba jockey'))
insert into public.technical_book_units(hotel_id,book_id,source_key,code,name,equipment_id,location_id,metadata,active,verified)
select a.hotel_id,'bombas','pump:'||a.id||':'||n,a.code||'-'||n,g.title||' · Bomba '||n,a.id,a.location_id,
 jsonb_build_object('ordinal',n::text,'physical_code','','manufacturer','','model','','serial_number','','bms_code','','hydraulic_role','','paired_code',case when a.code='RA-0035' then a.code||'-'||(3-n) else '' end,'configuration',case when a.code='RA-0035' then 'gemela' else '' end),
 true,false
from groups g join public.apparatus_registry a on a.code=g.code
join public.hotel_locations l on l.id=a.location_id and l.hotel_id=a.hotel_id and l.active
cross join lateral generate_series(1,g.qty) n
where a.hotel_id='9e2e3d56-25d7-41a5-8dd6-df6858e735bd' and a.active
on conflict(hotel_id,book_id,source_key) do nothing;
-- Los grupos sin cantidad documentada quedan pendientes de inventariar.
commit;

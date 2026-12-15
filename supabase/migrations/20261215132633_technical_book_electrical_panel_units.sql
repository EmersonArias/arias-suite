alter table public.technical_book_units drop constraint technical_book_units_book_id_check;
alter table public.technical_book_units add constraint technical_book_units_book_id_check check (book_id in ('extintores','bie','cuadros-bt'));
-- Preserve original location text. Only infer a floor where explicitly recorded or supported by the inventory.
create temporary table panel_catalog_seed on commit drop as
select e.id panel_id,e.hotel_id,e.code,e.name,e.location,
  coalesce(e.location_id, existing.id) existing_location,
  coalesce(floor.id,root.id) parent_id,
  case when e.location='C.G.B.T.' then cgbt.id else aggregate_asset.id end equipment_id
from public.electrical_panels e
join public.hotels h on h.id=e.hotel_id and h.code='SB-DZ'
join public.hotel_locations root on root.hotel_id=e.hotel_id and root.code='HOTEL' and root.active
join public.apparatus_registry aggregate_asset on aggregate_asset.hotel_id=e.hotel_id and aggregate_asset.code='RA-0215' and aggregate_asset.active
join public.apparatus_registry cgbt on cgbt.hotel_id=e.hotel_id and cgbt.code='RA-0194' and cgbt.active
left join public.hotel_locations floor on floor.hotel_id=e.hotel_id and floor.active and floor.location_type='PLANTA' and floor.code=case
 when e.location in ('C.G.B.T.','SSTT AGUA-1','GYM','SPA') then 'P-01'
 when e.location='PLANTA-2' then 'P-02'
 when e.location in ('SSTT BACK P0','OFFICE COCTAIL P0','ECHO') then 'P00'
 when e.location='P1' then 'P01'
 when e.location ~ '^PLANTA [0-9]+$' then 'P'||lpad(split_part(e.location,' ',2),2,'0')
 else 'UNKNOWN' end
left join lateral (select l.id from public.hotel_locations l where l.hotel_id=e.hotel_id and l.active and l.parent_location_id=coalesce(floor.id,root.id) and lower(btrim(l.name))=lower(btrim(e.location)) limit 1) existing on true;
insert into public.hotel_locations(hotel_id,parent_location_id,location_type,code,name,description,active)
select distinct hotel_id,parent_id,'UBICACION','CBT:LOC:'||md5(location),location,'Ubicación importada del catálogo de cuadros BT; comprobar in situ.',true
from panel_catalog_seed where existing_location is null and nullif(btrim(location),'') is not null
on conflict do nothing;
insert into public.technical_book_units(hotel_id,book_id,source_key,code,name,equipment_id,location_id,metadata,active,verified)
select s.hotel_id,'cuadros-bt','electrical_panels:'||s.panel_id,s.code,s.name,s.equipment_id,
coalesce(s.existing_location,l.id),jsonb_build_object('panelId',s.panel_id::text,'sourceLocation',s.location),true,false
from panel_catalog_seed s
left join public.hotel_locations l on l.hotel_id=s.hotel_id and l.parent_location_id=s.parent_id and lower(btrim(l.name))=lower(btrim(s.location)) and l.active
where coalesce(s.existing_location,l.id) is not null
on conflict(hotel_id,book_id,source_key) do nothing;
do $$ begin
 if (select count(*) from panel_catalog_seed)<>(select count(*) from panel_catalog_seed s join public.technical_book_units u on u.hotel_id=s.hotel_id and u.book_id='cuadros-bt' and u.source_key='electrical_panels:'||s.panel_id and u.active and u.location_id is not null) then
 raise exception 'La importación del catálogo BT no está completa';
 end if;
end $$;

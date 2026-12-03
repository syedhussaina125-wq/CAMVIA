begin;
do $$
declare v_admin uuid; v_campus uuid; v_section uuid; v_subject uuid; v_period uuid; v_snapshot jsonb;
begin
  select p.id,c.id into v_admin,v_campus from public.profiles p join public.campuses c on c.school_id=p.school_id
  where p.role='ADMIN' and p.status='ACTIVE' and c.status='ACTIVE' limit 1;
  if v_admin is null then raise exception 'No owner fixture'; end if;
  perform set_config('request.jwt.claim.sub',v_admin::text,true);
  v_section:=public.save_school_section(null,v_campus,'Verification Class','V',true);
  perform public.save_school_section(v_section,v_campus,'Verification Class','W',true);
  v_subject:=public.save_school_subject(null,'Verification Subject',true);
  perform public.save_school_subject(v_subject,'Verification Subject Edited',true);
  v_period:=public.save_school_period(null,29,'Verification Period','LESSON','15:00','15:30');
  perform public.save_school_period(v_period,29,'Verification Break','BREAK','15:00','15:30');
  v_snapshot:=public.school_setup_snapshot();
  if not exists(select 1 from jsonb_array_elements(v_snapshot->'sections') row where row->>'id'=v_section::text and row->>'section'='W')
    or not exists(select 1 from jsonb_array_elements(v_snapshot->'subjects') row where row->>'id'=v_subject::text and row->>'name'='Verification Subject Edited')
    or not exists(select 1 from jsonb_array_elements(v_snapshot->'periods') row where row->>'id'=v_period::text and row->>'kind'='BREAK')
    then raise exception 'Owner setup edit did not persist in snapshot'; end if;
end;
$$;
rollback;
select 'owner setup edits passed and rolled back' as result;

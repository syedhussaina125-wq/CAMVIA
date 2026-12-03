begin;
create or replace function public.move_school_section_students(source_section uuid,destination_section uuid)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; source public.school_sections%rowtype; destination public.school_sections%rowtype; moved integer;
begin
 select * into actor from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE';
 if actor.id is null or source_section=destination_section then raise exception 'Choose different school sections as admin.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext(actor.school_id::text||'section-move'));
 select * into source from public.school_sections where id=source_section and school_id=actor.school_id for update;
 select * into destination from public.school_sections where id=destination_section and school_id=actor.school_id and active for update;
 if source.id is null or destination.id is null or source.campus_id<>destination.campus_id then raise exception 'Select valid sections in the same campus.' using errcode='22023'; end if;
 update public.students s set campus_id=destination.campus_id,class_name=destination.class_name,section=destination.section
 where s.school_id=actor.school_id and s.campus_id=source.campus_id and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
 and lower(btrim(s.class_name))=lower(btrim(source.class_name)) and lower(btrim(s.section))=lower(btrim(source.section));
 get diagnostics moved=row_count;
 return moved;
end;$$;
commit;

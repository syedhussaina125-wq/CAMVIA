begin;
create function public.school_subject_names()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(s.name order by s.name),'[]'::jsonb) from public.school_subjects s
 where s.active and exists(select 1 from public.profiles p where p.id=auth.uid() and p.school_id=s.school_id and p.status='ACTIVE' and p.role in ('ADMIN','PRINCIPAL','TEACHER'));
$$;
create function public.school_section_roster_counts()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype;
begin
 select * into actor from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE';
 if actor.id is null then raise exception 'Only school admin can move classes.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('sectionId',q.id,'students',q.students) order by q.class_name,q.section)
 from (select c.id,c.class_name,c.section,count(s.id) students from public.school_sections c
 left join public.students s on s.school_id=actor.school_id and s.campus_id=c.campus_id and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
 and lower(btrim(s.class_name))=lower(btrim(c.class_name)) and lower(btrim(s.section))=lower(btrim(c.section))
 where c.school_id=actor.school_id group by c.id) q),'[]'::jsonb);
end;$$;
create function public.move_school_section_students(source_section uuid,destination_section uuid)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; source public.school_sections%rowtype; destination public.school_sections%rowtype; moved integer;
begin
 select * into actor from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE';
 if actor.id is null or source_section=destination_section then raise exception 'Choose different school sections as admin.' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext(actor.school_id::text||'section-move'));
 select * into source from public.school_sections where id=source_section and school_id=actor.school_id for update;
 select * into destination from public.school_sections where id=destination_section and school_id=actor.school_id and active for update;
 if source.id is null or destination.id is null then raise exception 'Select valid sections in your school.' using errcode='22023'; end if;
 update public.students s set campus_id=destination.campus_id,class_name=destination.class_name,section=destination.section
 where s.school_id=actor.school_id and s.campus_id=source.campus_id and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
 and lower(btrim(s.class_name))=lower(btrim(source.class_name)) and lower(btrim(s.section))=lower(btrim(source.section));
 get diagnostics moved=row_count;
 return moved;
end;$$;
revoke all on function public.school_subject_names(),public.school_section_roster_counts(),public.move_school_section_students(uuid,uuid) from public,anon;
grant execute on function public.school_subject_names(),public.school_section_roster_counts(),public.move_school_section_students(uuid,uuid) to authenticated;
commit;

begin;
create or replace function public.my_timetable(target_year uuid default null)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'yearId',t.year_id,'campusId',t.campus_id,
    'className',t.class_name,'section',t.section,'subject',t.subject_name,'teacherId',t.teacher_id,
    'teacherName',p.full_name,'weekday',t.weekday,'startsAt',t.starts_at,'endsAt',t.ends_at,'room',t.room,
    'publishedAt',t.published_at) order by t.weekday,t.starts_at,t.class_name,t.section),'[]'::jsonb)
  from public.timetable_slots t join public.school_years y on y.id=t.year_id join public.profiles p on p.id=t.teacher_id
  where ((target_year is null and y.is_current) or t.year_id=target_year)
    and (exists(select 1 from public.profiles me where me.id=auth.uid() and me.status='ACTIVE' and me.school_id=t.school_id
      and me.role in ('ADMIN','PRINCIPAL'))
      or (t.published_at is not null and (
        exists(select 1 from public.profiles me where me.id=auth.uid() and me.status='ACTIVE' and me.school_id=t.school_id
          and me.role='TEACHER' and (t.teacher_id=me.id or exists(select 1 from public.teacher_class_assignments a
            where a.user_id=me.id and a.active and a.campus_id=t.campus_id
              and lower(btrim(a.class_name))=lower(btrim(t.class_name)) and lower(btrim(a.section))=lower(btrim(t.section)))))
        or exists(select 1 from public.student_accounts a join public.students s on s.id=a.student_id
          join public.student_year_placements placement on placement.student_id=s.id and placement.year_id=t.year_id
          where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
            and s.school_id=t.school_id and placement.campus_id=t.campus_id
            and lower(btrim(placement.class_name))=lower(btrim(t.class_name)) and lower(btrim(placement.section))=lower(btrim(t.section))))));
$$;

create function public.set_timetable_published(target_id uuid,target_published boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; slot public.timetable_slots%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the school admin can publish lessons.' using errcode='42501'; end if;
  select t.* into slot from public.timetable_slots t join public.school_years y on y.id=t.year_id and y.is_current
    where t.id=target_id and t.school_id=actor.school_id for update of t;
  if slot.id is null then raise exception 'Lesson is outside the current school year.' using errcode='42501'; end if;
  if target_published then
    if not exists(select 1 from public.school_setup_rules r where r.school_id=actor.school_id and slot.weekday=any(r.teaching_days))
      or not exists(select 1 from public.school_periods p where p.school_id=actor.school_id and p.kind='LESSON'
        and p.starts_at=slot.starts_at and p.ends_at=slot.ends_at)
      or not exists(select 1 from public.school_sections s where s.school_id=actor.school_id and s.active and s.campus_id=slot.campus_id
        and lower(btrim(s.class_name))=lower(btrim(slot.class_name)) and lower(btrim(s.section))=lower(btrim(slot.section)))
      or not exists(select 1 from public.school_subjects s where s.school_id=actor.school_id and s.active and lower(btrim(s.name))=lower(btrim(slot.subject_name)))
      or not exists(select 1 from public.profiles p where p.id=slot.teacher_id and p.school_id=actor.school_id and p.status='ACTIVE' and p.role='TEACHER')
      or not (exists(select 1 from public.teacher_class_assignments a where a.user_id=slot.teacher_id and a.active and a.campus_id=slot.campus_id
        and lower(btrim(a.class_name))=lower(btrim(slot.class_name)) and lower(btrim(a.section))=lower(btrim(slot.section)))
        or exists(select 1 from public.teacher_subject_assignments a where a.user_id=slot.teacher_id and a.active and a.campus_id=slot.campus_id
          and lower(btrim(a.class_name))=lower(btrim(slot.class_name)) and lower(btrim(a.section))=lower(btrim(slot.section))
          and lower(btrim(a.subject_name))=lower(btrim(slot.subject_name)))) then
      raise exception 'Complete school days, period, section, subject, and teacher assignments before publishing.' using errcode='22023';
    end if;
    update public.timetable_slots set published_at=coalesce(published_at,now()),updated_at=now() where id=target_id;
  else
    update public.timetable_slots set published_at=null,updated_at=now() where id=target_id;
  end if;
  return true;
end;
$$;
create function public.unpublish_changed_timetable_slot()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if row(new.campus_id,new.class_name,new.section,new.subject_name,new.teacher_id,new.weekday,new.starts_at,new.ends_at,new.room)
    is distinct from row(old.campus_id,old.class_name,old.section,old.subject_name,old.teacher_id,old.weekday,old.starts_at,old.ends_at,old.room) then
    new.published_at:=null;
  end if;
  return new;
end;
$$;
create trigger unpublish_changed_timetable_slot before update on public.timetable_slots
for each row execute function public.unpublish_changed_timetable_slot();
revoke all on function public.set_timetable_published(uuid,boolean) from public,anon;
grant execute on function public.set_timetable_published(uuid,boolean) to authenticated;
revoke all on function public.unpublish_changed_timetable_slot() from public,anon,authenticated;
commit;

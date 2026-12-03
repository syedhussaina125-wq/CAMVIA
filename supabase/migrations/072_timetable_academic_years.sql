begin;
create table public.school_years (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id),
  label text not null check(length(btrim(label)) between 1 and 40),
  is_current boolean not null default false, created_at timestamptz not null default now(),
  unique(school_id,label)
);
create unique index school_year_one_current on public.school_years(school_id) where is_current;
insert into public.school_years(school_id,label,is_current)
select id,coalesce(nullif(btrim(academic_year),''),'Current'),true from public.schools;
alter table public.school_years enable row level security;
revoke all on public.school_years from public,anon,authenticated;

create table public.student_year_placements (
  student_id uuid not null references public.students(id) on delete cascade,
  year_id uuid not null references public.school_years(id),
  campus_id uuid not null references public.campuses(id),
  class_name text not null, section text not null,
  recorded_at timestamptz not null default now(),
  primary key(student_id,year_id)
);
alter table public.student_year_placements enable row level security;
revoke all on public.student_year_placements from public,anon,authenticated;
insert into public.student_year_placements(student_id,year_id,campus_id,class_name,section)
select s.id,y.id,s.campus_id,s.class_name,s.section from public.students s
join public.school_years y on y.school_id=s.school_id and y.is_current
where s.deleted_at is null;

create function public.record_student_year_placement()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare current_year uuid;
begin
  select id into current_year from public.school_years where school_id=new.school_id and is_current;
  if current_year is not null and new.deleted_at is null then
    insert into public.student_year_placements(student_id,year_id,campus_id,class_name,section)
    values(new.id,current_year,new.campus_id,new.class_name,new.section)
    on conflict(student_id,year_id) do update set campus_id=excluded.campus_id,class_name=excluded.class_name,
      section=excluded.section,recorded_at=now();
  end if;
  return new;
end;
$$;
create trigger student_year_placement_sync after insert or update of campus_id,class_name,section on public.students
for each row execute function public.record_student_year_placement();

create table public.timetable_slots (
  id uuid primary key default gen_random_uuid(), year_id uuid not null references public.school_years(id),
  school_id uuid not null references public.schools(id), campus_id uuid not null references public.campuses(id),
  class_name text not null, section text not null, subject_name text not null,
  teacher_id uuid not null references public.profiles(id), weekday integer not null check(weekday between 1 and 7),
  starts_at time not null, ends_at time not null, room text not null default '',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check(starts_at<ends_at), check(length(room)<=80), check(length(btrim(subject_name)) between 1 and 100)
);
create index timetable_by_class on public.timetable_slots(year_id,campus_id,class_name,section,weekday,starts_at);
create index timetable_by_teacher on public.timetable_slots(teacher_id,year_id,weekday,starts_at);
alter table public.timetable_slots enable row level security;
revoke all on public.timetable_slots from public,anon,authenticated;

create function public.school_year_summary()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',y.id,'label',y.label,'isCurrent',y.is_current) order by y.created_at desc),'[]'::jsonb)
  from public.school_years y where exists(
    select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=y.school_id
    union all select 1 from public.student_accounts a join public.students s on s.id=a.student_id
      where a.user_id=auth.uid() and s.school_id=y.school_id and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
  );
$$;

create function public.my_timetable(target_year uuid default null)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'yearId',t.year_id,'campusId',t.campus_id,
    'className',t.class_name,'section',t.section,'subject',t.subject_name,'teacherId',t.teacher_id,
    'teacherName',p.full_name,'weekday',t.weekday,'startsAt',t.starts_at,'endsAt',t.ends_at,'room',t.room)
    order by t.weekday,t.starts_at,t.class_name,t.section),'[]'::jsonb)
  from public.timetable_slots t join public.school_years y on y.id=t.year_id join public.profiles p on p.id=t.teacher_id
  where (target_year is null and y.is_current or t.year_id=target_year)
    and (exists(select 1 from public.profiles me where me.id=auth.uid() and me.status='ACTIVE' and me.school_id=t.school_id
      and me.role in ('ADMIN','PRINCIPAL'))
      or exists(select 1 from public.profiles me where me.id=auth.uid() and me.status='ACTIVE' and me.school_id=t.school_id
        and me.role='TEACHER' and (t.teacher_id=me.id or exists(select 1 from public.teacher_class_assignments a
          where a.user_id=me.id and a.active and a.campus_id=t.campus_id
            and lower(btrim(a.class_name))=lower(btrim(t.class_name)) and lower(btrim(a.section))=lower(btrim(t.section)))))
      or exists(select 1 from public.student_accounts a join public.students s on s.id=a.student_id
        join public.student_year_placements placement on placement.student_id=s.id and placement.year_id=t.year_id
        where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
          and s.school_id=t.school_id and placement.campus_id=t.campus_id
          and lower(btrim(placement.class_name))=lower(btrim(t.class_name)) and lower(btrim(placement.section))=lower(btrim(t.section))));
$$;

create function public.save_timetable_slot(target_id uuid,target_campus uuid,target_class text,target_section text,
  target_subject text,target_teacher uuid,target_weekday integer,target_start time,target_end time,target_room text default '')
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; active_year uuid; slot_id uuid;
begin
  select * into actor from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE';
  if actor.id is null then raise exception 'Only school administrators can edit the timetable.' using errcode='42501'; end if;
  select id into active_year from public.school_years where school_id=actor.school_id and is_current;
  perform pg_advisory_xact_lock(hashtext(actor.school_id::text||active_year::text));
  if active_year is null or target_weekday not between 1 and 7 or target_start is null or target_end is null
    or target_start>=target_end or nullif(btrim(target_class),'') is null or nullif(btrim(target_section),'') is null
    or nullif(btrim(target_subject),'') is null or length(coalesce(target_room,''))>80
    or not exists(select 1 from public.campuses c where c.id=target_campus and c.school_id=actor.school_id and c.status='ACTIVE')
    or not exists(select 1 from public.profiles p where p.id=target_teacher and p.school_id=actor.school_id and p.role='TEACHER' and p.status='ACTIVE')
    or not exists(select 1 from public.teacher_class_assignments a where a.user_id=target_teacher and a.active and a.campus_id=target_campus
        and lower(btrim(a.class_name))=lower(btrim(target_class)) and lower(btrim(a.section))=lower(btrim(target_section)))
       and not exists(select 1 from public.teacher_subject_assignments a where a.user_id=target_teacher and a.active and a.campus_id=target_campus
        and lower(btrim(a.class_name))=lower(btrim(target_class)) and lower(btrim(a.section))=lower(btrim(target_section))
        and lower(btrim(a.subject_name))=lower(btrim(target_subject))) then
    raise exception 'Choose a valid class, subject, assigned teacher, and time.' using errcode='22023';
  end if;
  if target_id is not null and not exists(select 1 from public.timetable_slots where id=target_id and school_id=actor.school_id and year_id=active_year) then
    raise exception 'Timetable slot is outside the current school year.' using errcode='42501'; end if;
  if exists(select 1 from public.timetable_slots t where t.year_id=active_year and t.weekday=target_weekday
    and (target_id is null or t.id<>target_id) and t.starts_at<target_end and t.ends_at>target_start
    and ((t.campus_id=target_campus and lower(btrim(t.class_name))=lower(btrim(target_class)) and lower(btrim(t.section))=lower(btrim(target_section)))
      or t.teacher_id=target_teacher)) then
    raise exception 'The class or teacher already has a lesson at this time.' using errcode='23505'; end if;
  if target_id is null then
    insert into public.timetable_slots(year_id,school_id,campus_id,class_name,section,subject_name,teacher_id,weekday,starts_at,ends_at,room)
    values(active_year,actor.school_id,target_campus,btrim(target_class),btrim(target_section),btrim(target_subject),target_teacher,target_weekday,target_start,target_end,btrim(coalesce(target_room,''))) returning id into slot_id;
  else
    update public.timetable_slots set campus_id=target_campus,class_name=btrim(target_class),section=btrim(target_section),
      subject_name=btrim(target_subject),teacher_id=target_teacher,weekday=target_weekday,starts_at=target_start,ends_at=target_end,
      room=btrim(coalesce(target_room,'')),updated_at=now() where id=target_id returning id into slot_id;
  end if;
  return slot_id;
end;
$$;

create function public.delete_timetable_slot(target_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  delete from public.timetable_slots t using public.profiles p,public.school_years y
  where t.id=target_id and p.id=auth.uid() and p.status='ACTIVE' and p.role='ADMIN' and p.school_id=t.school_id
    and y.id=t.year_id and y.is_current;
  if not found then raise exception 'Timetable slot cannot be removed.' using errcode='42501'; end if;
  return true;
end;
$$;

create function public.advance_school_year(target_label text,target_mapping jsonb)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; old_year uuid; next_year uuid; row_data record; mapping_row jsonb; affected integer; total integer:=0;
begin
  select * into actor from public.profiles where id=auth.uid() and role='ADMIN' and status='ACTIVE';
  if actor.id is null then raise exception 'Only school administrators can advance the academic year.' using errcode='42501'; end if;
  if nullif(btrim(target_label),'') is null or length(btrim(target_label))>40 or jsonb_typeof(target_mapping)<>'array' then
    raise exception 'Provide a new academic year and class mappings.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtext(actor.school_id::text));
  select id into old_year from public.school_years where school_id=actor.school_id and is_current for update;
  if old_year is null or exists(select 1 from public.school_years where school_id=actor.school_id and label=btrim(target_label)) then
    raise exception 'The next academic year must have a new label.' using errcode='22023'; end if;
  for row_data in select campus_id,class_name,section,count(*) as student_count from public.students
    where school_id=actor.school_id and status='ACTIVE' and deleted_at is null and archived_at is null
    group by campus_id,class_name,section loop
    if (select count(*) from jsonb_array_elements(target_mapping) m where m->>'campusId'=row_data.campus_id::text
      and lower(btrim(m->>'fromClass'))=lower(btrim(row_data.class_name)) and lower(btrim(m->>'fromSection'))=lower(btrim(row_data.section)))<>1 then
      raise exception 'Provide exactly one progression mapping for every active class and section.' using errcode='22023'; end if;
  end loop;
  update public.school_years set is_current=false where id=old_year;
  insert into public.school_years(school_id,label,is_current) values(actor.school_id,btrim(target_label),true) returning id into next_year;
  for mapping_row in select value from jsonb_array_elements(target_mapping) loop
    if nullif(btrim(mapping_row->>'toClass'),'') is null or nullif(btrim(mapping_row->>'toSection'),'') is null then
      raise exception 'Every destination needs a class and section.' using errcode='22023'; end if;
    update public.students set class_name=btrim(mapping_row->>'toClass'),section=btrim(mapping_row->>'toSection')
    where id in (select placement.student_id from public.student_year_placements placement
      where placement.year_id=old_year and placement.campus_id=(mapping_row->>'campusId')::uuid
        and lower(btrim(placement.class_name))=lower(btrim(mapping_row->>'fromClass'))
        and lower(btrim(placement.section))=lower(btrim(mapping_row->>'fromSection')))
      and school_id=actor.school_id and status='ACTIVE' and deleted_at is null and archived_at is null;
    get diagnostics affected=row_count;
    total:=total+affected;
  end loop;
  update public.schools set academic_year=btrim(target_label) where id=actor.school_id;
  return jsonb_build_object('previousYearId',old_year,'yearId',next_year,'studentsAdvanced',total);
end;
$$;

create function public.school_progression_preview()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only school administrators can prepare progression.' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('campusId',q.campus_id,'className',q.class_name,
    'section',q.section,'count',q.student_count) order by q.campus_id,q.class_name,q.section)
    from (select campus_id,class_name,section,count(*) as student_count from public.students
      where school_id=actor.school_id and status='ACTIVE' and deleted_at is null and archived_at is null
      group by campus_id,class_name,section) q),'[]'::jsonb);
end;
$$;

revoke all on function public.school_year_summary(),public.my_timetable(uuid),
  public.save_timetable_slot(uuid,uuid,text,text,text,uuid,integer,time,time,text),
  public.delete_timetable_slot(uuid),public.advance_school_year(text,jsonb),public.school_progression_preview() from public,anon;
grant execute on function public.school_year_summary(),public.my_timetable(uuid),
  public.save_timetable_slot(uuid,uuid,text,text,text,uuid,integer,time,time,text),
  public.delete_timetable_slot(uuid),public.advance_school_year(text,jsonb),public.school_progression_preview() to authenticated;
commit;

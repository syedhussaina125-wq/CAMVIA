begin;

create table public.school_setup_rules (
  school_id uuid primary key references public.schools(id) on delete cascade,
  teaching_days integer[] not null default array[1,2,3,4,5],
  updated_at timestamptz not null default now()
);
insert into public.school_setup_rules(school_id) select id from public.schools on conflict do nothing;
alter table public.school_setup_rules enable row level security;
revoke all on public.school_setup_rules from public,anon,authenticated;

create table public.school_sections (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  campus_id uuid not null references public.campuses(id), class_name text not null,
  section text not null, active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(school_id,campus_id,class_name,section),
  check(length(btrim(class_name)) between 1 and 60 and length(btrim(section)) between 1 and 60)
);
insert into public.school_sections(school_id,campus_id,class_name,section)
select distinct school_id,campus_id,btrim(class_name),btrim(section) from public.students
where deleted_at is null and nullif(btrim(class_name),'') is not null and nullif(btrim(section),'') is not null
on conflict do nothing;
alter table public.school_sections enable row level security;
revoke all on public.school_sections from public,anon,authenticated;

create table public.school_subjects (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  name text not null, active boolean not null default true,
  created_at timestamptz not null default now(), unique(school_id,name),
  check(length(btrim(name)) between 1 and 100)
);
insert into public.school_subjects(school_id,name)
select s.id,subject.name from public.schools s cross join
  (values ('English'),('Urdu'),('Mathematics'),('Science'),('Computer Science'),('Pakistan Studies'),('Islamiyat'),('General')) subject(name)
on conflict do nothing;
insert into public.school_subjects(school_id,name)
select distinct school_id,btrim(subject_name) from public.teacher_subject_assignments where nullif(btrim(subject_name),'') is not null
on conflict do nothing;
alter table public.school_subjects enable row level security;
revoke all on public.school_subjects from public,anon,authenticated;

create table public.school_periods (
  id uuid primary key default gen_random_uuid(), school_id uuid not null references public.schools(id) on delete cascade,
  period_order integer not null check(period_order between 1 and 30),
  label text not null check(length(btrim(label)) between 1 and 60),
  kind text not null default 'LESSON' check(kind in ('LESSON','BREAK')),
  starts_at time not null, ends_at time not null, check(starts_at<ends_at),
  unique(school_id,period_order)
);
insert into public.school_periods(school_id,period_order,label,kind,starts_at,ends_at)
select s.id,p.period_order,p.label,p.kind,p.starts_at::time,p.ends_at::time from public.schools s cross join (values
  (1,'Period 1','LESSON','08:00','08:45'),(2,'Period 2','LESSON','08:45','09:30'),
  (3,'Period 3','LESSON','09:30','10:15'),(4,'Break','BREAK','10:15','10:45'),
  (5,'Period 4','LESSON','10:45','11:30'),(6,'Period 5','LESSON','11:30','12:15'),
  (7,'Period 6','LESSON','12:15','13:00'),(8,'Period 7','LESSON','13:00','13:45')
) p(period_order,label,kind,starts_at,ends_at) on conflict do nothing;
alter table public.school_periods enable row level security;
revoke all on public.school_periods from public,anon,authenticated;

alter table public.timetable_slots add column published_at timestamptz;

create function public.school_setup_snapshot()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role in ('ADMIN','PRINCIPAL');
  if actor.id is null then raise exception 'School setup is outside your scope.' using errcode='42501'; end if;
  return jsonb_build_object(
    'schoolName',(select name from public.schools where id=actor.school_id),
    'academicYear',(select academic_year from public.schools where id=actor.school_id),
    'activeStudents',(select count(*) from public.students where school_id=actor.school_id and status='ACTIVE' and deleted_at is null and archived_at is null),
    'studentAccounts',(select count(*) from public.student_accounts a join public.students s on s.id=a.student_id where s.school_id=actor.school_id and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null),
    'activeTeachers',(select count(*) from public.profiles where school_id=actor.school_id and role='TEACHER' and status='ACTIVE'),
    'classTeacherAssignments',(select count(*) from public.teacher_class_assignments where school_id=actor.school_id and active),
    'subjectTeacherAssignments',(select count(*) from public.teacher_subject_assignments where school_id=actor.school_id and active),
    'publishedLessons',(select count(*) from public.timetable_slots t join public.school_years y on y.id=t.year_id and y.is_current where t.school_id=actor.school_id and t.published_at is not null),
    'teachingDays',(select teaching_days from public.school_setup_rules where school_id=actor.school_id),
    'campuses',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'status',status) order by name),'[]'::jsonb) from public.campuses where school_id=actor.school_id),
    'sections',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'campusId',campus_id,'className',class_name,'section',section,'active',active) order by class_name,section),'[]'::jsonb) from public.school_sections where school_id=actor.school_id),
    'subjects',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'active',active) order by name),'[]'::jsonb) from public.school_subjects where school_id=actor.school_id),
    'periods',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'order',period_order,'label',label,'kind',kind,'startsAt',starts_at,'endsAt',ends_at) order by period_order),'[]'::jsonb) from public.school_periods where school_id=actor.school_id)
  );
end;
$$;

create function public.save_school_setup_rule(target_days integer[])
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the school admin can change setup.' using errcode='42501'; end if;
  if cardinality(target_days)<1 or cardinality(target_days)>7 or exists(select 1 from unnest(target_days) d where d not between 1 and 7)
    or (select count(distinct d) from unnest(target_days) d)<>cardinality(target_days) then
    raise exception 'Choose unique teaching days from Monday to Sunday.' using errcode='22023'; end if;
  if exists(select 1 from public.timetable_slots t join public.school_years y on y.id=t.year_id and y.is_current
    where t.school_id=actor.school_id and t.published_at is not null and not (t.weekday=any(target_days))) then
    raise exception 'Unpublish lessons on removed teaching days first.' using errcode='22023'; end if;
  insert into public.school_setup_rules(school_id,teaching_days) values(actor.school_id,target_days)
  on conflict(school_id) do update set teaching_days=excluded.teaching_days,updated_at=now();
  return true;
end;
$$;

create function public.save_school_section(target_id uuid,target_campus uuid,target_class text,target_section text,target_active boolean default true)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; result_id uuid; existing public.school_sections%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the school admin can manage sections.' using errcode='42501'; end if;
  if nullif(btrim(target_class),'') is null or length(btrim(target_class))>60 or nullif(btrim(target_section),'') is null or length(btrim(target_section))>60
    or not exists(select 1 from public.campuses where id=target_campus and school_id=actor.school_id and status='ACTIVE') then
    raise exception 'Choose an active campus, class, and section.' using errcode='22023'; end if;
  if target_id is not null then
    select * into existing from public.school_sections where id=target_id and school_id=actor.school_id for update;
    if existing.id is null then raise exception 'Section is outside your school.' using errcode='42501'; end if;
    if (existing.campus_id<>target_campus or lower(btrim(existing.class_name))<>lower(btrim(target_class))
      or lower(btrim(existing.section))<>lower(btrim(target_section)) or not coalesce(target_active,true))
      and (exists(select 1 from public.students s where s.school_id=actor.school_id and s.campus_id=existing.campus_id
        and lower(btrim(s.class_name))=lower(btrim(existing.class_name)) and lower(btrim(s.section))=lower(btrim(existing.section))
        and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null)
      or exists(select 1 from public.timetable_slots t join public.school_years y on y.id=t.year_id and y.is_current
        where t.school_id=actor.school_id and t.campus_id=existing.campus_id and t.published_at is not null
          and lower(btrim(t.class_name))=lower(btrim(existing.class_name)) and lower(btrim(t.section))=lower(btrim(existing.section)))) then
      raise exception 'Move active students and unpublish lessons before changing this section.' using errcode='22023';
    end if;
  end if;
  if target_id is null then
    insert into public.school_sections(school_id,campus_id,class_name,section,active)
    values(actor.school_id,target_campus,btrim(target_class),btrim(target_section),coalesce(target_active,true)) returning id into result_id;
  else
    update public.school_sections set campus_id=target_campus,class_name=btrim(target_class),section=btrim(target_section),active=coalesce(target_active,true)
    where id=target_id and school_id=actor.school_id returning id into result_id;
  end if;
  if result_id is null then raise exception 'Section is outside your school.' using errcode='42501'; end if;
  return result_id;
end;
$$;

create function public.save_school_subject(target_id uuid,target_name text,target_active boolean default true)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; result_id uuid; existing public.school_subjects%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the school admin can manage subjects.' using errcode='42501'; end if;
  if nullif(btrim(target_name),'') is null or length(btrim(target_name))>100 then raise exception 'Enter a valid subject.' using errcode='22023'; end if;
  if target_id is not null then
    select * into existing from public.school_subjects where id=target_id and school_id=actor.school_id for update;
    if existing.id is null then raise exception 'Subject is outside your school.' using errcode='42501'; end if;
    if (lower(btrim(existing.name))<>lower(btrim(target_name)) or not coalesce(target_active,true)) and (
      exists(select 1 from public.teacher_subject_assignments a where a.school_id=actor.school_id and a.active and lower(btrim(a.subject_name))=lower(btrim(existing.name)))
      or exists(select 1 from public.timetable_slots t where t.school_id=actor.school_id and lower(btrim(t.subject_name))=lower(btrim(existing.name)))) then
      raise exception 'Remove active teaching assignments and timetable lessons before changing this subject.' using errcode='22023';
    end if;
  end if;
  if target_id is null then
    insert into public.school_subjects(school_id,name,active) values(actor.school_id,btrim(target_name),coalesce(target_active,true)) returning id into result_id;
  else
    update public.school_subjects set name=btrim(target_name),active=coalesce(target_active,true)
    where id=target_id and school_id=actor.school_id returning id into result_id;
  end if;
  if result_id is null then raise exception 'Subject is outside your school.' using errcode='42501'; end if;
  return result_id;
end;
$$;

create function public.save_school_period(target_id uuid,target_order integer,target_label text,target_kind text,target_start time,target_end time)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; result_id uuid; existing public.school_periods%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the school admin can manage periods.' using errcode='42501'; end if;
  if target_order not between 1 and 30 or nullif(btrim(target_label),'') is null or length(btrim(target_label))>60
    or target_kind not in ('LESSON','BREAK') or target_start is null or target_end is null or target_start>=target_end then
    raise exception 'Enter a valid period and time.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtext(actor.school_id::text||'periods'));
  if target_id is not null then
    select * into existing from public.school_periods where id=target_id and school_id=actor.school_id for update;
    if existing.id is null then raise exception 'Period is outside your school.' using errcode='42501'; end if;
    if (existing.starts_at<>target_start or existing.ends_at<>target_end or target_kind<>'LESSON')
      and exists(select 1 from public.timetable_slots t join public.school_years y on y.id=t.year_id and y.is_current
        where t.school_id=actor.school_id and t.published_at is not null
          and t.starts_at=existing.starts_at and t.ends_at=existing.ends_at) then
      raise exception 'Unpublish lessons using this period before changing its time or type.' using errcode='22023';
    end if;
  end if;
  if exists(select 1 from public.school_periods p where p.school_id=actor.school_id and (target_id is null or p.id<>target_id)
    and p.starts_at<target_end and p.ends_at>target_start) then raise exception 'School periods cannot overlap.' using errcode='23505'; end if;
  if target_id is null then
    insert into public.school_periods(school_id,period_order,label,kind,starts_at,ends_at)
    values(actor.school_id,target_order,btrim(target_label),target_kind,target_start,target_end) returning id into result_id;
  else
    update public.school_periods set period_order=target_order,label=btrim(target_label),kind=target_kind,starts_at=target_start,ends_at=target_end
    where id=target_id and school_id=actor.school_id returning id into result_id;
  end if;
  if result_id is null then raise exception 'Period is outside your school.' using errcode='42501'; end if;
  return result_id;
end;
$$;

create function public.create_school_campus(target_name text,target_code text,target_address text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; result_id uuid;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the school admin can add a campus.' using errcode='42501'; end if;
  if nullif(btrim(target_name),'') is null or nullif(btrim(target_code),'') is null or length(btrim(target_name))>160 or length(btrim(target_code))>30 then
    raise exception 'Enter a valid campus name and code.' using errcode='22023'; end if;
  insert into public.campuses(organization_id,school_id,name,code,address,status)
  values(actor.organization_id,actor.school_id,btrim(target_name),upper(btrim(target_code)),nullif(btrim(target_address),''),'ACTIVE') returning id into result_id;
  return result_id;
end;
$$;

revoke all on function public.school_setup_snapshot(),public.save_school_setup_rule(integer[]),
  public.save_school_section(uuid,uuid,text,text,boolean),public.save_school_subject(uuid,text,boolean),
  public.save_school_period(uuid,integer,text,text,time,time),public.create_school_campus(text,text,text)
  from public,anon;
grant execute on function public.school_setup_snapshot(),public.save_school_setup_rule(integer[]),
  public.save_school_section(uuid,uuid,text,text,boolean),public.save_school_subject(uuid,text,boolean),
  public.save_school_period(uuid,integer,text,text,time,time),public.create_school_campus(text,text,text)
  to authenticated;
commit;

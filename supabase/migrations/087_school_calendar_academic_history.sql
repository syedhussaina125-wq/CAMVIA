begin;

create table public.school_calendar_events (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id) on delete cascade,
  year_id uuid not null references public.school_years(id),
  campus_id uuid references public.campuses(id),
  kind text not null check (kind in ('TERM','HOLIDAY','CLOSURE','EXAM_DAY')),
  title text not null check (length(btrim(title)) between 1 and 120),
  starts_on date not null,
  ends_on date not null,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_on <= ends_on)
);
create index school_calendar_events_range on public.school_calendar_events(school_id,year_id,starts_on,ends_on);
alter table public.school_calendar_events enable row level security;
revoke all on public.school_calendar_events from public,anon,authenticated;

create function public.school_calendar_snapshot(target_year uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; sid uuid; yid uuid;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE';
  sid := actor.school_id;
  if sid is null then
    select s.school_id into sid from public.student_accounts a join public.students s on s.id=a.student_id
    where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null;
  end if;
  if sid is null then raise exception 'Calendar access denied.' using errcode='42501'; end if;
  select id into yid from public.school_years where id=target_year and school_id=sid;
  if target_year is not null and yid is null then raise exception 'Academic year is outside your school.' using errcode='42501'; end if;
  if yid is null then select id into yid from public.school_years where school_id=sid and is_current; end if;
  return jsonb_build_object(
    'years',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label,'current',is_current) order by created_at),'[]'::jsonb) from public.school_years where school_id=sid),
    'yearId',yid,
    'teachingDays',(select teaching_days from public.school_setup_rules where school_id=sid),
    'events',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'campusId',campus_id,'kind',kind,'title',title,'startsOn',starts_on,'endsOn',ends_on) order by starts_on,kind,title),'[]'::jsonb) from public.school_calendar_events where school_id=sid and year_id=yid)
  );
end; $$;

create function public.school_calendar_is_open(target_school uuid,target_campus uuid,target_date date)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(extract(isodow from target_date)::integer = any(r.teaching_days),false)
    and (not exists(select 1 from public.school_calendar_events term where term.school_id=target_school
      and term.kind='TERM' and term.year_id=(select id from public.school_years where school_id=target_school and is_current)
      and (term.campus_id is null or term.campus_id=target_campus))
      or exists(select 1 from public.school_calendar_events term where term.school_id=target_school
      and term.kind='TERM' and term.year_id=(select id from public.school_years where school_id=target_school and is_current)
      and (term.campus_id is null or term.campus_id=target_campus) and target_date between term.starts_on and term.ends_on))
    and not exists(select 1 from public.school_calendar_events e where e.school_id=target_school
      and (e.campus_id is null or e.campus_id=target_campus) and e.kind in ('HOLIDAY','CLOSURE')
      and target_date between e.starts_on and e.ends_on)
  from public.school_setup_rules r where r.school_id=target_school;
$$;

create function public.save_school_calendar_event(target_id uuid,target_year uuid,target_campus uuid,target_kind text,target_title text,target_start date,target_end date)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; result_id uuid;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the owner can edit the calendar.' using errcode='42501'; end if;
  if not exists(select 1 from public.school_years where id=target_year and school_id=actor.school_id) then raise exception 'Invalid academic year.'; end if;
  if target_campus is not null and not exists(select 1 from public.campuses where id=target_campus and school_id=actor.school_id) then raise exception 'Invalid campus.'; end if;
  if target_kind not in ('TERM','HOLIDAY','CLOSURE','EXAM_DAY') or nullif(btrim(target_title),'') is null or length(target_title)>120 or target_start is null or target_end is null or target_end<target_start then raise exception 'Invalid calendar event.'; end if;
  if target_kind='TERM' and exists(select 1 from public.school_calendar_events e where e.school_id=actor.school_id and e.year_id=target_year and e.kind='TERM' and e.id<>coalesce(target_id,'00000000-0000-0000-0000-000000000000'::uuid) and (e.campus_id is null or target_campus is null or e.campus_id=target_campus) and daterange(e.starts_on,e.ends_on,'[]') && daterange(target_start,target_end,'[]')) then raise exception 'Term dates overlap an existing term.'; end if;
  if target_kind in ('HOLIDAY','CLOSURE') and (exists(select 1 from public.attendance_sessions a where a.school_id=actor.school_id and (target_campus is null or a.campus_id=target_campus) and a.attendance_date between target_start and target_end) or exists(select 1 from public.teacher_attendance a join public.profiles p on p.id=a.user_id where a.school_id=actor.school_id and (target_campus is null or p.campus_id=target_campus) and a.attendance_date between target_start and target_end)) then raise exception 'Attendance already exists on these dates. Resolve those records before closing the school.'; end if;
  if target_id is null then
    insert into public.school_calendar_events(school_id,year_id,campus_id,kind,title,starts_on,ends_on,created_by)
    values(actor.school_id,target_year,target_campus,target_kind,btrim(target_title),target_start,target_end,actor.id) returning id into result_id;
  else
    update public.school_calendar_events set year_id=target_year,campus_id=target_campus,kind=target_kind,title=btrim(target_title),starts_on=target_start,ends_on=target_end,updated_at=now()
    where id=target_id and school_id=actor.school_id returning id into result_id;
    if result_id is null then raise exception 'Calendar event not found.' using errcode='42501'; end if;
  end if;
  return result_id;
end; $$;

create function public.remove_school_calendar_event(target_id uuid)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='ADMIN';
  if actor.id is null then raise exception 'Only the owner can edit the calendar.' using errcode='42501'; end if;
  delete from public.school_calendar_events where id=target_id and school_id=actor.school_id;
  return found;
end; $$;

create function public.enforce_school_calendar_attendance()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare campus uuid;
begin
  if tg_table_name='teacher_attendance' then select campus_id into campus from public.profiles where id=new.user_id;
  else campus := new.campus_id; end if;
  if not public.school_calendar_is_open(new.school_id,campus,new.attendance_date) then
    raise exception 'Attendance is closed on this date by the school calendar.';
  end if;
  return new;
end; $$;
create trigger attendance_calendar_check before insert on public.attendance_sessions for each row execute function public.enforce_school_calendar_attendance();
create trigger teacher_attendance_calendar_check before insert on public.teacher_attendance for each row execute function public.enforce_school_calendar_attendance();

create function public.enforce_school_calendar_deadline()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
declare target_day date; school_zone text;
begin
  if tg_table_name='homework_assignments' then
    select coalesce(timezone,'UTC') into school_zone from public.schools where id=new.school_id;
    target_day := (new.due_at at time zone school_zone)::date;
  else target_day := new.exam_date; end if;
  if exists(select 1 from public.school_calendar_events e where e.school_id=new.school_id
    and (e.campus_id is null or e.campus_id=new.campus_id) and e.kind in ('HOLIDAY','CLOSURE')
    and target_day between e.starts_on and e.ends_on) then
    raise exception 'This date is a holiday or closure in the school calendar.';
  end if;
  return new;
end; $$;
create trigger homework_calendar_check before insert or update of due_at on public.homework_assignments for each row execute function public.enforce_school_calendar_deadline();
create trigger assessment_calendar_check before insert or update of exam_date on public.assessments for each row execute function public.enforce_school_calendar_deadline();

create function public.student_academic_history(target_student uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; student public.students%rowtype; own_id uuid;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE';
  select a.student_id into own_id from public.student_accounts a join public.students s on s.id=a.student_id
    where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null;
  if target_student is null then target_student := own_id; end if;
  select * into student from public.students where id=target_student and deleted_at is null;
  if student.id is null or not (target_student=own_id or (actor.id is not null and actor.school_id=student.school_id and
    (actor.role in ('ADMIN','PRINCIPAL') or actor.role='TEACHER' and exists(
      select 1 from public.teacher_class_assignments a where a.user_id=actor.id and a.active and a.campus_id=student.campus_id and lower(btrim(a.class_name))=lower(btrim(student.class_name)) and lower(btrim(a.section))=lower(btrim(student.section)))))) then
    raise exception 'Academic history access denied.' using errcode='42501';
  end if;
  return jsonb_build_object(
    'studentId',student.student_code,'name',concat_ws(' ',student.first_name,student.last_name),
    'school',(select name from public.schools where id=student.school_id),
    'placements',(select coalesce(jsonb_agg(jsonb_build_object('yearId',y.id,'year',y.label,'className',p.class_name,'section',p.section,'campus',(select name from public.campuses where id=p.campus_id),'recordedAt',p.recorded_at) order by y.created_at),'[]'::jsonb)
      from public.student_year_placements p join public.school_years y on y.id=p.year_id where p.student_id=student.id),
    'results',(select coalesce(jsonb_agg(jsonb_build_object('yearId',y.id,'year',y.label,'term',coalesce(nullif(btrim(e.term),''),'General'),'subject',e.subject_name,'assessment',e.title,'date',e.exam_date,'score',m.score,'maximum',e.maximum_score,'absent',m.absent) order by y.created_at,e.exam_date,e.subject_name),'[]'::jsonb)
      from public.assessments e join public.school_years y on y.id=e.year_id
      join public.student_year_placements p on p.year_id=e.year_id and p.student_id=student.id and p.campus_id=e.campus_id and lower(btrim(p.class_name))=lower(btrim(e.class_name)) and lower(btrim(p.section))=lower(btrim(e.section))
      join public.assessment_marks m on m.assessment_id=e.id and m.student_id=student.id
      where e.school_id=student.school_id and e.published_at is not null)
  );
end; $$;

revoke all on function public.school_calendar_snapshot(uuid),public.school_calendar_is_open(uuid,uuid,date),public.save_school_calendar_event(uuid,uuid,uuid,text,text,date,date),public.remove_school_calendar_event(uuid) from public,anon;
grant execute on function public.school_calendar_snapshot(uuid),public.save_school_calendar_event(uuid,uuid,uuid,text,text,date,date),public.remove_school_calendar_event(uuid) to authenticated;
revoke all on function public.student_academic_history(uuid) from public,anon;
grant execute on function public.student_academic_history(uuid) to authenticated;
commit;

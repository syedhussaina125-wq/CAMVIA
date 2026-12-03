begin;
create table public.teacher_attendance(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  attendance_date date not null,
  status text not null check(status in ('PRESENT','ABSENT','LEAVE')),
  source text not null check(source in ('QR','MANUAL')),
  recorded_at timestamptz not null default now(),
  recorded_by uuid not null references public.profiles(id),
  notes text not null default '' check(length(notes)<=1000),
  unique(user_id,attendance_date)
);
create index teacher_attendance_school_date_idx on public.teacher_attendance(school_id,attendance_date desc);
alter table public.teacher_attendance enable row level security;
revoke all on public.teacher_attendance from public,anon,authenticated;

create function public.scan_teacher_attendance(target_token uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; teacher public.profiles%rowtype; card public.teacher_card_tokens%rowtype; day date; previous_status text;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role in ('ADMIN','PRINCIPAL');
  if actor.id is null then raise exception 'Only school leaders can scan teacher attendance.' using errcode='42501'; end if;
  select * into card from public.teacher_card_tokens where token=target_token;
  if card.token is null then return jsonb_build_object('status','invalid'); end if;
  select * into teacher from public.profiles where id=card.user_id and school_id=actor.school_id and role='TEACHER';
  if teacher.id is null then return jsonb_build_object('status','outside_school'); end if;
  if card.revoked_at is not null then return jsonb_build_object('status','replaced'); end if;
  if teacher.status<>'ACTIVE' then return jsonb_build_object('status','inactive'); end if;
  select (now() at time zone coalesce(nullif(s.timezone,''),'Asia/Karachi'))::date into day from public.schools s where s.id=actor.school_id;
  perform 1 from public.profiles where id=teacher.id for update;
  select a.status into previous_status from public.teacher_attendance a where a.user_id=teacher.id and a.attendance_date=day;
  if previous_status is not null then return jsonb_build_object('status','already_recorded','teacherName',teacher.full_name,'recordedStatus',previous_status,'date',day); end if;
  insert into public.teacher_attendance(user_id,school_id,attendance_date,status,source,recorded_by)
  values(teacher.id,actor.school_id,day,'PRESENT','QR',actor.id);
  return jsonb_build_object('status','recorded','teacherName',teacher.full_name,'date',day);
end;
$$;

create function public.record_teacher_attendance(target_user uuid,target_date date,target_status text,target_notes text default '')
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; day date;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role in ('ADMIN','PRINCIPAL');
  if actor.id is null or not exists(select 1 from public.profiles p where p.id=target_user and p.school_id=actor.school_id and p.role='TEACHER' and p.status='ACTIVE') then
    raise exception 'Teacher is outside your school.' using errcode='42501';
  end if;
  select (now() at time zone coalesce(nullif(s.timezone,''),'Asia/Karachi'))::date into day from public.schools s where s.id=actor.school_id;
  if target_date is null or target_date>day or target_date<day-31 or target_status not in ('PRESENT','ABSENT','LEAVE') or length(coalesce(target_notes,''))>1000 then
    raise exception 'Select a valid date, status, and note.' using errcode='22023';
  end if;
  insert into public.teacher_attendance(user_id,school_id,attendance_date,status,source,recorded_by,notes)
  values(target_user,actor.school_id,target_date,target_status,'MANUAL',actor.id,coalesce(target_notes,''))
  on conflict(user_id,attendance_date) do update set status=excluded.status,source='MANUAL',recorded_by=excluded.recorded_by,recorded_at=now(),notes=excluded.notes;
  return true;
end;
$$;

create function public.teacher_attendance_roster(target_date date default null)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select case when exists(select 1 from public.profiles actor where actor.id=auth.uid() and actor.status='ACTIVE' and actor.role in ('ADMIN','PRINCIPAL'))
    then coalesce((
      select jsonb_agg(jsonb_build_object('userId',p.id,'name',p.full_name,'staffCode',c.staff_code,'campus',campus.name,
        'status',a.status,'source',a.source,'recordedAt',a.recorded_at,'notes',a.notes) order by p.full_name)
      from public.profiles p join public.profiles actor on actor.id=auth.uid() and actor.school_id=p.school_id and actor.status='ACTIVE' and actor.role in ('ADMIN','PRINCIPAL')
      join public.teacher_id_cards c on c.user_id=p.id
      left join public.campuses campus on campus.id=p.campus_id
      left join public.teacher_attendance a on a.user_id=p.id and a.attendance_date=coalesce(target_date,(now() at time zone coalesce((select nullif(s.timezone,'') from public.schools s where s.id=p.school_id),'Asia/Karachi'))::date)
      where p.role='TEACHER' and p.status='ACTIVE'
    ),'[]'::jsonb) end;
$$;

create function public.my_teacher_attendance()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select case when exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='TEACHER' and p.status='ACTIVE')
    then coalesce((select jsonb_agg(jsonb_build_object('date',a.attendance_date,'status',a.status,'source',a.source,'recordedAt',a.recorded_at) order by a.attendance_date desc)
      from public.teacher_attendance a where a.user_id=auth.uid() and a.attendance_date>=current_date-interval '90 days'),'[]'::jsonb) end;
$$;

revoke all on function public.scan_teacher_attendance(uuid),public.record_teacher_attendance(uuid,date,text,text),public.teacher_attendance_roster(date),public.my_teacher_attendance() from public,anon;
grant execute on function public.scan_teacher_attendance(uuid),public.record_teacher_attendance(uuid,date,text,text),public.teacher_attendance_roster(date),public.my_teacher_attendance() to authenticated;
commit;

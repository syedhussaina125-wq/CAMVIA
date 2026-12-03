begin;
create table public.school_notices (
 id uuid primary key default gen_random_uuid(),
 school_id uuid not null references public.schools(id),
 author_id uuid not null references auth.users(id),
 kind text not null check(kind in ('ANNOUNCEMENT','COMPLAINT')),
 audience text not null check(audience in ('SCHOOL','FACULTY','CLASS','ACCOUNT','PRINCIPAL','CLASS_TEACHER')),
 campus_id uuid references public.campuses(id),
 class_name text,
 section text,
 recipient_id uuid references auth.users(id),
 title text not null check(length(btrim(title)) between 1 and 160),
 body text not null check(length(btrim(body)) between 1 and 4000),
 created_at timestamptz not null default now()
);
create index school_notices_school_time on public.school_notices(school_id, created_at desc);
alter table public.school_notices enable row level security;
revoke all on public.school_notices from public, anon, authenticated;

create function public.my_school_notices()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'kind',n.kind,'audience',n.audience,'title',n.title,'body',n.body,'createdAt',n.created_at,'author',coalesce(p.full_name, st.first_name || ' ' || st.last_name)) order by n.created_at desc),'[]'::jsonb)
 from public.school_notices n
 left join public.profiles p on p.id=n.author_id
 left join public.student_accounts sa on sa.user_id=n.author_id
 left join public.students st on st.id=sa.student_id
 where n.created_at > now()-interval '1 year' and (
  n.author_id=auth.uid()
  or exists(select 1 from public.profiles me where me.id=auth.uid() and me.status='ACTIVE' and me.school_id=n.school_id
   and (n.recipient_id=me.id
    or (n.audience='SCHOOL' and n.kind='ANNOUNCEMENT')
    or (n.audience='FACULTY' and n.kind='ANNOUNCEMENT')
    or (n.audience='PRINCIPAL' and me.role='PRINCIPAL')
    or (n.audience='CLASS' and me.role='TEACHER' and exists(select 1 from public.teacher_class_assignments a where a.user_id=me.id and a.active and a.campus_id=n.campus_id and a.class_name=n.class_name and a.section=n.section))
    or (n.audience='CLASS_TEACHER' and me.role='TEACHER' and exists(select 1 from public.teacher_class_assignments a where a.user_id=me.id and a.active and a.campus_id=n.campus_id and a.class_name=n.class_name and a.section=n.section))
   ))
  or exists(select 1 from public.student_accounts mine join public.students s on s.id=mine.student_id where mine.user_id=auth.uid() and s.status='ACTIVE' and s.school_id=n.school_id and n.kind='ANNOUNCEMENT'
   and (n.audience='SCHOOL' or (n.audience='ACCOUNT' and n.recipient_id=mine.user_id) or (n.audience='CLASS' and n.campus_id=s.campus_id and n.class_name=s.class_name and n.section=s.section)))
 );
$$;

create function public.send_school_notice(target_kind text,target_audience text,target_title text,target_body text,target_campus uuid default null,target_class text default null,target_section text default null,target_recipient uuid default null)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; student public.students%rowtype; notice_id uuid;
begin
 select * into actor from public.profiles where id=auth.uid() and status='ACTIVE';
 if actor.id is null then
  select s.* into student from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null;
 end if;
 if actor.id is null and student.id is null then raise exception 'Account unavailable' using errcode='42501'; end if;
 if length(btrim(coalesce(target_title,''))) not between 1 and 160 or length(btrim(coalesce(target_body,''))) not between 1 and 4000 then raise exception 'Title or message length is invalid'; end if;
 if target_kind='COMPLAINT' then
  if actor.role='TEACHER' and target_audience='PRINCIPAL' and exists(select 1 from public.profiles p where p.school_id=actor.school_id and p.status='ACTIVE' and p.role='PRINCIPAL') then null;
  elsif student.id is not null and target_audience='CLASS_TEACHER' then
   target_campus:=student.campus_id; target_class:=student.class_name; target_section:=student.section;
   if not exists(select 1 from public.teacher_class_assignments a join public.profiles p on p.id=a.user_id and p.status='ACTIVE' where a.school_id=student.school_id and a.campus_id=student.campus_id and a.class_name=student.class_name and a.section=student.section and a.active) then raise exception 'No class teacher is assigned' using errcode='42501'; end if;
  else raise exception 'Complaint recipient is unavailable' using errcode='42501'; end if;
 elsif target_kind='ANNOUNCEMENT' then
  if actor.role in ('ADMIN','PRINCIPAL') then
   if target_audience not in ('SCHOOL','FACULTY','CLASS','ACCOUNT') then raise exception 'Audience unavailable' using errcode='42501'; end if;
  elsif actor.role='TEACHER' and target_audience='CLASS' and exists(select 1 from public.teacher_class_assignments a where a.user_id=actor.id and a.active and a.school_id=actor.school_id and a.campus_id=target_campus and a.class_name=target_class and a.section=target_section) then null;
  else raise exception 'Audience unavailable' using errcode='42501'; end if;
  if target_audience='CLASS' and (target_campus is null or target_class is null or target_section is null) then raise exception 'Class is required' using errcode='42501'; end if;
  if target_audience='ACCOUNT' and target_recipient is null then raise exception 'Recipient is required' using errcode='42501'; end if;
  if target_audience='CLASS' and not exists(select 1 from public.students s where s.school_id=actor.school_id and s.campus_id=target_campus and s.class_name=target_class and s.section=target_section) then raise exception 'Class unavailable' using errcode='42501'; end if;
  if target_audience='ACCOUNT' and not exists(select 1 from public.profiles p where p.id=target_recipient and p.school_id=actor.school_id and p.status='ACTIVE' union select 1 from public.student_accounts sa join public.students s on s.id=sa.student_id where sa.user_id=target_recipient and s.school_id=actor.school_id and s.status='ACTIVE') then raise exception 'Recipient unavailable' using errcode='42501'; end if;
 else raise exception 'Notice type unavailable' using errcode='42501'; end if;
 insert into public.school_notices(school_id,author_id,kind,audience,campus_id,class_name,section,recipient_id,title,body)
 values(coalesce(actor.school_id,student.school_id),auth.uid(),target_kind,target_audience,target_campus,target_class,target_section,target_recipient,btrim(target_title),btrim(target_body)) returning id into notice_id;
 return notice_id;
end;
$$;
revoke all on function public.my_school_notices(), public.send_school_notice(text,text,text,text,uuid,text,text,uuid) from public,anon;
grant execute on function public.my_school_notices(), public.send_school_notice(text,text,text,text,uuid,text,text,uuid) to authenticated;
commit;

begin;

create table public.homework_assignments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools(id),
  campus_id uuid not null references public.campuses(id),
  class_name text not null,
  section text not null,
  subject_name text not null,
  title text not null check (length(btrim(title)) between 1 and 160),
  instructions text not null default '' check (length(instructions) <= 10000),
  due_at timestamptz not null,
  attachment_path text,
  author_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);
create index homework_assignments_class_idx on public.homework_assignments(school_id,campus_id,class_name,section,due_at desc) where archived_at is null;
alter table public.homework_assignments enable row level security;
revoke all on public.homework_assignments from public,anon,authenticated;

create table public.homework_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.homework_assignments(id) on delete cascade,
  student_id uuid not null references public.students(id),
  response_text text not null default '' check (length(response_text) <= 10000),
  attachment_path text,
  submitted_at timestamptz not null default now(),
  feedback text not null default '' check (length(feedback) <= 5000),
  score integer check (score between 0 and 100),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  unique (assignment_id,student_id)
);
create index homework_submissions_student_idx on public.homework_submissions(student_id,submitted_at desc);
alter table public.homework_submissions enable row level security;
revoke all on public.homework_submissions from public,anon,authenticated;

create function public.homework_teacher_can_access(target_campus uuid,target_class text,target_section text,target_subject text)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select exists(
    select 1 from public.profiles p
    where p.id=auth.uid() and p.status='ACTIVE' and p.role='TEACHER'
      and (
        exists(select 1 from public.teacher_class_assignments a where a.user_id=p.id and a.active and a.school_id=p.school_id and a.campus_id=target_campus and lower(btrim(a.class_name))=lower(btrim(target_class)) and lower(btrim(a.section))=lower(btrim(target_section)))
        or exists(select 1 from public.teacher_subject_assignments a where a.user_id=p.id and a.active and a.school_id=p.school_id and a.campus_id=target_campus and lower(btrim(a.class_name))=lower(btrim(target_class)) and lower(btrim(a.section))=lower(btrim(target_section)) and lower(btrim(a.subject_name))=lower(btrim(target_subject)))
      )
  );
$$;
revoke all on function public.homework_teacher_can_access(uuid,text,text,text) from public,anon;
grant execute on function public.homework_teacher_can_access(uuid,text,text,text) to authenticated;

create function public.create_homework(target_campus uuid,target_class text,target_section text,target_subject text,target_title text,target_instructions text,target_due timestamptz)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype; new_id uuid;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role='TEACHER';
  if not found or not public.homework_teacher_can_access(target_campus,target_class,target_section,target_subject) then
    raise exception 'This class and subject are not assigned to you.' using errcode='42501';
  end if;
  if target_due <= now() or nullif(btrim(target_title),'') is null or nullif(btrim(target_subject),'') is null
    or length(btrim(target_title))>160 or length(coalesce(target_instructions,''))>10000 then
    raise exception 'Enter a title, subject, and future due date.' using errcode='22023';
  end if;
  if not exists(select 1 from public.campuses c where c.id=target_campus and c.school_id=actor.school_id and c.status='ACTIVE') then
    raise exception 'Campus is outside your school.' using errcode='42501';
  end if;
  insert into public.homework_assignments(school_id,campus_id,class_name,section,subject_name,title,instructions,due_at,author_id)
  values(actor.school_id,target_campus,btrim(target_class),btrim(target_section),btrim(target_subject),btrim(target_title),coalesce(target_instructions,''),target_due,actor.id)
  returning id into new_id;
  return new_id;
end;
$$;

create function public.my_homework()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',h.id,'campusId',h.campus_id,'className',h.class_name,'section',h.section,
    'subject',h.subject_name,'title',h.title,'instructions',h.instructions,
    'dueAt',h.due_at,'attachmentPath',h.attachment_path,'authorId',h.author_id,'createdAt',h.created_at,
    'submissionCount',(select count(*) from public.homework_submissions sub where sub.assignment_id=h.id),
    'studentCount',(select count(*) from public.students s where s.school_id=h.school_id and s.campus_id=h.campus_id and lower(btrim(s.class_name))=lower(btrim(h.class_name)) and lower(btrim(s.section))=lower(btrim(h.section)) and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null),
    'mySubmission',(select jsonb_build_object('id',sub.id,'responseText',sub.response_text,'attachmentPath',sub.attachment_path,'submittedAt',sub.submitted_at,'feedback',sub.feedback,'score',sub.score,'reviewedAt',sub.reviewed_at)
      from public.homework_submissions sub join public.student_accounts a on a.student_id=sub.student_id where sub.assignment_id=h.id and a.user_id=auth.uid())
  ) order by h.due_at desc),'[]'::jsonb)
  from public.homework_assignments h
  where h.archived_at is null and (
    exists(select 1 from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null and s.school_id=h.school_id and s.campus_id=h.campus_id and lower(btrim(s.class_name))=lower(btrim(h.class_name)) and lower(btrim(s.section))=lower(btrim(h.section)))
    or exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=h.school_id and (p.role in ('ADMIN','PRINCIPAL') or (p.role='TEACHER' and public.homework_teacher_can_access(h.campus_id,h.class_name,h.section,h.subject_name))))
  );
$$;

create function public.submit_homework(target_assignment uuid,target_response text,target_attachment text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare student public.students%rowtype; assignment public.homework_assignments%rowtype; result_id uuid;
begin
  select s.* into student from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null;
  select * into assignment from public.homework_assignments where id=target_assignment and archived_at is null;
  if student.id is null or assignment.id is null or student.school_id<>assignment.school_id or student.campus_id<>assignment.campus_id
    or lower(btrim(student.class_name))<>lower(btrim(assignment.class_name)) or lower(btrim(student.section))<>lower(btrim(assignment.section)) then
    raise exception 'Homework is outside your class.' using errcode='42501';
  end if;
  if length(coalesce(target_response,''))>10000 or (nullif(btrim(coalesce(target_response,'')),'') is null and target_attachment is null) then
    raise exception 'Add a written response or a file.' using errcode='22023';
  end if;
  if target_attachment is not null and target_attachment !~ ('^submissions/'||target_assignment::text||'/'||auth.uid()::text||'/[^/]+$') then
    raise exception 'Invalid submission file.' using errcode='42501';
  end if;
  insert into public.homework_submissions(assignment_id,student_id,response_text,attachment_path)
  values(target_assignment,student.id,coalesce(target_response,''),target_attachment)
  on conflict(assignment_id,student_id) do update set response_text=excluded.response_text,attachment_path=excluded.attachment_path,submitted_at=now(),feedback='',score=null,reviewed_at=null,reviewed_by=null
  returning id into result_id;
  return result_id;
end;
$$;

create function public.homework_submissions_for(target_assignment uuid)
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select case when exists(
    select 1 from public.homework_assignments h join public.profiles p on p.id=auth.uid() and p.status='ACTIVE' and p.school_id=h.school_id
    where h.id=target_assignment and (p.role in ('ADMIN','PRINCIPAL') or (p.role='TEACHER' and (h.author_id=p.id or exists(select 1 from public.teacher_class_assignments a where a.user_id=p.id and a.active and a.campus_id=h.campus_id and lower(btrim(a.class_name))=lower(btrim(h.class_name)) and lower(btrim(a.section))=lower(btrim(h.section))))))
  ) then coalesce((
    select jsonb_agg(jsonb_build_object('studentId',s.id,'studentName',s.first_name||' '||s.last_name,'studentCode',s.student_code,
      'responseText',sub.response_text,'attachmentPath',sub.attachment_path,'submittedAt',sub.submitted_at,'feedback',sub.feedback,'score',sub.score,'reviewedAt',sub.reviewed_at)
      order by s.first_name,s.last_name)
    from public.homework_assignments h join public.students s on s.school_id=h.school_id and s.campus_id=h.campus_id and lower(btrim(s.class_name))=lower(btrim(h.class_name)) and lower(btrim(s.section))=lower(btrim(h.section)) and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
    left join public.homework_submissions sub on sub.assignment_id=h.id and sub.student_id=s.id where h.id=target_assignment
  ),'[]'::jsonb) end;
$$;

create function public.review_homework(target_assignment uuid,target_student uuid,target_feedback text,target_score integer default null)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if not exists(select 1 from public.homework_assignments h join public.profiles p on p.id=auth.uid() and p.status='ACTIVE' and p.role='TEACHER' where h.id=target_assignment and h.author_id=p.id and h.archived_at is null) then
    raise exception 'Only the assigning teacher can review this homework.' using errcode='42501';
  end if;
  if length(coalesce(target_feedback,''))>5000 or (target_score is not null and target_score not between 0 and 100) then
    raise exception 'Review is invalid.' using errcode='22023';
  end if;
  update public.homework_submissions set feedback=coalesce(target_feedback,''),score=target_score,reviewed_at=now(),reviewed_by=auth.uid()
    where assignment_id=target_assignment and student_id=target_student;
  if not found then raise exception 'No submission found.' using errcode='22023'; end if;
  return true;
end;
$$;

create function public.attach_homework_file(target_assignment uuid,target_path text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if target_path !~ ('^assignments/'||target_assignment::text||'/'||auth.uid()::text||'/[^/]+$')
    or not exists(select 1 from public.homework_assignments h where h.id=target_assignment and h.author_id=auth.uid() and h.archived_at is null) then
    raise exception 'File is outside your homework.' using errcode='42501';
  end if;
  update public.homework_assignments set attachment_path=target_path where id=target_assignment;
  return true;
end;
$$;

create function public.homework_file_access(target_path text,target_write boolean)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select case
    when target_path ~ '^assignments/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$' then exists(
      select 1 from public.homework_assignments h where h.id=split_part(target_path,'/',2)::uuid
      and (case when target_write then h.author_id=auth.uid() and split_part(target_path,'/',3)=auth.uid()::text
        else h.attachment_path=target_path and (
          h.author_id=auth.uid()
          or exists(select 1 from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.school_id=h.school_id and s.campus_id=h.campus_id and lower(btrim(s.class_name))=lower(btrim(h.class_name)) and lower(btrim(s.section))=lower(btrim(h.section)))
          or exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=h.school_id and p.role in ('ADMIN','PRINCIPAL'))
        ) end))
    when target_path ~ '^submissions/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$' then exists(
      select 1 from public.homework_assignments h where h.id=split_part(target_path,'/',2)::uuid
      and (case when target_write then split_part(target_path,'/',3)=auth.uid()::text and exists(
        select 1 from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.school_id=h.school_id and s.campus_id=h.campus_id and lower(btrim(s.class_name))=lower(btrim(h.class_name)) and lower(btrim(s.section))=lower(btrim(h.section)))
      else exists(select 1 from public.homework_submissions sub where sub.assignment_id=h.id and sub.attachment_path=target_path and (
        exists(select 1 from public.student_accounts a where a.student_id=sub.student_id and a.user_id=auth.uid())
        or exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=h.school_id and (p.role in ('ADMIN','PRINCIPAL') or h.author_id=p.id or exists(select 1 from public.teacher_class_assignments t where t.user_id=p.id and t.active and t.campus_id=h.campus_id and lower(btrim(t.class_name))=lower(btrim(h.class_name)) and lower(btrim(t.section))=lower(btrim(h.section)))))))
      end))
    else false end;
$$;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('homework-files','homework-files',false,10485760,array['application/pdf','image/png','image/jpeg','image/webp','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict(id) do nothing;
create policy homework_files_insert on storage.objects for insert to authenticated
  with check(bucket_id='homework-files' and public.homework_file_access(name,true));
create policy homework_files_select on storage.objects for select to authenticated
  using(bucket_id='homework-files' and public.homework_file_access(name,false));

revoke all on function public.create_homework(uuid,text,text,text,text,text,timestamptz),public.my_homework(),public.submit_homework(uuid,text,text),public.homework_submissions_for(uuid),public.review_homework(uuid,uuid,text,integer),public.attach_homework_file(uuid,text),public.homework_file_access(text,boolean) from public,anon;
grant execute on function public.create_homework(uuid,text,text,text,text,text,timestamptz),public.my_homework(),public.submit_homework(uuid,text,text),public.homework_submissions_for(uuid),public.review_homework(uuid,uuid,text,integer),public.attach_homework_file(uuid,text),public.homework_file_access(text,boolean) to authenticated;
commit;

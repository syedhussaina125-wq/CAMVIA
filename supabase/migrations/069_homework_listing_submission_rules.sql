begin;
create or replace function public.my_homework()
returns jsonb language sql stable security definer set search_path=pg_catalog as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',h.id,'campusId',h.campus_id,'className',h.class_name,'section',h.section,
    'subject',h.subject_name,'title',h.title,'instructions',h.instructions,
    'dueAt',h.due_at,'allowLate',h.allow_late,'archivedAt',h.archived_at,'updatedAt',h.updated_at,'attachmentPath',h.attachment_path,'authorId',h.author_id,'createdAt',h.created_at,
    'submissionCount',(select count(*) from public.homework_submissions sub where sub.assignment_id=h.id),
    'studentCount',(select count(*) from public.students s where s.school_id=h.school_id and s.campus_id=h.campus_id and lower(btrim(s.class_name))=lower(btrim(h.class_name)) and lower(btrim(s.section))=lower(btrim(h.section)) and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null),
    'mySubmission',(select jsonb_build_object('id',sub.id,'responseText',sub.response_text,'attachmentPath',sub.attachment_path,'submittedAt',sub.submitted_at,'feedback',sub.feedback,'score',sub.score,'reviewedAt',sub.reviewed_at)
      from public.homework_submissions sub join public.student_accounts a on a.student_id=sub.student_id where sub.assignment_id=h.id and a.user_id=auth.uid())
  ) order by h.due_at desc),'[]'::jsonb)
  from public.homework_assignments h
  where (h.archived_at is null or exists(select 1 from public.profiles staff where staff.id=auth.uid() and staff.status='ACTIVE' and staff.school_id=h.school_id and staff.role in ('ADMIN','PRINCIPAL','TEACHER'))) and (
    exists(select 1 from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null and s.school_id=h.school_id and s.campus_id=h.campus_id and lower(btrim(s.class_name))=lower(btrim(h.class_name)) and lower(btrim(s.section))=lower(btrim(h.section)))
    or exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=h.school_id and (p.role in ('ADMIN','PRINCIPAL') or (p.role='TEACHER' and (h.author_id=p.id or public.homework_teacher_can_access(h.campus_id,h.class_name,h.section,h.subject_name)))))
  );
$$;

create or replace function public.submit_homework(target_assignment uuid,target_response text,target_attachment text default null)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare student public.students%rowtype; assignment public.homework_assignments%rowtype; result_id uuid;
begin
  select s.* into student from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null;
  select * into assignment from public.homework_assignments where id=target_assignment and archived_at is null;
  if student.id is null or assignment.id is null or student.school_id<>assignment.school_id or student.campus_id<>assignment.campus_id
    or lower(btrim(student.class_name))<>lower(btrim(assignment.class_name)) or lower(btrim(student.section))<>lower(btrim(assignment.section)) then
    raise exception 'Homework is outside your class.' using errcode='42501';
  end if;
  if assignment.due_at<now() and not assignment.allow_late then
    raise exception 'This homework is closed for submissions.' using errcode='22023';
  end if;
  if exists(select 1 from public.homework_submissions sub where sub.assignment_id=target_assignment and sub.student_id=student.id and sub.reviewed_at is not null) then
    raise exception 'A reviewed submission cannot be changed.' using errcode='22023';
  end if;
  if length(coalesce(target_response,''))>10000 or (nullif(btrim(coalesce(target_response,'')),'') is null and target_attachment is null) then
    raise exception 'Add a written response or a file.' using errcode='22023';
  end if;
  if target_attachment is not null and target_attachment !~ ('^submissions/'||target_assignment::text||'/'||auth.uid()::text||'/[^/]+$') then
    raise exception 'Invalid submission file.' using errcode='42501';
  end if;
  if target_attachment is not null and not exists(select 1 from storage.objects o where o.bucket_id='homework-files' and o.name=target_attachment) then
    raise exception 'Submission file was not uploaded.' using errcode='22023';
  end if;
  insert into public.homework_submissions(assignment_id,student_id,response_text,attachment_path)
  values(target_assignment,student.id,coalesce(target_response,''),target_attachment)
  on conflict(assignment_id,student_id) do update set response_text=excluded.response_text,attachment_path=excluded.attachment_path,submitted_at=now(),feedback='',score=null,reviewed_at=null,reviewed_by=null where public.homework_submissions.reviewed_at is null
  returning id into result_id;
  if result_id is null then raise exception 'A reviewed submission cannot be changed.' using errcode='22023'; end if;
  return result_id;
end;
$$;
commit;

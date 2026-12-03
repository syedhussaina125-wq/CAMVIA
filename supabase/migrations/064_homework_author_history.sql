begin;
create or replace function public.my_homework()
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
    or exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=h.school_id and (p.role in ('ADMIN','PRINCIPAL') or (p.role='TEACHER' and (h.author_id=p.id or public.homework_teacher_can_access(h.campus_id,h.class_name,h.section,h.subject_name)))))
  );
$$;
commit;

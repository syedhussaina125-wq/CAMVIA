begin;
create or replace function public.attach_homework_file(target_assignment uuid,target_path text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if target_path !~ ('^assignments/'||target_assignment::text||'/'||auth.uid()::text||'/[^/]+$')
    or not exists(select 1 from public.homework_assignments h where h.id=target_assignment and h.author_id=auth.uid() and h.archived_at is null) then
    raise exception 'File is outside your homework.' using errcode='42501';
  end if;
  if not exists(select 1 from storage.objects o where o.bucket_id='homework-files' and o.name=target_path) then
    raise exception 'Assignment file was not uploaded.' using errcode='22023';
  end if;
  update public.homework_assignments set attachment_path=target_path where id=target_assignment;
  return true;
end;
$$;

create or replace function public.homework_file_access(target_path text,target_write boolean)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select case
    when target_path ~ '^assignments/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$' then exists(
      select 1 from public.homework_assignments h where h.id=split_part(target_path,'/',2)::uuid
      and (case when target_write then h.archived_at is null and h.author_id=auth.uid() and split_part(target_path,'/',3)=auth.uid()::text
        else (h.attachment_path=target_path or split_part(target_path,'/',3)=auth.uid()::text) and (
          h.author_id=auth.uid()
          or public.homework_teacher_can_access(h.campus_id,h.class_name,h.section,h.subject_name)
          or exists(select 1 from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.school_id=h.school_id and s.campus_id=h.campus_id and lower(btrim(s.class_name))=lower(btrim(h.class_name)) and lower(btrim(s.section))=lower(btrim(h.section)))
          or exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=h.school_id and p.role in ('ADMIN','PRINCIPAL'))
        ) end))
    when target_path ~ '^submissions/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$' then exists(
      select 1 from public.homework_assignments h where h.id=split_part(target_path,'/',2)::uuid
      and (case when target_write then h.archived_at is null and (h.allow_late or h.due_at>=now()) and split_part(target_path,'/',3)=auth.uid()::text and not exists(select 1 from public.homework_submissions reviewed join public.student_accounts account on account.student_id=reviewed.student_id where reviewed.assignment_id=h.id and account.user_id=auth.uid() and reviewed.reviewed_at is not null) and exists(
        select 1 from public.student_accounts a join public.students s on s.id=a.student_id where a.user_id=auth.uid() and s.school_id=h.school_id and s.campus_id=h.campus_id and lower(btrim(s.class_name))=lower(btrim(h.class_name)) and lower(btrim(s.section))=lower(btrim(h.section)))
      else (split_part(target_path,'/',3)=auth.uid()::text or exists(select 1 from public.homework_submissions sub where sub.assignment_id=h.id and sub.attachment_path=target_path and (
        exists(select 1 from public.student_accounts a where a.student_id=sub.student_id and a.user_id=auth.uid())
        or exists(select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=h.school_id and (p.role in ('ADMIN','PRINCIPAL') or h.author_id=p.id or exists(select 1 from public.teacher_class_assignments t where t.user_id=p.id and t.active and t.campus_id=h.campus_id and lower(btrim(t.class_name))=lower(btrim(h.class_name)) and lower(btrim(t.section))=lower(btrim(h.section))))))))
      end))
    else false end;
$$;

create policy homework_files_delete on storage.objects for delete to authenticated
 using(bucket_id='homework-files' and split_part(name,'/',3)=auth.uid()::text
   and not exists(select 1 from public.homework_assignments h where h.attachment_path=name)
   and not exists(select 1 from public.homework_submissions s where s.attachment_path=name));
commit;

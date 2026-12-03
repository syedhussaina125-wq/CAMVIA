begin;
create function public.list_missing_student_accounts(target_after uuid default null, target_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare actor public.profiles%rowtype;
begin
  select * into actor from public.profiles where id=auth.uid() and status='ACTIVE' and role in ('ADMIN','PRINCIPAL');
  if actor.id is null then raise exception 'Only school leadership can provision missing student accounts.' using errcode='42501'; end if;
  if target_limit < 1 or target_limit > 50 then raise exception 'Invalid batch size.' using errcode='22023'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('studentId',q.id,'studentCode',q.student_code,'name',q.first_name||' '||q.last_name,'className',q.class_name,'section',q.section) order by q.id)
    from (
      select s.id,s.student_code,s.first_name,s.last_name,s.class_name,s.section
      from public.students s left join public.student_accounts a on a.student_id=s.id
      where s.school_id=actor.school_id and s.organization_id=actor.organization_id
        and s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
        and a.student_id is null and (target_after is null or s.id>target_after)
      order by s.id limit target_limit
    ) q
  ),'[]'::jsonb);
end;
$$;
revoke all on function public.list_missing_student_accounts(uuid,integer) from public,anon;
grant execute on function public.list_missing_student_accounts(uuid,integer) to authenticated;
commit;

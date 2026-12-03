begin;

create or replace function public.permanently_delete_students_bulk(
  p_student_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth
set row_security = off
as $function$
declare
  v_actor public.profiles%rowtype;
  v_ids uuid[];
  v_requested_count integer;
  v_deleted_count integer := 0;
  v_skipped_count integer := 0;
  v_failed jsonb := '[]'::jsonb;
  v_id uuid;
  v_res jsonb;
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'message', 'Authentication is required.');
  end if;

  select * into v_actor
  from public.profiles
  where id = auth.uid();

  if not found or v_actor.role <> 'ADMIN' or v_actor.status <> 'ACTIVE' then
    return jsonb_build_object('success', false, 'message', 'Only an active Admin can permanently delete students.');
  end if;

  select coalesce(array_agg(distinct id), array[]::uuid[])
  into v_ids
  from unnest(coalesce(p_student_ids, array[]::uuid[])) as id
  where id is not null;

  v_requested_count := coalesce(array_length(v_ids, 1), 0);
  if v_requested_count = 0 then
    return jsonb_build_object('success', false, 'message', 'Select at least one student to permanently delete.');
  end if;

  -- Reject the whole operation if any selected student is outside the Admin's school
  if exists (
    select 1
    from public.students s
    where s.id = any(v_ids)
      and s.school_id <> v_actor.school_id
  ) then
    return jsonb_build_object('success', false, 'message', 'Cross-school permanent deletion is not permitted.');
  end if;

  -- Ensure all selected students are already in Trash
  if exists (
    select 1
    from public.students s
    where s.id = any(v_ids)
      and s.deleted_at is null
  ) then
    return jsonb_build_object('success', false, 'message', 'All selected students must be in Trash before permanent deletion.');
  end if;

  foreach v_id in array v_ids loop
    v_res := public.permanently_delete_student_complete(v_id);
    if coalesce((v_res->>'success')::boolean, false) then
      v_deleted_count := v_deleted_count + 1;
    else
      v_skipped_count := v_skipped_count + 1;
      v_failed := v_failed || jsonb_build_array(
        jsonb_build_object('student_id', v_id, 'reason', coalesce(v_res->>'message', 'Failed'))
      );
    end if;
  end loop;

  return jsonb_build_object(
    'success', v_deleted_count > 0 and v_skipped_count = 0,
    'requested_count', v_requested_count,
    'deleted_count', v_deleted_count,
    'skipped_count', v_skipped_count,
    'failed', v_failed,
    'message', case
      when v_skipped_count = 0 then format('Permanently deleted %s students.', v_deleted_count)
      else format('Deleted %s of %s students; %s failed.', v_deleted_count, v_requested_count, v_skipped_count)
    end
  );
end;
$function$;

revoke all on function public.permanently_delete_students_bulk(uuid[]) from public, anon;
grant execute on function public.permanently_delete_students_bulk(uuid[]) to authenticated;

commit;

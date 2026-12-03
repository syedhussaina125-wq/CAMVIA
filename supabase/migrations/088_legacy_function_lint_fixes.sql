begin;

-- The duplicate precheck uses PL/pgSQL variables named like student columns.
-- Its table columns are explicitly qualified; prefer the local variables for
-- the remaining unqualified references.
do $$
declare definition text;
begin
  definition := pg_get_functiondef('public.check_student_csv_duplicates(jsonb)'::regprocedure);
  if position('AS $function$' in definition)=0 then raise exception 'Unexpected duplicate-check function definition.'; end if;
  definition := replace(definition,'AS $function$','AS $function$' || E'\n#variable_conflict use_variable\n');
  execute definition;
end $$;

-- Alerts are derived by the newer alert service and no longer have a table.
-- Remove only the obsolete table deletion from the scheduled purge function.
do $$
declare definition text; log_start integer; return_start integer;
begin
  definition := pg_get_functiondef('public.purge_expired_trash_records()'::regprocedure);
  if position('delete from public.alerts where student_id = s_row.id;' in definition)=0 then
    raise exception 'Unexpected trash purge function definition.';
  end if;
  definition := replace(definition,'delete from public.alerts where student_id = s_row.id;','-- Derived alerts require no table deletion.');
  -- The scheduled job has no profile actor, so the legacy all-zero UUID
  -- summary audit violates user_management_audit's actor foreign key.
  -- Per-record audit entries remain; cron keeps the execution result.
  log_start := position('-- Overall purge execution log' in definition);
  return_start := position('  return jsonb_build_object(' in definition);
  if log_start=0 or return_start<=log_start then raise exception 'Unexpected trash purge summary block.'; end if;
  definition := left(definition,log_start-1) || substr(definition,return_start);
  execute definition;
end $$;

commit;

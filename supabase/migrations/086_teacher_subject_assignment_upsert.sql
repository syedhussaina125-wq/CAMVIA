begin;
do $$
declare definition text;
  old_clause constant text := 'on conflict (user_id, school_id, campus_id, class_name, section, subject_name)';
begin
  select pg_get_functiondef('public.update_school_user(uuid,text,text,text,text,uuid,jsonb,jsonb)'::regprocedure) into definition;
  if position(old_clause in definition)=0 then
    raise exception 'Teacher subject assignment upsert clause was not found.';
  end if;
  execute replace(definition,old_clause,'on conflict on constraint teacher_subject_assignment_unique');
end;$$;
commit;

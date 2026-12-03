begin;
create function public.archive_homework_on_year_close()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if old.is_current and not new.is_current then
    update public.homework_assignments set archived_at=now(),updated_at=now()
      where school_id=old.school_id and archived_at is null;
  end if;
  return new;
end;
$$;
create trigger archive_homework_on_year_close after update of is_current on public.school_years
for each row when (old.is_current and not new.is_current)
execute function public.archive_homework_on_year_close();
revoke all on function public.archive_homework_on_year_close() from public,anon,authenticated;
commit;

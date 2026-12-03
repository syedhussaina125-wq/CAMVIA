begin;
create or replace function public.ensure_teacher_card()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if new.role='TEACHER' and new.school_id is not null then
    insert into public.teacher_id_cards(user_id,school_id,staff_code)
    values(new.id,new.school_id,'TCH-'||upper(substr(replace(new.id::text,'-',''),1,10)))
    on conflict(user_id) do update set school_id=excluded.school_id;
  end if;
  if new.role='TEACHER' and new.status='ACTIVE' and new.school_id is not null then
    if not exists(select 1 from public.teacher_card_tokens t where t.user_id=new.id and t.revoked_at is null) then
      insert into public.teacher_card_tokens(user_id) values(new.id) on conflict do nothing;
    end if;
  else
    update public.teacher_card_tokens set revoked_at=now() where user_id=new.id and revoked_at is null;
  end if;
  return new;
end;
$$;
commit;

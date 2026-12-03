begin;

-- Every active student has a current QR card, including students without a portal account.
insert into public.student_attendance_qr_cards(student_id)
select s.id from public.students s
where s.status='ACTIVE' and s.deleted_at is null and s.archived_at is null
  and not exists(select 1 from public.student_attendance_qr_cards c where c.student_id=s.id and c.revoked_at is null)
on conflict do nothing;

create function public.ensure_student_card()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if new.status='ACTIVE' and new.deleted_at is null and new.archived_at is null
    and not exists(select 1 from public.student_attendance_qr_cards c where c.student_id=new.id and c.revoked_at is null) then
    insert into public.student_attendance_qr_cards(student_id) values(new.id) on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger students_ensure_card after insert or update of status,deleted_at,archived_at on public.students
for each row execute function public.ensure_student_card();
revoke all on function public.ensure_student_card() from public,anon,authenticated;

create table public.teacher_id_cards(
  user_id uuid primary key references public.profiles(id) on delete cascade,
  school_id uuid not null references public.schools(id) on delete cascade,
  staff_code text not null unique,
  photo text check(photo is null or length(photo)<=1400000),
  created_at timestamptz not null default now()
);
create table public.teacher_card_tokens(
  token uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.teacher_id_cards(user_id) on delete cascade,
  revoked_at timestamptz,
  issued_at timestamptz not null default now()
);
create unique index teacher_card_active_token_idx on public.teacher_card_tokens(user_id) where revoked_at is null;
alter table public.teacher_id_cards enable row level security;
alter table public.teacher_card_tokens enable row level security;
revoke all on public.teacher_id_cards,public.teacher_card_tokens from public,anon,authenticated;

create function public.ensure_teacher_card()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if new.role='TEACHER' and new.school_id is not null then
    insert into public.teacher_id_cards(user_id,school_id,staff_code)
    values(new.id,new.school_id,'TCH-'||upper(substr(replace(new.id::text,'-',''),1,10)))
    on conflict(user_id) do update set school_id=excluded.school_id;
    if new.status='ACTIVE' and not exists(select 1 from public.teacher_card_tokens t where t.user_id=new.id and t.revoked_at is null) then
      insert into public.teacher_card_tokens(user_id) values(new.id) on conflict do nothing;
    end if;
  end if;
  return new;
end;
$$;
create trigger profiles_ensure_teacher_card after insert or update of role,status,school_id on public.profiles
for each row execute function public.ensure_teacher_card();
revoke all on function public.ensure_teacher_card() from public,anon,authenticated;

insert into public.teacher_id_cards(user_id,school_id,staff_code)
select p.id,p.school_id,'TCH-'||upper(substr(replace(p.id::text,'-',''),1,10))
from public.profiles p where p.role='TEACHER' and p.school_id is not null
on conflict(user_id) do nothing;
insert into public.teacher_card_tokens(user_id)
select c.user_id from public.teacher_id_cards c join public.profiles p on p.id=c.user_id and p.status='ACTIVE'
where not exists(select 1 from public.teacher_card_tokens t where t.user_id=c.user_id and t.revoked_at is null)
on conflict do nothing;

create function public.get_teacher_id_card(target_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog as $$
declare card jsonb;
begin
  select jsonb_build_object('userId',p.id,'name',p.full_name,'staffCode',c.staff_code,'school',s.name,
    'campus',coalesce(campus.name,''),'photo',c.photo,'token',t.token,'status',p.status)
  into card
  from public.profiles p join public.teacher_id_cards c on c.user_id=p.id
  join public.schools s on s.id=p.school_id
  left join public.campuses campus on campus.id=p.campus_id
  left join public.teacher_card_tokens t on t.user_id=p.id and t.revoked_at is null
  where p.id=coalesce(target_user,auth.uid()) and p.role='TEACHER'
    and (p.id=auth.uid() and p.status='ACTIVE'
      or exists(select 1 from public.profiles actor where actor.id=auth.uid() and actor.status='ACTIVE'
        and actor.school_id=p.school_id and actor.role in ('ADMIN','PRINCIPAL')));
  if card is null then raise exception 'Teacher card is unavailable in your school.' using errcode='42501'; end if;
  return card;
end;
$$;

create function public.set_teacher_card_photo(target_user uuid,target_photo text)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if target_photo is not null and (length(target_photo)>1400000 or target_photo !~ '^data:image/jpeg;base64,[A-Za-z0-9+/=]+$') then
    raise exception 'Choose a JPEG photo under 1 MB.' using errcode='22023';
  end if;
  if not exists(select 1 from public.profiles p where p.id=target_user and p.role='TEACHER'
    and (p.id=auth.uid() and p.status='ACTIVE' or exists(select 1 from public.profiles actor
      where actor.id=auth.uid() and actor.status='ACTIVE' and actor.school_id=p.school_id and actor.role in ('ADMIN','PRINCIPAL')))) then
    raise exception 'Teacher card is outside your scope.' using errcode='42501';
  end if;
  update public.teacher_id_cards set photo=target_photo where user_id=target_user;
  return true;
end;
$$;

create function public.replace_teacher_card(target_user uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare result uuid;
begin
  perform 1 from public.profiles p join public.profiles actor on actor.id=auth.uid()
  where p.id=target_user and p.role='TEACHER' and p.status='ACTIVE'
    and actor.status='ACTIVE' and actor.role='ADMIN' and actor.school_id=p.school_id
  for update of p;
  if not found then raise exception 'Only a school owner can replace this teacher card.' using errcode='42501'; end if;
  update public.teacher_card_tokens set revoked_at=now() where user_id=target_user and revoked_at is null;
  insert into public.teacher_card_tokens(user_id) values(target_user) returning token into result;
  return result;
end;
$$;

revoke all on function public.get_teacher_id_card(uuid),public.set_teacher_card_photo(uuid,text),public.replace_teacher_card(uuid) from public,anon;
grant execute on function public.get_teacher_id_card(uuid),public.set_teacher_card_photo(uuid,text),public.replace_teacher_card(uuid) to authenticated;
commit;

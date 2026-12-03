begin;
alter table public.homework_assignments
  add column allow_late boolean not null default true,
  add column updated_at timestamptz not null default now();

create function public.create_homework_with_options(
  target_campus uuid,target_class text,target_section text,target_subject text,
  target_title text,target_instructions text,target_due timestamptz,target_allow_late boolean
)
returns uuid language plpgsql security definer set search_path=pg_catalog as $$
declare result uuid;
begin
  result := public.create_homework(target_campus,target_class,target_section,target_subject,target_title,target_instructions,target_due);
  update public.homework_assignments set allow_late=coalesce(target_allow_late,true) where id=result;
  return result;
end;
$$;

create function public.update_homework(
  target_assignment uuid, target_title text, target_instructions text,
  target_due timestamptz, target_allow_late boolean, target_attachment text
)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare assignment public.homework_assignments%rowtype;
begin
  select * into assignment from public.homework_assignments where id=target_assignment for update;
  if assignment.id is null or assignment.archived_at is not null or not exists(
    select 1 from public.profiles p where p.id=auth.uid() and p.id=assignment.author_id
      and p.school_id=assignment.school_id and p.role='TEACHER' and p.status='ACTIVE'
  ) then raise exception 'Only the assigning teacher can edit active homework.' using errcode='42501'; end if;
  if nullif(btrim(target_title),'') is null or length(btrim(target_title))>160
    or length(coalesce(target_instructions,''))>10000 or target_due is null
    or (target_due is distinct from assignment.due_at and target_due<=now()) then
    raise exception 'Enter a valid title and due date.' using errcode='22023';
  end if;
  if target_attachment is not null and (
    target_attachment !~ ('^assignments/'||target_assignment::text||'/'||auth.uid()::text||'/[^/]+$')
    or not exists(select 1 from storage.objects o where o.bucket_id='homework-files' and o.name=target_attachment)
  ) then raise exception 'Assignment file is invalid.' using errcode='22023'; end if;
  update public.homework_assignments set title=btrim(target_title),instructions=coalesce(target_instructions,''),
    due_at=target_due,allow_late=coalesce(target_allow_late,true),attachment_path=target_attachment,updated_at=now()
    where id=target_assignment;
  return true;
end;
$$;

create function public.set_homework_archived(target_assignment uuid,target_archived boolean)
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
declare assignment public.homework_assignments%rowtype;
begin
  select * into assignment from public.homework_assignments where id=target_assignment for update;
  if assignment.id is null or not exists(
    select 1 from public.profiles p where p.id=auth.uid() and p.status='ACTIVE' and p.school_id=assignment.school_id
      and (p.id=assignment.author_id or p.role in ('ADMIN','PRINCIPAL'))
  ) then raise exception 'Homework is outside your scope.' using errcode='42501'; end if;
  update public.homework_assignments set archived_at=case when target_archived then coalesce(archived_at,now()) else null end,updated_at=now()
    where id=target_assignment;
  return true;
end;
$$;

revoke all on function public.update_homework(uuid,text,text,timestamptz,boolean,text),
  public.set_homework_archived(uuid,boolean),public.create_homework_with_options(uuid,text,text,text,text,text,timestamptz,boolean) from public,anon;
grant execute on function public.update_homework(uuid,text,text,timestamptz,boolean,text),
  public.set_homework_archived(uuid,boolean),public.create_homework_with_options(uuid,text,text,text,text,text,timestamptz,boolean) to authenticated;
commit;

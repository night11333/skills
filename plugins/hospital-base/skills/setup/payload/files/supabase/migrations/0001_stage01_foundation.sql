-- ① 바탕: 직원 명부, 로그인 계정, 병원 설정과 권한(RLS)
-- 역할: owner(대표원장) > admin(총괄실장) > manager(실장·팀장) > staff(직원) > kiosk(출퇴근 단말기)
-- 원칙: 모든 표에 RLS를 건다. 로그인하지 않은 사람은 아무것도 읽지 못한다. 자료는 지우지 않고 상태를 바꾼다.

-- 이 Supabase 프로젝트는 다른 프로그램과 같이 쓴다(2026-12-07 사용자 결정).
-- 그래서 public 구역은 건드리지 않고, 이 프로그램의 표는 medipeople 구역에만 둔다.
-- 같은 이름의 구역이 이미 있으면 여기서 멈춘다(남의 구역에 섞이지 않게 if not exists를 쓰지 않는다).
create schema medipeople;
revoke all on schema medipeople from public, anon;
grant usage on schema medipeople to authenticated, service_role;

-- 권한을 판단하는 함수는 밖에서 부를 수 없는 medipeople_private 구역에 둔다.
create schema medipeople_private;
revoke all on schema medipeople_private from public, anon;
grant usage on schema medipeople_private to authenticated, service_role;

-- 서버 함수(service_role)는 이 구역의 표를 읽고 쓴다. 뒤 단계에서 만드는 표에도 같은 권한을 준다.
alter default privileges in schema medipeople grant select, insert, update, delete on tables to service_role;
-- 로그인한 사람(authenticated)에게는 아래에서 표마다 필요한 권한만 따로 준다. 로그인하지 않은 사람(anon)에게는 주지 않는다.

-- ---------------------------------------------------------------------------
-- 표
-- ---------------------------------------------------------------------------

create table medipeople.employees (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  emp_no text unique,
  dept text,
  position text,
  job text,
  hire_date date not null,
  leave_date date,
  status text not null default '재직' check (status in ('재직', '휴직', '퇴사')),
  work_days text[] not null default array['월', '화', '수', '목', '금'],
  work_start time,
  work_end time,
  break_min integer not null default 60 check (break_min between 0 and 600),
  memo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  updated_by uuid default auth.uid(),
  constraint employees_leave_after_hire check (leave_date is null or leave_date >= hire_date),
  constraint employees_left_needs_date check (status <> '퇴사' or leave_date is not null),
  constraint employees_work_days_valid check (work_days <@ array['월', '화', '수', '목', '금', '토', '일'])
);
comment on table medipeople.employees is '직원 명부. 지우지 않고 퇴사일과 상태를 바꾼다.';

create table medipeople.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  employee_id uuid unique,
  role text not null default 'staff' check (role in ('owner', 'admin', 'manager', 'staff', 'kiosk')),
  perms text[] not null default '{}' check (perms <@ array['sales', 'stock', 'marketing']),
  active boolean not null default true,
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  -- 외래 키에 이름을 붙여 둔다. 표를 이어 읽을 때 이 이름으로 길을 정한다(개발 계획 2-6의 1번).
  constraint accounts_employee_id_fkey foreign key (employee_id) references medipeople.employees (id)
);
comment on table medipeople.accounts is '로그인 계정과 직원 명부를 잇고 역할을 적는다. 계정은 서버 함수(medipeople-admin-users)만 만든다.';

create table medipeople.hospital_settings (
  id smallint primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
comment on table medipeople.hospital_settings is '병원 설정 한 줄(병원 정보, 부서, 직종, 근태 기준, 휴일). 모양은 src/domain/settings.ts.';

insert into medipeople.hospital_settings (id, data) values (1, '{}'::jsonb) on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 권한을 판단하는 함수
-- ---------------------------------------------------------------------------

create or replace function medipeople_private.role_rank(r text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case r when 'owner' then 4 when 'admin' then 3 when 'manager' then 2 when 'staff' then 1 when 'kiosk' then 0 else -1 end
$$;

-- 지금 로그인한 사람의 역할. 계정이 막혔거나 퇴사한 사람은 역할이 없다(null).
create or replace function medipeople_private.my_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select a.role
  from medipeople.accounts a
  left join medipeople.employees e on e.id = a.employee_id
  where a.user_id = (select auth.uid())
    and a.active
    and coalesce(e.status, '재직') <> '퇴사'
$$;

create or replace function medipeople_private.at_least(min_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(medipeople_private.role_rank(medipeople_private.my_role()) >= medipeople_private.role_rank(min_role), false)
$$;

-- 지금 로그인한 사람의 직원 명부 번호. 역할이 없으면 이것도 없다.
create or replace function medipeople_private.my_employee_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.employee_id
  from medipeople.accounts a
  where a.user_id = (select auth.uid()) and medipeople_private.my_role() is not null
$$;

revoke all on function medipeople_private.role_rank(text), medipeople_private.my_role(), medipeople_private.at_least(text), medipeople_private.my_employee_id() from public;
grant execute on function medipeople_private.role_rank(text), medipeople_private.my_role(), medipeople_private.at_least(text), medipeople_private.my_employee_id() to authenticated;

-- 화면이 로그인 직후에 부르는 함수. 들어와도 되는지와 그 까닭을 알려 준다.
--   ok: 들어와도 된다 / none: 계정이 직원 명부와 이어지지 않았다 / blocked: 로그인을 막았다 / left: 퇴사했다
create or replace function medipeople.my_status()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select case
        when not a.active then 'blocked'
        when coalesce(e.status, '재직') = '퇴사' then 'left'
        else 'ok'
      end
      from medipeople.accounts a
      left join medipeople.employees e on e.id = a.employee_id
      where a.user_id = (select auth.uid())
    ),
    'none'
  )
$$;
revoke all on function medipeople.my_status() from public, anon;
grant execute on function medipeople.my_status() to authenticated;

-- ---------------------------------------------------------------------------
-- 저장할 때 지키는 규칙(트리거)
-- ---------------------------------------------------------------------------

-- 고친 시각과 고친 사람을 적는다.
create or replace function medipeople_private.touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  return new;
end
$$;

create trigger employees_touch before update on medipeople.employees for each row execute function medipeople_private.touch();
create trigger hospital_settings_touch before update on medipeople.hospital_settings for each row execute function medipeople_private.touch();

-- 계정을 바꿀 때의 규칙.
--   자기 역할·업무 권한·로그인 막기는 스스로 바꾸지 못한다.
--   대표원장 계정을 바꾸거나 대표원장으로 올리는 일은 대표원장만 한다.
-- 로그인한 사람이 없는 요청(서버 함수, DB 관리 작업)은 그대로 둔다. 서버 함수가 같은 규칙을 직접 확인한다.
create or replace function medipeople_private.accounts_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_role text;
begin
  if actor is null then
    new.updated_at := now();
    return new;
  end if;

  actor_role := medipeople_private.my_role();
  if actor_role is null or medipeople_private.role_rank(actor_role) < medipeople_private.role_rank('admin') then
    raise exception '계정을 바꿀 권한이 없어요.' using errcode = '42501';
  end if;
  if new.user_id <> old.user_id then
    raise exception '계정의 로그인 정보는 바꿀 수 없어요.' using errcode = '42501';
  end if;
  if old.user_id = actor
     and (new.role is distinct from old.role or new.active is distinct from old.active or new.perms is distinct from old.perms) then
    raise exception '자기 역할과 권한은 스스로 바꿀 수 없어요.' using errcode = '42501';
  end if;
  if (old.role = 'owner' or new.role = 'owner') and actor_role <> 'owner' then
    raise exception '대표원장 계정은 대표원장만 바꿀 수 있어요.' using errcode = '42501';
  end if;

  new.updated_at := now();
  new.updated_by := actor;
  return new;
end
$$;

create trigger accounts_guard before update on medipeople.accounts for each row execute function medipeople_private.accounts_guard();

-- 직원 명부를 고칠 때의 규칙.
--   대표원장과 이어진 직원의 상태·퇴사일은 대표원장만 바꾼다(총괄실장이 퇴사 처리로 대표원장을 막지 못하게).
--   자기 자신을 퇴사 처리하지 못한다(스스로 잠기지 않게).
create or replace function medipeople_private.employees_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  actor_role text;
  linked record;
begin
  if actor is null then
    return new;
  end if;
  if new.status is not distinct from old.status and new.leave_date is not distinct from old.leave_date then
    return new;
  end if;

  actor_role := medipeople_private.my_role();
  select a.user_id, a.role into linked from medipeople.accounts a where a.employee_id = old.id;
  if found then
    if linked.role = 'owner' and actor_role is distinct from 'owner' then
      raise exception '대표원장의 재직 상태는 대표원장만 바꿀 수 있어요.' using errcode = '42501';
    end if;
    if linked.user_id = actor and new.status = '퇴사' then
      raise exception '자기 자신은 퇴사 처리할 수 없어요.' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

create trigger employees_guard before update on medipeople.employees for each row execute function medipeople_private.employees_guard();

-- ---------------------------------------------------------------------------
-- 권한(RLS)
-- ---------------------------------------------------------------------------

alter table medipeople.employees enable row level security;
alter table medipeople.accounts enable row level security;
alter table medipeople.hospital_settings enable row level security;

-- 로그인하지 않은 사람(anon)에게는 아무 권한도 주지 않는다. 지우기 권한은 누구에게도 주지 않는다.
revoke all on medipeople.employees, medipeople.accounts, medipeople.hospital_settings from anon, authenticated;
grant select, insert, update on medipeople.employees to authenticated;
grant select on medipeople.accounts to authenticated;
grant update (role, perms, active, employee_id, display_name) on medipeople.accounts to authenticated;
grant select on medipeople.hospital_settings to authenticated;
grant update (data) on medipeople.hospital_settings to authenticated;

-- 직원 명부: 실장·팀장 이상은 모두 읽고, 직원은 자기 줄만 읽는다. 쓰기는 총괄실장 이상.
create policy employees_read on medipeople.employees
  for select to authenticated
  using ((select medipeople_private.at_least('manager')) or id = (select medipeople_private.my_employee_id()));

create policy employees_insert on medipeople.employees
  for insert to authenticated
  with check ((select medipeople_private.at_least('admin')));

create policy employees_update on medipeople.employees
  for update to authenticated
  using ((select medipeople_private.at_least('admin')))
  with check ((select medipeople_private.at_least('admin')));

-- 계정: 자기 계정은 누구나 읽는다(막힌 계정도 자기 상태는 알아야 한다). 총괄실장 이상은 모두 읽고 바꾼다.
create policy accounts_read on medipeople.accounts
  for select to authenticated
  using (user_id = (select auth.uid()) or (select medipeople_private.at_least('admin')));

create policy accounts_update on medipeople.accounts
  for update to authenticated
  using ((select medipeople_private.at_least('admin')))
  with check ((select medipeople_private.at_least('admin')));

-- 병원 설정: 역할이 있는 사람은 읽는다(근태 기준과 부서 목록을 여러 화면이 쓴다). 쓰기는 총괄실장 이상.
create policy hospital_settings_read on medipeople.hospital_settings
  for select to authenticated
  using ((select medipeople_private.my_role()) is not null);

create policy hospital_settings_update on medipeople.hospital_settings
  for update to authenticated
  using ((select medipeople_private.at_least('admin')))
  with check ((select medipeople_private.at_least('admin')));

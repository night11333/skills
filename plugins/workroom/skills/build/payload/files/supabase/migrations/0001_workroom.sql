-- 혼자 쓰는 업무 프로그램의 바탕: 기록 표 하나(records)와 권한(RLS)
-- 메뉴와 칸은 표가 아니라 설정 파일(src/workroom.config.json)에 있다. 모든 메뉴의 기록이 이 표 하나에 들어간다.
-- 원칙: 로그인하지 않은 사람은 아무것도 읽지 못한다. 로그인한 사람은 자기 기록만 읽고 쓴다.
-- 여러 번 넣어도 같은 결과가 되게 썼다.

-- ---------------------------------------------------------------------------
-- 표
-- ---------------------------------------------------------------------------

-- menu: 설정 파일의 메뉴 key. data: 칸의 key 와 값.
-- confirmed: 내가 확인했는지. source: 누가 넣었는지(me 는 내가 화면에서, claude 는 Claude 가).
create table if not exists public.records (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  menu text not null,
  data jsonb not null default '{}'::jsonb,
  confirmed boolean not null default false,
  source text not null default 'me' check (source in ('me', 'claude')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 메뉴 하나의 기록을 최근 것부터 읽을 때 쓴다.
create index if not exists records_owner_menu_created_idx on public.records (owner, menu, created_at desc);

-- ---------------------------------------------------------------------------
-- 고칠 때마다 고친 시각을 적는다(트리거)
-- ---------------------------------------------------------------------------

create or replace function public.records_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- 트리거만 쓰는 함수라 밖에서 부를 일이 없다.
revoke all on function public.records_touch() from public, anon, authenticated;

drop trigger if exists records_touch on public.records;
create trigger records_touch before update on public.records for each row execute function public.records_touch();

-- ---------------------------------------------------------------------------
-- 권한(RLS)
-- ---------------------------------------------------------------------------

alter table public.records enable row level security;

-- 로그인하지 않은 사람(anon)의 권한은 모두 거둔다.
-- 로그인한 사람(authenticated)과 서버(service_role)에는 필요한 권한을 적어서 준다(새 Supabase 는 기본 권한이 없다).
revoke all on public.records from public, anon, authenticated;
grant select, insert, update, delete on public.records to authenticated;
grant select, insert, update, delete on public.records to service_role;

-- 규칙은 네 동작 모두 같다: 내 기록만.
drop policy if exists records_select on public.records;
create policy records_select on public.records
  for select to authenticated
  using (owner = (select auth.uid()));

drop policy if exists records_insert on public.records;
create policy records_insert on public.records
  for insert to authenticated
  with check (owner = (select auth.uid()));

drop policy if exists records_update on public.records;
create policy records_update on public.records
  for update to authenticated
  using (owner = (select auth.uid()))
  with check (owner = (select auth.uid()));

drop policy if exists records_delete on public.records;
create policy records_delete on public.records
  for delete to authenticated
  using (owner = (select auth.uid()));

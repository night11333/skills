-- AI 를 쓴 횟수를 적는 표. 서버 함수만 읽고 쓴다. AI 에 보낸 내용과 답은 적지 않는다.
-- 여러 번 넣어도 같은 결과가 나오게 썼다.
-- 프로그램이 표를 두는 구역(schema)이 따로 있어도 이 표는 public 에 둔다. 바꾸려면 index.ts 의 USAGE_SCHEMA 도 함께 바꾼다.

create table if not exists public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  provider text not null,
  model text not null,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now()
);

create index if not exists ai_usage_user_created_idx on public.ai_usage (user_id, created_at desc);

-- 잠금: 화면에서는 읽지도 쓰지도 못한다. 규칙(policy)을 하나도 두지 않는다.
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;
grant select, insert on public.ai_usage to service_role;

-- 재고관리 스킬 1: 재고 현황, 입고·출고 기록, 발주 필요 품목, 재고 실사, 품목 관리(다른 이름 포함)
-- 완성본의 ⑦ 재고(0009)에서 매출과 잇는 부분을 뺀 것이다. 바탕(stage-01) 위에 바로 넣는다.
-- 표 아홉 개와 보기 두 개, 화면이 부르는 함수를 만든다. 화면은 표를 읽기만 하고, 쓰기는 모두 아래 함수가 한다. 권한은 함수와 RLS가 함께 막는다.
--   - 수량(품목, 재고 기록, 실사, 발주 표시): 직원 이상이 읽는다(단말기 계정은 읽지 못한다)
--   - 금액(기준 단가, 입고 단가, 품목 이력): 단가를 보는 사람만 읽는다. 병원 설정의 stock.cost_viewer가 'owner'면 대표원장만, 아니면 총괄실장 이상.
--     그래서 금액 칸은 표를 따로 뒀다(RLS는 줄을 가리고 칸은 가리지 못한다). cost_viewer는 대표원장만 바꾼다(병원 설정 표의 지킴 장치)
--   - 재고 기록 넣기·취소, 실사 시작·적기, 발주 표시, 다른 이름 더하기: 실장·팀장 이상과 '재고 입출고' 표시가 있는 직원
--   - 품목 넣기·고치기, 실사 확정: 실장·팀장 이상
--   - 마약류·향정 표시 바꾸기, 실사의 다시 세어 확인, 관리자 확인: 총괄실장 이상. 기준 단가 고치기: 단가를 보는 사람
-- 현재고는 화면이 아니라 DB가 센다(보기 stock_levels). 재고 기록(stock_tx)의 '정상'인 줄을 품목마다 더한다.
-- 시술에 쓴 재료('시술 사용')는 진료 목록으로 뺄 때 생긴다(stk_02_treatments.sql의 stock_usage_add).
-- 줄을 지우지 않는다. 재고 기록은 '취소'로, 품목은 '사용 안 함'으로, 실사는 '취소'로 남긴다. 재고 기록은 고치지 못하고 취소한 뒤 다시 넣는다.
-- 실사를 확정하면 차이만큼 '실사조정' 줄이 생기고, 확정한 실사와 그 줄은 고치거나 취소하지 못한다.
--   실사를 확정한 날보다 앞 날짜의 기록은 그 품목에 넣거나 취소하지 못한다(실사가 그때의 차이를 이미 맞췄다).
-- 다른 스킬과 같이 쓰는 함수(my_name, has_patient_info, log_frozen)는 같은 내용으로 다시 만든다(create or replace). 먼저 넣은 스킬의 것과 같다.

-- ---------------------------------------------------------------------------
-- 같이 쓰는 함수
-- ---------------------------------------------------------------------------

-- 로그인한 사람의 이름(직원 이름, 없으면 계정 이름). 기록의 '넣은 사람'에 남긴다.
create or replace function medipeople_private.my_name()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(e.name, a.display_name, '이름 없음')
  from medipeople.accounts a
  left join medipeople.employees e on e.id = a.employee_id
  where a.user_id = (select auth.uid())
$$;

-- 글에 휴대전화 번호나 주민등록번호 모양이 있는지. 화면의 patientInfoIn(src/domain/stock.ts)과 같은 모양을 본다.
create or replace function medipeople_private.has_patient_info(t text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select t is not null and (
    t ~ '(^|[^0-9])01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}([^0-9]|$)'
    or t ~ '(^|[^0-9])[0-9]{6}[- ]?[1-8][0-9]{6}([^0-9]|$)'
  )
$$;

-- 이력은 고치거나 지우지 못한다.
create or replace function medipeople_private.log_frozen()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '이력은 고치거나 지울 수 없어요.' using errcode = '42501';
end
$$;

-- 이름 견주기용 열쇠: 띄어쓰기를 모두 빼고 소문자로. 화면의 nameKey(src/domain/stock.ts)와 같다.
create or replace function medipeople_private.stock_name_key(t text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(regexp_replace(coalesce(t, ''), '\s+', '', 'g'))
$$;

-- 단가와 재고 금액을 보는 사람인지. 병원 설정의 stock.cost_viewer가 'owner'면 대표원장만, 아니면 총괄실장 이상.
create or replace function medipeople_private.stock_cost_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce((select s.data -> 'stock' ->> 'cost_viewer' from medipeople.hospital_settings s where s.id = 1), 'admin') = 'owner'
      then medipeople_private.my_role() = 'owner'
    else medipeople_private.at_least('admin')
  end
$$;

-- ---------------------------------------------------------------------------
-- 표
-- ---------------------------------------------------------------------------

create table medipeople.stock_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  category text not null default '기타',
  code text,
  spec text,
  unit text not null default '개' check (length(btrim(unit)) > 0),
  min_qty numeric(12, 3) check (min_qty is null or min_qty >= 0),
  target_qty numeric(12, 3) check (target_qty is null or target_qty >= 0),
  order_unit numeric(12, 3) check (order_unit is null or order_unit > 0),
  vendor_name text,
  vendor_contact text,
  location text,
  controlled boolean not null default false,
  active boolean not null default true,
  memo text,
  -- 다른 이름: 거래명세서 등에 다르게 적힌 이름. 띄어쓰기와 대소문자를 무시하고 견준다(stock_name_key)
  aliases text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_name text,
  constraint stock_items_name_key unique (name),
  constraint stock_items_target_min_check check (target_qty is null or min_qty is null or target_qty = 0 or target_qty >= min_qty),
  constraint stock_items_aliases_check check (cardinality(aliases) <= 30),
  constraint stock_items_no_patient_info_check check (not medipeople_private.has_patient_info(memo) and not medipeople_private.has_patient_info(array_to_string(aliases, ' ')))
);
comment on table medipeople.stock_items is '재고 품목. 최소 재고 이하가 되면 발주 필요에 올린다. controlled는 마약류·향정 표시, aliases는 다른 이름이다. 금액(기준 단가)은 stock_item_costs에 따로 둔다. 지우지 않고 사용 안 함(active)으로 둔다.';
comment on column medipeople.stock_items.target_qty is '적정 재고. 비우면 최소 재고의 두 배를 목표로 발주 수량을 제안한다.';
comment on column medipeople.stock_items.order_unit is '발주 단위(한 상자에 든 수). 제안 수량을 이 단위로 올린다. 비우면 1.';

create table medipeople.stock_item_costs (
  item_id uuid primary key,
  base_cost numeric(14, 2) not null default 0 check (base_cost >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_name text,
  constraint stock_item_costs_item_id_fkey foreign key (item_id) references medipeople.stock_items (id)
);
comment on table medipeople.stock_item_costs is '품목의 기준 단가(부가세를 포함해 실제로 내는 금액). 입고 단가가 없을 때 재고 금액을 어림하는 데 쓴다. 단가를 보는 사람만 읽는다.';

create table medipeople.stock_counts (
  id uuid primary key default gen_random_uuid(),
  count_date date not null,
  status text not null default '작성중' check (status in ('작성중', '확정', '취소')),
  memo text,
  created_at timestamptz not null default now(),
  created_by uuid,
  created_name text,
  confirmed_on date,
  confirmed_at timestamptz,
  confirmed_by uuid,
  confirmed_name text,
  canceled_at timestamptz,
  canceled_by uuid,
  canceled_name text,
  cancel_reason text,
  constraint stock_counts_confirmed_pair_check check ((status = '확정') = (confirmed_on is not null)),
  constraint stock_counts_no_patient_info_check check (not medipeople_private.has_patient_info(memo) and not medipeople_private.has_patient_info(cancel_reason))
);
create unique index stock_counts_open_key on medipeople.stock_counts ((true)) where status = '작성중';
create index stock_counts_date_idx on medipeople.stock_counts (count_date desc);
comment on table medipeople.stock_counts is '재고 실사. 작성중인 실사는 한 번에 하나뿐이다. 확정하면 차이만큼 재고 기록에 실사조정 줄이 생기고, 확정한 뒤에는 고치지 못한다. confirmed_on은 확정한 날이고 이 날보다 앞 날짜의 기록은 센 품목에 넣지 못한다.';

create table medipeople.stock_count_lines (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null,
  item_id uuid not null,
  book_qty numeric(12, 3) not null,
  actual_qty numeric(12, 3) check (actual_qty is null or actual_qty >= 0),
  diff numeric(12, 3) generated always as (actual_qty - book_qty) stored,
  reason text,
  rechecked_at timestamptz,
  rechecked_by uuid,
  rechecked_name text,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_name text,
  constraint stock_count_lines_count_id_fkey foreign key (count_id) references medipeople.stock_counts (id),
  constraint stock_count_lines_item_id_fkey foreign key (item_id) references medipeople.stock_items (id),
  constraint stock_count_lines_item_key unique (count_id, item_id),
  constraint stock_count_lines_no_patient_info_check check (not medipeople_private.has_patient_info(reason))
);
create index stock_count_lines_item_idx on medipeople.stock_count_lines (item_id);
comment on table medipeople.stock_count_lines is '실사의 품목 한 줄. book_qty는 장부 수량(저장할 때마다 그때의 현재고로 새로 맞춘다), actual_qty는 센 수량(비우면 세지 않은 품목), diff는 차이다. 차이가 있으면 사유가 있어야 확정하고, 마약류·향정 품목은 총괄실장 이상의 다시 세어 확인(rechecked)이 있어야 확정한다.';

create table medipeople.stock_tx (
  id uuid primary key default gen_random_uuid(),
  tx_date date not null,
  item_id uuid not null,
  kind text not null check (kind in ('입고', '출고', '사용', '폐기', '반품', '실사조정', '시술 사용')),
  qty numeric(12, 3) not null,
  delta numeric(12, 3) generated always as (case when kind in ('입고', '실사조정') then qty else -qty end) stored,
  lot_no text,
  expiry_date date,
  dept text,
  memo text,
  source text not null default '직접' check (source in ('직접', '실사', '진료 목록')),
  count_id uuid,
  status text not null default '정상' check (status in ('정상', '취소')),
  cancel_reason text,
  canceled_at timestamptz,
  canceled_by uuid,
  canceled_name text,
  created_at timestamptz not null default now(),
  created_by uuid,
  created_name text,
  constraint stock_tx_item_id_fkey foreign key (item_id) references medipeople.stock_items (id),
  constraint stock_tx_count_id_fkey foreign key (count_id) references medipeople.stock_counts (id),
  -- 실사조정만 음수가 될 수 있다(모자라면 음수, 남으면 양수). 나머지는 0보다 큰 수량을 적고 구분이 더할지 뺄지를 정한다.
  constraint stock_tx_qty_sign_check check ((kind = '실사조정' and qty <> 0) or (kind <> '실사조정' and qty > 0)),
  -- 어디서 생긴 줄인지와 구분이 맞아야 한다
  constraint stock_tx_source_kind_check check (
    (source = '직접' and kind in ('입고', '출고', '사용', '폐기', '반품') and count_id is null)
    or (source = '실사' and kind = '실사조정' and count_id is not null)
    or (source = '진료 목록' and kind = '시술 사용' and count_id is null)
  ),
  -- 제조번호와 유효기간은 입고에만 적는다(적지 않아도 된다)
  constraint stock_tx_lot_inbound_check check (kind = '입고' or (lot_no is null and expiry_date is null)),
  constraint stock_tx_cancel_pair_check check ((status = '취소') = (canceled_at is not null)),
  constraint stock_tx_no_patient_info_check check (not medipeople_private.has_patient_info(memo) and not medipeople_private.has_patient_info(cancel_reason))
);
create index stock_tx_item_date_idx on medipeople.stock_tx (item_id, tx_date);
create index stock_tx_date_idx on medipeople.stock_tx (tx_date);
create index stock_tx_count_idx on medipeople.stock_tx (count_id) where count_id is not null;
create index stock_tx_usage_day_idx on medipeople.stock_tx (tx_date) where source = '진료 목록' and status = '정상';
comment on table medipeople.stock_tx is '재고 기록 한 줄. 현재고는 정상인 줄의 delta를 품목마다 더한 값이다. 입고·출고·사용·폐기·반품은 손으로 넣고(source 직접), 실사조정은 실사를 확정할 때(실사), 시술 사용은 진료 목록으로 뺄 때(진료 목록) 생긴다. 고치지 못하고 취소(status)로 남긴다. 입고 단가는 stock_tx_costs에 따로 둔다.';
comment on column medipeople.stock_tx.qty is '수량. 시술 사용은 시술별 재료 × 그날 건수다.';

create table medipeople.stock_tx_costs (
  tx_id uuid primary key,
  unit_cost numeric(14, 2) not null check (unit_cost >= 0),
  created_at timestamptz not null default now(),
  constraint stock_tx_costs_tx_id_fkey foreign key (tx_id) references medipeople.stock_tx (id)
);
comment on table medipeople.stock_tx_costs is '입고 단가(부가세를 포함해 실제로 낸 금액). 입고를 적는 사람이 넣지만 읽는 것은 단가를 보는 사람뿐이다. 0원(덤으로 받은 것)은 최근 단가를 정할 때 건너뛴다.';

create table medipeople.stock_item_checks (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  book_qty numeric(12, 3) not null,
  actual_qty numeric(12, 3) not null check (actual_qty >= 0),
  note text,
  count_id uuid,
  checked_at timestamptz not null default now(),
  checked_by uuid,
  checked_name text,
  constraint stock_item_checks_item_id_fkey foreign key (item_id) references medipeople.stock_items (id),
  constraint stock_item_checks_count_id_fkey foreign key (count_id) references medipeople.stock_counts (id),
  constraint stock_item_checks_no_patient_info_check check (not medipeople_private.has_patient_info(note))
);
create index stock_item_checks_item_idx on medipeople.stock_item_checks (item_id, checked_at desc);
create index stock_item_checks_count_idx on medipeople.stock_item_checks (count_id) where count_id is not null;
comment on table medipeople.stock_item_checks is '마약류·향정 품목의 관리자 확인. 총괄실장 이상이 실제로 다시 세어 본 수량과 그때의 장부 수량을 남긴다. 재고를 바꾸지 않는다(차이는 재고 실사로 맞춘다). 고치거나 지우지 못한다. 마약류통합관리시스템 보고를 대신하지 않는다.';

create table medipeople.stock_orders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  qty numeric(12, 3) not null check (qty > 0),
  ordered_on date not null,
  memo text,
  status text not null default '발주' check (status in ('발주', '입고', '취소')),
  created_at timestamptz not null default now(),
  created_by uuid,
  created_name text,
  closed_at timestamptz,
  closed_by uuid,
  closed_name text,
  constraint stock_orders_item_id_fkey foreign key (item_id) references medipeople.stock_items (id),
  constraint stock_orders_no_patient_info_check check (not medipeople_private.has_patient_info(memo))
);
create unique index stock_orders_open_key on medipeople.stock_orders (item_id) where status = '발주';
create index stock_orders_item_idx on medipeople.stock_orders (item_id);
comment on table medipeople.stock_orders is '발주함 표시. 발주해 놓은 품목은 발주 필요가 아니라 입고 대기에 보인다. 품목마다 열린 표시(status 발주)는 하나뿐이고, 그 품목의 입고를 넣으면 입고로 닫힌다.';

create table medipeople.stock_item_log (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null,
  action text not null check (action in ('등록', '수정', '다른 이름')),
  before jsonb,
  after jsonb,
  actor uuid default auth.uid(),
  actor_name text,
  created_at timestamptz not null default now(),
  constraint stock_item_log_item_id_fkey foreign key (item_id) references medipeople.stock_items (id)
);
create index stock_item_log_item_idx on medipeople.stock_item_log (item_id, created_at desc);
comment on table medipeople.stock_item_log is '품목 이력. 넣고 고치고 다른 이름을 더할 때마다 고치기 전과 뒤(기준 단가 포함)를 적는다. 단가를 보는 사람만 읽는다. 고치거나 지우지 못한다.';

-- ---------------------------------------------------------------------------
-- 권한(RLS)
-- ---------------------------------------------------------------------------

alter table medipeople.stock_items enable row level security;
alter table medipeople.stock_item_costs enable row level security;
alter table medipeople.stock_counts enable row level security;
alter table medipeople.stock_count_lines enable row level security;
alter table medipeople.stock_tx enable row level security;
alter table medipeople.stock_tx_costs enable row level security;
alter table medipeople.stock_item_checks enable row level security;
alter table medipeople.stock_orders enable row level security;
alter table medipeople.stock_item_log enable row level security;

-- 로그인한 사람은 읽기만 한다. 넣기·고치기·지우기 권한은 주지 않는다(아래의 함수만 쓴다).
revoke all on
  medipeople.stock_items, medipeople.stock_item_costs, medipeople.stock_counts, medipeople.stock_count_lines, medipeople.stock_tx,
  medipeople.stock_tx_costs, medipeople.stock_item_checks, medipeople.stock_orders, medipeople.stock_item_log
  from anon, authenticated;
grant select on
  medipeople.stock_items, medipeople.stock_item_costs, medipeople.stock_counts, medipeople.stock_count_lines, medipeople.stock_tx,
  medipeople.stock_tx_costs, medipeople.stock_item_checks, medipeople.stock_orders, medipeople.stock_item_log
  to authenticated;

-- 수량은 직원 이상이 읽는다(단말기 계정은 읽지 못한다).
create policy stock_items_read on medipeople.stock_items
  for select to authenticated
  using ((select medipeople_private.at_least('staff')));

create policy stock_tx_read on medipeople.stock_tx
  for select to authenticated
  using ((select medipeople_private.at_least('staff')));

create policy stock_counts_read on medipeople.stock_counts
  for select to authenticated
  using ((select medipeople_private.at_least('staff')));

create policy stock_count_lines_read on medipeople.stock_count_lines
  for select to authenticated
  using ((select medipeople_private.at_least('staff')));

create policy stock_item_checks_read on medipeople.stock_item_checks
  for select to authenticated
  using ((select medipeople_private.at_least('staff')));

create policy stock_orders_read on medipeople.stock_orders
  for select to authenticated
  using ((select medipeople_private.at_least('staff')));

-- 금액과 품목 이력은 단가를 보는 사람만 읽는다.
create policy stock_item_costs_read on medipeople.stock_item_costs
  for select to authenticated
  using ((select medipeople_private.stock_cost_ok()));

create policy stock_tx_costs_read on medipeople.stock_tx_costs
  for select to authenticated
  using ((select medipeople_private.stock_cost_ok()));

create policy stock_item_log_read on medipeople.stock_item_log
  for select to authenticated
  using ((select medipeople_private.stock_cost_ok()));

-- ---------------------------------------------------------------------------
-- 안에서만 쓰는 함수(화면이 직접 부르지 못한다)
-- ---------------------------------------------------------------------------

-- 재고 기록을 넣는 사람인지: 실장·팀장 이상, 또는 '재고 입출고' 표시가 있는 직원.
create or replace function medipeople_private.can_stock_write()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select medipeople_private.at_least('manager')
    or (
      medipeople_private.my_role() = 'staff'
      and exists (select 1 from medipeople.accounts a where a.user_id = (select auth.uid()) and 'stock' = any (a.perms))
    )
$$;

-- 요청에 담긴 수량 칸을 읽는다. 칸이 없으면 null, 소수 셋째 자리까지의 숫자가 아니면 오류.
create or replace function medipeople_private.stock_num(j jsonb, k text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_text text := nullif(btrim(coalesce(j ->> k, '')), '');
begin
  if v_text is null then
    return null;
  end if;
  if v_text !~ '^-?[0-9]{1,8}([.][0-9]{1,3})?$' then
    raise exception '수량은 소수 셋째 자리까지의 숫자로 넣어 주세요.' using errcode = 'P0001';
  end if;
  return v_text::numeric;
end
$$;

-- 요청에 담긴 단가 칸을 읽는다. 칸이 없으면 null, 0 이상의 숫자(소수 둘째 자리까지)가 아니면 오류.
create or replace function medipeople_private.stock_money(j jsonb, k text)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_text text := nullif(btrim(coalesce(j ->> k, '')), '');
begin
  if v_text is null then
    return null;
  end if;
  if v_text !~ '^[0-9]{1,11}([.][0-9]{1,2})?$' then
    raise exception '단가는 0 이상의 숫자로 넣어 주세요.' using errcode = 'P0001';
  end if;
  return v_text::numeric;
end
$$;

-- 품목의 현재고: 정상인 재고 기록을 더한 값.
create or replace function medipeople_private.stock_qty(p_item uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(t.delta), 0) from medipeople.stock_tx t where t.item_id = p_item and t.status = '정상'
$$;

-- 그 품목을 센 실사 가운데 가장 늦게 확정한 날. 이 날보다 앞 날짜의 기록은 넣거나 취소하지 못한다.
create or replace function medipeople_private.stock_locked_until(p_item uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select max(c.confirmed_on)
  from medipeople.stock_count_lines l
  join medipeople.stock_counts c on c.id = l.count_id
  where l.item_id = p_item and l.actual_qty is not null and c.status = '확정'
$$;

-- 다른 품목(p_item이 아닌 품목)의 이름이나 다른 이름 가운데 p_names와 같은 것이 있으면 그 품목의 이름을 돌려준다. 띄어쓰기와 대소문자는 가리지 않는다.
create or replace function medipeople_private.stock_name_clash(p_item uuid, p_names text[])
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select i.name
  from medipeople.stock_items i
  where i.id is distinct from p_item
    and exists (
      select 1 from unnest(array[i.name] || i.aliases) n, unnest(p_names) m
      where medipeople_private.stock_name_key(n) = medipeople_private.stock_name_key(m)
    )
  order by i.name
  limit 1
$$;

-- 재고 기록의 잠금: 지우지 못하고, 취소 칸 말고는 고치지 못한다.
--   취소한 줄은 되살리지 못한다. 실사로 맞춘 줄은 취소하지 못한다.
create or replace function medipeople_private.stock_tx_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_skip text[] := array['status', 'cancel_reason', 'canceled_at', 'canceled_by', 'canceled_name', 'delta'];
begin
  if tg_op = 'DELETE' then
    raise exception '재고 기록은 지울 수 없어요. 취소로 남겨 주세요.' using errcode = '42501';
  end if;
  if (to_jsonb(new) - v_skip) is distinct from (to_jsonb(old) - v_skip) then
    raise exception '재고 기록은 고칠 수 없어요. 취소하고 다시 넣어 주세요.' using errcode = '42501';
  end if;
  if old.status = '취소' and new.status = '정상' then
    raise exception '취소한 재고 기록은 되살릴 수 없어요. 다시 넣어 주세요.' using errcode = '42501';
  end if;
  if old.source = '실사' and new.status = '취소' then
    raise exception '실사로 맞춘 줄은 취소할 수 없어요. 새 실사로 맞춰 주세요.' using errcode = '42501';
  end if;
  return new;
end
$$;

-- 실사의 잠금: 지우지 못하고, 확정했거나 취소한 실사는 고치지 못한다.
create or replace function medipeople_private.stock_counts_lock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception '실사는 지울 수 없어요. 취소로 남겨 주세요.' using errcode = '42501';
  end if;
  if old.status <> '작성중' then
    raise exception '확정했거나 취소한 실사는 고칠 수 없어요.' using errcode = '42501';
  end if;
  return new;
end
$$;

-- 실사 줄의 잠금: 지우지 못하고, 작성중인 실사의 줄만 넣고 고친다.
create or replace function medipeople_private.stock_count_lines_lock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if tg_op = 'DELETE' then
    raise exception '실사의 줄은 지울 수 없어요.' using errcode = '42501';
  end if;
  select c.status into v_status from medipeople.stock_counts c where c.id = new.count_id;
  if v_status is distinct from '작성중' or (tg_op = 'UPDATE' and new.count_id <> old.count_id) then
    raise exception '확정했거나 취소한 실사는 고칠 수 없어요.' using errcode = '42501';
  end if;
  return new;
end
$$;

revoke all on function
  medipeople_private.can_stock_write(), medipeople_private.stock_num(jsonb, text), medipeople_private.stock_money(jsonb, text),
  medipeople_private.stock_qty(uuid), medipeople_private.stock_locked_until(uuid),
  medipeople_private.my_name(), medipeople_private.stock_name_clash(uuid, text[]),
  medipeople_private.stock_tx_lock(), medipeople_private.stock_counts_lock(), medipeople_private.stock_count_lines_lock()
  from public, anon, authenticated;
-- 단가를 보는 사람인지는 RLS가 부르므로 로그인한 사람에게 연다.
revoke all on function medipeople_private.stock_cost_ok() from public, anon;
grant execute on function medipeople_private.stock_cost_ok() to authenticated;

create trigger stock_items_touch before update on medipeople.stock_items for each row execute function medipeople_private.touch();
create trigger stock_item_costs_touch before update on medipeople.stock_item_costs for each row execute function medipeople_private.touch();
create trigger stock_count_lines_touch before update on medipeople.stock_count_lines for each row execute function medipeople_private.touch();

create trigger stock_tx_lock before update or delete on medipeople.stock_tx
  for each row execute function medipeople_private.stock_tx_lock();
create trigger stock_tx_costs_frozen before update or delete on medipeople.stock_tx_costs
  for each row execute function medipeople_private.log_frozen();
create trigger stock_counts_lock before update or delete on medipeople.stock_counts
  for each row execute function medipeople_private.stock_counts_lock();
create trigger stock_count_lines_lock before insert or update or delete on medipeople.stock_count_lines
  for each row execute function medipeople_private.stock_count_lines_lock();
create trigger stock_item_checks_frozen before update or delete on medipeople.stock_item_checks
  for each row execute function medipeople_private.log_frozen();
create trigger stock_item_log_frozen before update or delete on medipeople.stock_item_log
  for each row execute function medipeople_private.log_frozen();


-- ---------------------------------------------------------------------------
-- 보기: 현재고와 단가. 읽는 사람의 권한(RLS)을 그대로 따른다.
-- ---------------------------------------------------------------------------

-- 품목마다의 현재고와 합계. 사용량에는 출고·사용·시술 사용만 넣는다(폐기와 반품은 뺀다).
create view medipeople.stock_levels with (security_invoker = true) as
select
  i.id as item_id,
  coalesce(sum(t.delta), 0)::numeric(14, 3) as qty,
  coalesce(sum(t.qty) filter (where t.kind = '입고'), 0)::numeric(14, 3) as in_qty,
  coalesce(sum(t.qty) filter (where t.kind in ('출고', '사용', '폐기', '반품')), 0)::numeric(14, 3) as out_qty,
  coalesce(sum(t.qty) filter (where t.kind = '실사조정'), 0)::numeric(14, 3) as adj_qty,
  coalesce(sum(t.qty) filter (where t.kind = '시술 사용'), 0)::numeric(14, 3) as used_qty,
  coalesce(sum(t.qty) filter (where t.kind in ('출고', '사용', '시술 사용')
    and t.tx_date > (now() at time zone 'Asia/Seoul')::date - 30 and t.tx_date <= (now() at time zone 'Asia/Seoul')::date), 0)::numeric(14, 3) as use30,
  coalesce(sum(t.qty) filter (where t.kind in ('출고', '사용', '시술 사용')
    and t.tx_date > (now() at time zone 'Asia/Seoul')::date - 90 and t.tx_date <= (now() at time zone 'Asia/Seoul')::date), 0)::numeric(14, 3) as use90,
  max(t.tx_date) as last_tx_date
from medipeople.stock_items i
left join medipeople.stock_tx t on t.item_id = i.id and t.status = '정상'
group by i.id;
comment on view medipeople.stock_levels is '품목마다의 현재고(qty)와 입고·출고·실사조정·시술 사용 합계, 최근 30일과 90일의 사용량. 재고 기록의 정상인 줄에서 DB가 센다.';

-- 품목마다의 단가: 0원보다 큰 가장 최근 입고 단가, 없으면 기준 단가. 총괄실장 이상에게만 줄이 보인다.
create view medipeople.stock_costs with (security_invoker = true) as
select
  c.item_id,
  c.base_cost,
  l.unit_cost as last_cost,
  l.tx_date as last_cost_date,
  coalesce(l.unit_cost, c.base_cost, 0) as unit_cost
from medipeople.stock_item_costs c
left join lateral (
  select tc.unit_cost, t.tx_date
  from medipeople.stock_tx t
  join medipeople.stock_tx_costs tc on tc.tx_id = t.id
  where t.item_id = c.item_id and t.kind = '입고' and t.status = '정상' and tc.unit_cost > 0
  order by t.tx_date desc, t.created_at desc
  limit 1
) l on true;
comment on view medipeople.stock_costs is '품목마다의 단가. unit_cost는 0원보다 큰 가장 최근 입고 단가이고, 입고가 없으면 기준 단가다. 재고 금액은 관리용 어림 금액이다(수량 × 이 단가).';

revoke all on medipeople.stock_levels, medipeople.stock_costs from anon, authenticated;
grant select on medipeople.stock_levels, medipeople.stock_costs to authenticated;

-- ---------------------------------------------------------------------------
-- 화면이 부르는 함수
-- ---------------------------------------------------------------------------

-- 품목을 넣거나 고친다. 실장·팀장 이상만 한다. 지우지 않고 사용 안 함(active)으로 둔다.
--   p_data: { name, category, code, spec, unit, min_qty, target_qty, order_unit, vendor_name, vendor_contact, location, controlled, active, memo, aliases, base_cost }
--   마약류·향정 표시는 총괄실장 이상만 바꾼다. 기준 단가는 새 품목에는 넣는 사람이 적고, 그 뒤에는 단가를 보는 사람만 고친다(요청에 base_cost 칸이 없으면 그대로 둔다).
--   aliases(다른 이름)는 요청에 칸이 있을 때만 바꾼다. 다른 품목의 이름이나 다른 이름과 같으면 거절한다(띄어쓰기와 대소문자는 가리지 않는다).
--   분류는 병원 설정의 품목 분류에 있어야 한다('기타'와 이미 그 품목이 쓰는 분류는 된다).
create or replace function medipeople.stock_item_save(p_id uuid, p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean := medipeople_private.at_least('admin');
  v_name text := btrim(coalesce(p_data ->> 'name', ''));
  v_category text := coalesce(nullif(btrim(coalesce(p_data ->> 'category', '')), ''), '기타');
  v_unit text := btrim(coalesce(p_data ->> 'unit', ''));
  v_min numeric := medipeople_private.stock_num(p_data, 'min_qty');
  v_target numeric := medipeople_private.stock_num(p_data, 'target_qty');
  v_order numeric := medipeople_private.stock_num(p_data, 'order_unit');
  v_memo text := nullif(btrim(coalesce(p_data ->> 'memo', '')), '');
  v_cost numeric := medipeople_private.stock_money(p_data, 'base_cost');
  v_aliases text[];
  v_categories jsonb;
  v_clash text;
  v_controlled boolean;
  v_active boolean;
  v_old medipeople.stock_items%rowtype;
  v_new medipeople.stock_items%rowtype;
  v_old_cost numeric;
  v_new_cost numeric;
begin
  if not medipeople_private.at_least('manager') then
    raise exception '품목은 실장·팀장 이상만 넣고 고칠 수 있어요.' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception '품목명을 넣어 주세요.' using errcode = 'P0001';
  end if;
  if v_unit = '' then
    raise exception '단위를 넣어 주세요.' using errcode = 'P0001';
  end if;
  if coalesce(v_min, 0) < 0 or coalesce(v_target, 0) < 0 or coalesce(v_order, 1) < 0 then
    raise exception '숫자 칸은 0 이상으로 넣어 주세요.' using errcode = 'P0001';
  end if;
  if v_order = 0 then
    raise exception '발주 단위는 0보다 크게 넣거나 비워 주세요.' using errcode = 'P0001';
  end if;
  if v_min is not null and v_target is not null and v_target > 0 and v_target < v_min then
    raise exception '적정 재고가 최소 재고보다 작아요.' using errcode = 'P0001';
  end if;
  if medipeople_private.has_patient_info(v_memo) then
    raise exception '전화번호나 주민등록번호 모양의 글자가 있어요. 재고에는 환자의 이름과 연락처를 적지 않아요.' using errcode = 'P0001';
  end if;
  if p_id is not null then
    select * into v_old from medipeople.stock_items i where i.id = p_id for update;
    if not found then
      raise exception '품목을 찾지 못했어요.' using errcode = 'P0001';
    end if;
  end if;
  select s.data -> 'stock' -> 'categories' into v_categories from medipeople.hospital_settings s where s.id = 1;
  if v_category <> '기타' and v_category is distinct from v_old.category
    and jsonb_typeof(v_categories) = 'array' and not (v_categories ? v_category) then
    raise exception '병원 설정에 없는 분류예요(%). 병원 설정의 재고 탭에서 분류를 먼저 더해 주세요.', v_category using errcode = 'P0001';
  end if;
  if p_data ? 'aliases' then
    if jsonb_typeof(p_data -> 'aliases') <> 'array' then
      raise exception '다른 이름을 확인해 주세요.' using errcode = 'P0001';
    end if;
    select coalesce(array_agg(x order by o), '{}') into v_aliases
      from (
        select distinct on (medipeople_private.stock_name_key(btrim(e))) btrim(e) as x, o
        from jsonb_array_elements_text(p_data -> 'aliases') with ordinality as t(e, o)
        where btrim(e) <> ''
        order by medipeople_private.stock_name_key(btrim(e)), o
      ) d;
    if exists (select 1 from unnest(v_aliases) a where length(a) > 80) or cardinality(v_aliases) > 30 then
      raise exception '다른 이름은 80자까지, 30개까지 넣을 수 있어요.' using errcode = 'P0001';
    end if;
    if exists (select 1 from unnest(v_aliases) a where medipeople_private.stock_name_key(a) = medipeople_private.stock_name_key(v_name)) then
      raise exception '다른 이름에 품목명과 같은 이름이 있어요.' using errcode = 'P0001';
    end if;
  else
    v_aliases := coalesce(v_old.aliases, '{}');
  end if;
  v_clash := medipeople_private.stock_name_clash(p_id, array[v_name] || v_aliases);
  if v_clash is not null then
    raise exception '''%'' 품목이 이미 쓰는 이름이 있어요(띄어쓰기와 대소문자는 가리지 않아요).', v_clash using errcode = 'P0001';
  end if;

  if p_id is null then
    v_controlled := coalesce((p_data ->> 'controlled')::boolean, false);
    v_active := coalesce((p_data ->> 'active')::boolean, true);
    if v_controlled and not v_admin then
      raise exception '마약류·향정 표시는 총괄실장 이상만 바꿀 수 있어요.' using errcode = '42501';
    end if;
    begin
      insert into medipeople.stock_items (
        name, category, code, spec, unit, min_qty, target_qty, order_unit,
        vendor_name, vendor_contact, location, controlled, active, memo, aliases, updated_by, updated_name)
      values (
        v_name, v_category, nullif(btrim(coalesce(p_data ->> 'code', '')), ''), nullif(btrim(coalesce(p_data ->> 'spec', '')), ''), v_unit,
        v_min, v_target, v_order,
        nullif(btrim(coalesce(p_data ->> 'vendor_name', '')), ''), nullif(btrim(coalesce(p_data ->> 'vendor_contact', '')), ''),
        nullif(btrim(coalesce(p_data ->> 'location', '')), ''), v_controlled, v_active, v_memo, v_aliases, (select auth.uid()), medipeople_private.my_name())
      returning * into v_new;
    exception when unique_violation then
      raise exception '같은 이름의 품목이 이미 있어요.' using errcode = 'P0001';
    end;
    insert into medipeople.stock_item_costs (item_id, base_cost, updated_by, updated_name)
      values (v_new.id, coalesce(v_cost, 0), (select auth.uid()), medipeople_private.my_name());
    insert into medipeople.stock_item_log (item_id, action, after, actor, actor_name)
      values (v_new.id, '등록', to_jsonb(v_new) || jsonb_build_object('base_cost', coalesce(v_cost, 0)), (select auth.uid()), medipeople_private.my_name());
    return v_new.id;
  end if;

  v_controlled := coalesce((p_data ->> 'controlled')::boolean, v_old.controlled);
  v_active := coalesce((p_data ->> 'active')::boolean, v_old.active);
  if v_controlled <> v_old.controlled and not v_admin then
    raise exception '마약류·향정 표시는 총괄실장 이상만 바꿀 수 있어요.' using errcode = '42501';
  end if;
  select c.base_cost into v_old_cost from medipeople.stock_item_costs c where c.item_id = p_id;
  v_new_cost := coalesce(v_old_cost, 0);
  if p_data ? 'base_cost' and coalesce(v_cost, 0) <> coalesce(v_old_cost, 0) then
    if not medipeople_private.stock_cost_ok() then
      raise exception '기준 단가는 단가를 보는 사람만 고칠 수 있어요.' using errcode = '42501';
    end if;
    v_new_cost := coalesce(v_cost, 0);
  end if;
  begin
    update medipeople.stock_items i set
      name = v_name, category = v_category, code = nullif(btrim(coalesce(p_data ->> 'code', '')), ''), spec = nullif(btrim(coalesce(p_data ->> 'spec', '')), ''),
      unit = v_unit, min_qty = v_min, target_qty = v_target, order_unit = v_order,
      vendor_name = nullif(btrim(coalesce(p_data ->> 'vendor_name', '')), ''), vendor_contact = nullif(btrim(coalesce(p_data ->> 'vendor_contact', '')), ''),
      location = nullif(btrim(coalesce(p_data ->> 'location', '')), ''), controlled = v_controlled, active = v_active, memo = v_memo, aliases = v_aliases,
      updated_name = medipeople_private.my_name()
      where i.id = p_id
      returning * into v_new;
  exception when unique_violation then
    raise exception '같은 이름의 품목이 이미 있어요.' using errcode = 'P0001';
  end;
  if v_old_cost is null then
    insert into medipeople.stock_item_costs (item_id, base_cost, updated_by, updated_name)
      values (p_id, v_new_cost, (select auth.uid()), medipeople_private.my_name());
  elsif v_new_cost <> v_old_cost then
    update medipeople.stock_item_costs c set base_cost = v_new_cost, updated_name = medipeople_private.my_name() where c.item_id = p_id;
  end if;
  insert into medipeople.stock_item_log (item_id, action, before, after, actor, actor_name)
    values (p_id, '수정', to_jsonb(v_old) || jsonb_build_object('base_cost', coalesce(v_old_cost, 0)),
      to_jsonb(v_new) || jsonb_build_object('base_cost', v_new_cost), (select auth.uid()), medipeople_private.my_name());
  return p_id;
end
$$;

-- 재고 기록을 넣는다(한 번에 여러 줄). 실장·팀장 이상과 '재고 입출고' 직원이 한다.
--   p_rows: [{ tx_date, item_id, kind, qty, unit_cost, lot_no, expiry_date, dept, memo }]
--   구분은 입고·출고·사용·폐기·반품뿐이다(실사조정은 실사를 확정할 때만 생긴다). 단가·제조번호·유효기간은 입고에만 적고, 적지 않아도 된다.
--   장부가 0보다 작아져도 막지 않는다(화면이 알려 준다). 입고를 넣으면 그 품목의 발주함 표시가 입고로 닫힌다.
create or replace function medipeople.stock_tx_add(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_row jsonb;
  v_date date;
  v_item uuid;
  v_kind text;
  v_qty numeric;
  v_cost numeric;
  v_lot text;
  v_expiry date;
  v_memo text;
  v_lock date;
  v_name text;
  v_active boolean;
  v_id uuid;
  v_count integer := 0;
begin
  if not medipeople_private.can_stock_write() then
    raise exception '재고 기록을 넣을 권한이 없어요.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception '넣을 기록이 없어요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception '한 번에 500줄까지 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    begin
      v_date := (v_row ->> 'tx_date')::date;
    exception when others then
      v_date := null;
    end;
    if v_date is null then
      raise exception '날짜를 넣어 주세요.' using errcode = 'P0001';
    end if;
    if v_date > v_today then
      raise exception '오늘보다 뒤의 날짜에는 기록을 넣을 수 없어요.' using errcode = 'P0001';
    end if;
    v_item := nullif(v_row ->> 'item_id', '')::uuid;
    select i.name, i.active into v_name, v_active from medipeople.stock_items i where i.id = v_item;
    if not found then
      raise exception '품목을 골라 주세요.' using errcode = 'P0001';
    end if;
    if not v_active then
      raise exception '쓰지 않는 품목이에요(%). 품목 관리에서 다시 켠 뒤 넣어 주세요.', v_name using errcode = 'P0001';
    end if;
    v_kind := coalesce(v_row ->> 'kind', '');
    if v_kind not in ('입고', '출고', '사용', '폐기', '반품') then
      raise exception '구분을 확인해 주세요. 실사조정은 재고 실사에서 확정할 때만 생겨요.' using errcode = 'P0001';
    end if;
    v_qty := medipeople_private.stock_num(v_row, 'qty');
    if v_qty is null or v_qty <= 0 then
      raise exception '수량은 0보다 큰 숫자로 넣어 주세요.' using errcode = 'P0001';
    end if;
    v_cost := medipeople_private.stock_money(v_row, 'unit_cost');
    v_lot := nullif(btrim(coalesce(v_row ->> 'lot_no', '')), '');
    begin
      v_expiry := nullif(v_row ->> 'expiry_date', '')::date;
    exception when others then
      raise exception '유효기간을 날짜로 넣어 주세요.' using errcode = 'P0001';
    end;
    if v_kind <> '입고' and (v_cost is not null or v_lot is not null or v_expiry is not null) then
      raise exception '단가, 제조번호, 유효기간은 입고에만 적어요.' using errcode = 'P0001';
    end if;
    v_memo := nullif(btrim(coalesce(v_row ->> 'memo', '')), '');
    if medipeople_private.has_patient_info(v_memo) then
      raise exception '전화번호나 주민등록번호 모양의 글자가 있어요. 재고 기록에는 환자의 이름과 연락처를 적지 않아요.' using errcode = 'P0001';
    end if;
    v_lock := medipeople_private.stock_locked_until(v_item);
    if v_lock is not null and v_date < v_lock then
      raise exception '%에 실사를 확정한 품목이에요(%). 그보다 앞 날짜의 기록은 넣을 수 없어요. 실사가 그때의 차이를 이미 맞췄어요.', to_char(v_lock, 'YYYY-MM-DD'), v_name using errcode = '42501';
    end if;
    insert into medipeople.stock_tx (tx_date, item_id, kind, qty, lot_no, expiry_date, dept, memo, source, created_by, created_name)
      values (v_date, v_item, v_kind, v_qty, v_lot, v_expiry, nullif(btrim(coalesce(v_row ->> 'dept', '')), ''), v_memo, '직접',
        (select auth.uid()), medipeople_private.my_name())
      returning id into v_id;
    if v_kind = '입고' then
      if v_cost is not null then
        insert into medipeople.stock_tx_costs (tx_id, unit_cost) values (v_id, v_cost);
      end if;
      update medipeople.stock_orders o
        set status = '입고', closed_at = now(), closed_by = (select auth.uid()), closed_name = medipeople_private.my_name()
        where o.item_id = v_item and o.status = '발주';
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;

-- 손으로 넣은 재고 기록을 취소한다. 사유를 적어야 한다. '재고 입출고' 직원은 자기가 넣은 줄만 취소한다.
--   진료 목록으로 뺀 줄도 같은 길로 취소한다. 실사로 맞춘 줄은 새 실사로 바로잡는다.
create or replace function medipeople.stock_tx_cancel(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_old medipeople.stock_tx%rowtype;
  v_lock date;
begin
  if not medipeople_private.can_stock_write() then
    raise exception '재고 기록을 취소할 권한이 없어요.' using errcode = '42501';
  end if;
  select * into v_old from medipeople.stock_tx t where t.id = p_id for update;
  if not found then
    raise exception '재고 기록을 찾지 못했어요.' using errcode = 'P0001';
  end if;

  if v_old.source = '실사' then
    raise exception '실사로 맞춘 줄은 취소할 수 없어요. 새 실사로 맞춰 주세요.' using errcode = 'P0001';
  end if;
  if v_old.status = '취소' then
    raise exception '이미 취소한 기록이에요.' using errcode = 'P0001';
  end if;
  if not medipeople_private.at_least('manager') and v_old.created_by is distinct from (select auth.uid()) then
    raise exception '다른 사람이 넣은 기록은 실장·팀장 이상만 취소할 수 있어요.' using errcode = '42501';
  end if;
  if v_reason = '' then
    raise exception '취소하는 사유를 적어 주세요.' using errcode = 'P0001';
  end if;
  if medipeople_private.has_patient_info(v_reason) then
    raise exception '전화번호나 주민등록번호 모양의 글자가 있어요. 재고 기록에는 환자의 이름과 연락처를 적지 않아요.' using errcode = 'P0001';
  end if;
  v_lock := medipeople_private.stock_locked_until(v_old.item_id);
  if v_lock is not null and v_old.tx_date < v_lock then
    raise exception '%에 실사를 확정한 품목이에요. 그보다 앞 날짜의 기록은 취소할 수 없어요. 실사가 그때의 차이를 이미 맞췄어요.', to_char(v_lock, 'YYYY-MM-DD') using errcode = '42501';
  end if;
  update medipeople.stock_tx t
    set status = '취소', cancel_reason = v_reason, canceled_at = now(), canceled_by = (select auth.uid()), canceled_name = medipeople_private.my_name()
    where t.id = p_id;
end
$$;

-- 실사를 시작한다. 사용 중인 품목을 모두 줄로 넣고 장부 수량을 그때의 현재고로 채운다. 작성중인 실사는 한 번에 하나다.
create or replace function medipeople.stock_count_start(p_memo text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_memo text := nullif(btrim(coalesce(p_memo, '')), '');
  v_id uuid;
begin
  if not medipeople_private.can_stock_write() then
    raise exception '재고 실사를 시작할 권한이 없어요.' using errcode = '42501';
  end if;
  if medipeople_private.has_patient_info(v_memo) then
    raise exception '전화번호나 주민등록번호 모양의 글자가 있어요. 재고에는 환자의 이름과 연락처를 적지 않아요.' using errcode = 'P0001';
  end if;
  if exists (select 1 from medipeople.stock_counts c where c.status = '작성중') then
    raise exception '작성 중인 실사가 있어요. 그 실사를 확정하거나 취소한 뒤에 새로 시작해 주세요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from medipeople.stock_items i where i.active) then
    raise exception '사용 중인 품목이 없어요. 품목 관리에서 품목을 먼저 넣어 주세요.' using errcode = 'P0001';
  end if;
  insert into medipeople.stock_counts (count_date, memo, created_by, created_name)
    values ((now() at time zone 'Asia/Seoul')::date, v_memo, (select auth.uid()), medipeople_private.my_name())
    returning id into v_id;
  insert into medipeople.stock_count_lines (count_id, item_id, book_qty, updated_by, updated_name)
    select v_id, i.id, medipeople_private.stock_qty(i.id), (select auth.uid()), medipeople_private.my_name()
    from medipeople.stock_items i
    where i.active;
  return v_id;
end
$$;

-- 실사에 센 수량과 사유를 적는다(중간 저장). 저장할 때마다 모든 줄의 장부 수량을 지금의 현재고로 새로 맞춘다.
--   p_lines: [{ item_id, actual_qty, reason }]. actual_qty를 비우면 세지 않은 품목이다.
--   센 수량이나 장부 수량이 바뀐 줄은 다시 세어 확인(rechecked)을 지운다.
create or replace function medipeople.stock_count_save(p_id uuid, p_lines jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_line jsonb;
  v_item uuid;
  v_actual numeric;
  v_reason text;
begin
  if not medipeople_private.can_stock_write() then
    raise exception '재고 실사를 적을 권한이 없어요.' using errcode = '42501';
  end if;
  select c.status into v_status from medipeople.stock_counts c where c.id = p_id for update;
  if not found then
    raise exception '실사를 찾지 못했어요.' using errcode = 'P0001';
  end if;
  if v_status <> '작성중' then
    raise exception '확정했거나 취소한 실사는 고칠 수 없어요.' using errcode = '42501';
  end if;
  if p_lines is not null and jsonb_typeof(p_lines) <> 'array' then
    raise exception '실사 내용을 확인해 주세요.' using errcode = 'P0001';
  end if;
  for v_line in select * from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) loop
    v_item := nullif(v_line ->> 'item_id', '')::uuid;
    v_actual := medipeople_private.stock_num(v_line, 'actual_qty');
    v_reason := nullif(btrim(coalesce(v_line ->> 'reason', '')), '');
    if v_actual < 0 then
      raise exception '실제 수량이 0보다 작아요.' using errcode = 'P0001';
    end if;
    if medipeople_private.has_patient_info(v_reason) then
      raise exception '전화번호나 주민등록번호 모양의 글자가 있어요. 재고에는 환자의 이름과 연락처를 적지 않아요.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from medipeople.stock_items i where i.id = v_item) then
      raise exception '품목을 찾지 못했어요.' using errcode = 'P0001';
    end if;
    insert into medipeople.stock_count_lines as l (count_id, item_id, book_qty, actual_qty, reason, updated_by, updated_name)
      values (p_id, v_item, medipeople_private.stock_qty(v_item), v_actual, v_reason, (select auth.uid()), medipeople_private.my_name())
      on conflict (count_id, item_id) do update set
        actual_qty = excluded.actual_qty,
        reason = excluded.reason,
        rechecked_at = case when l.actual_qty is distinct from excluded.actual_qty then null else l.rechecked_at end,
        rechecked_by = case when l.actual_qty is distinct from excluded.actual_qty then null else l.rechecked_by end,
        rechecked_name = case when l.actual_qty is distinct from excluded.actual_qty then null else l.rechecked_name end,
        updated_name = medipeople_private.my_name();
  end loop;
  update medipeople.stock_count_lines l
    set book_qty = medipeople_private.stock_qty(l.item_id), rechecked_at = null, rechecked_by = null, rechecked_name = null
    where l.count_id = p_id and l.book_qty <> medipeople_private.stock_qty(l.item_id);
end
$$;

-- 실사의 한 줄을 '다시 세어 확인했어요'로 표시하거나 푼다. 총괄실장 이상만 한다. 마약류·향정 품목에 차이가 있으면 이 표시가 있어야 확정한다.
create or replace function medipeople.stock_count_recheck(p_line_id uuid, p_on boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line medipeople.stock_count_lines%rowtype;
begin
  if not medipeople_private.at_least('admin') then
    raise exception '다시 세어 확인은 총괄실장 이상만 할 수 있어요.' using errcode = '42501';
  end if;
  select * into v_line from medipeople.stock_count_lines l where l.id = p_line_id for update;
  if not found then
    raise exception '실사의 줄을 찾지 못했어요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from medipeople.stock_counts c where c.id = v_line.count_id and c.status = '작성중') then
    raise exception '확정했거나 취소한 실사는 고칠 수 없어요.' using errcode = '42501';
  end if;
  if coalesce(p_on, true) then
    if v_line.actual_qty is null then
      raise exception '실제 수량을 먼저 적고 저장해 주세요.' using errcode = 'P0001';
    end if;
    update medipeople.stock_count_lines l
      set rechecked_at = now(), rechecked_by = (select auth.uid()), rechecked_name = medipeople_private.my_name()
      where l.id = p_line_id;
  else
    update medipeople.stock_count_lines l set rechecked_at = null, rechecked_by = null, rechecked_name = null where l.id = p_line_id;
  end if;
end
$$;

-- 실사를 확정한다. 실장·팀장 이상만 한다. 센 품목의 차이만큼 오늘 날짜로 '실사조정' 줄을 만든다. 만든 줄의 수를 돌려준다.
--   센 품목이 하나는 있어야 하고, 차이가 있는 줄은 사유가, 마약류·향정 품목에 차이가 있으면 총괄실장 이상의 다시 세어 확인이 있어야 한다.
--   실사를 적은 뒤에 재고 기록이 더 들어와 장부 수량이 달라졌으면 확정하지 않는다(다시 저장하면 장부 수량이 새로 맞춰진다).
create or replace function medipeople.stock_count_confirm(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_status text;
  v_name text;
  v_count integer;
begin
  if not medipeople_private.at_least('manager') then
    raise exception '실사 확정은 실장·팀장 이상만 할 수 있어요.' using errcode = '42501';
  end if;
  select c.status into v_status from medipeople.stock_counts c where c.id = p_id for update;
  if not found then
    raise exception '실사를 찾지 못했어요.' using errcode = 'P0001';
  end if;
  if v_status <> '작성중' then
    raise exception '이미 확정했거나 취소한 실사예요.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from medipeople.stock_count_lines l where l.count_id = p_id and l.actual_qty is not null) then
    raise exception '실제 수량을 적은 품목이 없어요. 센 수량을 적고 저장한 뒤 확정해 주세요.' using errcode = 'P0001';
  end if;
  select i.name into v_name
    from medipeople.stock_count_lines l join medipeople.stock_items i on i.id = l.item_id
    where l.count_id = p_id and l.actual_qty is not null and l.book_qty <> medipeople_private.stock_qty(l.item_id)
    order by i.name limit 1;
  if v_name is not null then
    raise exception '실사를 적은 뒤에 재고 기록이 바뀐 품목이 있어요(%). 실사를 다시 저장해 장부 수량을 새로 맞춘 뒤 확정해 주세요.', v_name using errcode = 'P0001';
  end if;
  select i.name into v_name
    from medipeople.stock_count_lines l join medipeople.stock_items i on i.id = l.item_id
    where l.count_id = p_id and l.actual_qty is not null and l.diff <> 0 and length(btrim(coalesce(l.reason, ''))) = 0
    order by i.name limit 1;
  if v_name is not null then
    raise exception '차이가 있는 품목에 차이 사유를 적어 주세요(%).', v_name using errcode = 'P0001';
  end if;
  select i.name into v_name
    from medipeople.stock_count_lines l join medipeople.stock_items i on i.id = l.item_id
    where l.count_id = p_id and l.actual_qty is not null and l.diff <> 0 and i.controlled and l.rechecked_at is null
    order by i.name limit 1;
  if v_name is not null then
    raise exception '마약류·향정 품목에 차이가 있어요(%). 총괄실장 이상이 다시 세어 확인한 뒤에 확정할 수 있어요.', v_name using errcode = 'P0001';
  end if;

  insert into medipeople.stock_tx (tx_date, item_id, kind, qty, memo, source, count_id, created_by, created_name)
    select v_today, l.item_id, '실사조정', l.diff, l.reason, '실사', p_id, (select auth.uid()), medipeople_private.my_name()
    from medipeople.stock_count_lines l
    where l.count_id = p_id and l.actual_qty is not null and l.diff <> 0;
  get diagnostics v_count = row_count;
  insert into medipeople.stock_item_checks (item_id, book_qty, actual_qty, note, count_id, checked_at, checked_by, checked_name)
    select l.item_id, l.book_qty, l.actual_qty, '재고 실사에서 다시 세어 확인', p_id, l.rechecked_at, l.rechecked_by, l.rechecked_name
    from medipeople.stock_count_lines l join medipeople.stock_items i on i.id = l.item_id
    where l.count_id = p_id and l.actual_qty is not null and i.controlled and l.rechecked_at is not null;
  update medipeople.stock_counts c
    set status = '확정', confirmed_on = v_today, confirmed_at = now(), confirmed_by = (select auth.uid()), confirmed_name = medipeople_private.my_name()
    where c.id = p_id;
  return v_count;
end
$$;

-- 작성중인 실사를 취소한다. 재고는 바뀌지 않는다.
create or replace function medipeople.stock_count_cancel(p_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_status text;
begin
  if not medipeople_private.can_stock_write() then
    raise exception '재고 실사를 취소할 권한이 없어요.' using errcode = '42501';
  end if;
  select c.status into v_status from medipeople.stock_counts c where c.id = p_id for update;
  if not found then
    raise exception '실사를 찾지 못했어요.' using errcode = 'P0001';
  end if;
  if v_status <> '작성중' then
    raise exception '확정했거나 취소한 실사는 취소할 수 없어요.' using errcode = 'P0001';
  end if;
  if medipeople_private.has_patient_info(v_reason) then
    raise exception '전화번호나 주민등록번호 모양의 글자가 있어요. 재고에는 환자의 이름과 연락처를 적지 않아요.' using errcode = 'P0001';
  end if;
  update medipeople.stock_counts c
    set status = '취소', canceled_at = now(), canceled_by = (select auth.uid()), canceled_name = medipeople_private.my_name(), cancel_reason = v_reason
    where c.id = p_id;
end
$$;

-- 마약류·향정 품목의 관리자 확인을 남긴다. 총괄실장 이상만 한다. 실제로 다시 세어 본 수량을 적고, 그때의 장부 수량을 함께 남긴다.
--   재고는 바꾸지 않는다. 차이가 있으면 재고 실사로 맞춘다.
create or replace function medipeople.stock_item_check(p_item uuid, p_actual numeric, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_controlled boolean;
  v_id uuid;
begin
  if not medipeople_private.at_least('admin') then
    raise exception '관리자 확인은 총괄실장 이상만 할 수 있어요.' using errcode = '42501';
  end if;
  select i.controlled into v_controlled from medipeople.stock_items i where i.id = p_item;
  if not found then
    raise exception '품목을 찾지 못했어요.' using errcode = 'P0001';
  end if;
  if not v_controlled then
    raise exception '마약류·향정으로 표시한 품목만 관리자 확인을 남겨요.' using errcode = 'P0001';
  end if;
  if p_actual is null or p_actual < 0 or p_actual > 99999999 or round(p_actual, 3) <> p_actual then
    raise exception '다시 센 수량을 0 이상의 숫자로 넣어 주세요.' using errcode = 'P0001';
  end if;
  if medipeople_private.has_patient_info(v_note) then
    raise exception '전화번호나 주민등록번호 모양의 글자가 있어요. 재고에는 환자의 이름과 연락처를 적지 않아요.' using errcode = 'P0001';
  end if;
  insert into medipeople.stock_item_checks (item_id, book_qty, actual_qty, note, checked_by, checked_name)
    values (p_item, medipeople_private.stock_qty(p_item), p_actual, v_note, (select auth.uid()), medipeople_private.my_name())
    returning id into v_id;
  return v_id;
end
$$;

-- 발주함 표시를 남긴다(한 번에 여러 품목). 이미 열린 표시가 있는 품목은 수량과 날짜를 새로 적는다. 표시한 품목의 수를 돌려준다.
--   p_rows: [{ item_id, qty, memo }]
create or replace function medipeople.stock_order_mark(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_row jsonb;
  v_item uuid;
  v_qty numeric;
  v_memo text;
  v_count integer := 0;
begin
  if not medipeople_private.can_stock_write() then
    raise exception '발주함 표시를 남길 권한이 없어요.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception '발주할 품목을 골라 주세요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception '한 번에 500줄까지 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_item := nullif(v_row ->> 'item_id', '')::uuid;
    v_qty := medipeople_private.stock_num(v_row, 'qty');
    v_memo := nullif(btrim(coalesce(v_row ->> 'memo', '')), '');
    if not exists (select 1 from medipeople.stock_items i where i.id = v_item) then
      raise exception '품목을 찾지 못했어요.' using errcode = 'P0001';
    end if;
    if v_qty is null or v_qty <= 0 then
      raise exception '발주 수량은 0보다 큰 숫자로 넣어 주세요.' using errcode = 'P0001';
    end if;
    if medipeople_private.has_patient_info(v_memo) then
      raise exception '전화번호나 주민등록번호 모양의 글자가 있어요. 재고에는 환자의 이름과 연락처를 적지 않아요.' using errcode = 'P0001';
    end if;
    update medipeople.stock_orders o
      set qty = v_qty, ordered_on = v_today, memo = v_memo, created_at = now(), created_by = (select auth.uid()), created_name = medipeople_private.my_name()
      where o.item_id = v_item and o.status = '발주';
    if not found then
      insert into medipeople.stock_orders (item_id, qty, ordered_on, memo, created_by, created_name)
        values (v_item, v_qty, v_today, v_memo, (select auth.uid()), medipeople_private.my_name());
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;

-- 발주함 표시를 닫는다. p_status는 '입고'(받았음) 또는 '취소'(발주를 거둠)다.
--   이미 닫힌 표시면 아무 일도 하지 않고 false를 돌려준다(입고를 넣으면 stock_tx_add가 먼저 닫는다). 닫았으면 true.
create or replace function medipeople.stock_order_close(p_id uuid, p_status text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not medipeople_private.can_stock_write() then
    raise exception '발주함 표시를 바꿀 권한이 없어요.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('입고', '취소') then
    raise exception '입고나 취소 가운데 하나를 골라 주세요.' using errcode = 'P0001';
  end if;
  update medipeople.stock_orders o
    set status = p_status, closed_at = now(), closed_by = (select auth.uid()), closed_name = medipeople_private.my_name()
    where o.id = p_id and o.status = '발주';
  if found then
    return true;
  end if;
  if not exists (select 1 from medipeople.stock_orders o where o.id = p_id) then
    raise exception '발주함 표시를 찾지 못했어요.' using errcode = 'P0001';
  end if;
  return false;
end
$$;

-- 품목에 다른 이름을 더한다(거래명세서 등에 다르게 적힌 이름). 재고를 적는 사람이 한다.
--   띄어쓰기와 대소문자를 빼고 견주어, 이미 그 품목의 이름이면 아무 일도 하지 않는다. 다른 품목의 이름이나 다른 이름과 같으면 거절한다.
create or replace function medipeople.stock_item_alias_add(p_item uuid, p_alias text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alias text := btrim(coalesce(p_alias, ''));
  v_key text := medipeople_private.stock_name_key(p_alias);
  v_old medipeople.stock_items%rowtype;
  v_clash text;
begin
  if not medipeople_private.can_stock_write() then
    raise exception '다른 이름을 더할 권한이 없어요.' using errcode = '42501';
  end if;
  if v_alias = '' or length(v_alias) > 80 then
    raise exception '다른 이름은 1자에서 80자까지 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  if medipeople_private.has_patient_info(v_alias) then
    raise exception '전화번호나 주민등록번호 모양의 글자가 있어요.' using errcode = 'P0001';
  end if;
  select * into v_old from medipeople.stock_items i where i.id = p_item for update;
  if not found then
    raise exception '품목을 찾지 못했어요.' using errcode = 'P0001';
  end if;
  if medipeople_private.stock_name_key(v_old.name) = v_key
    or exists (select 1 from unnest(v_old.aliases) a where medipeople_private.stock_name_key(a) = v_key) then
    return;
  end if;
  v_clash := medipeople_private.stock_name_clash(p_item, array[v_alias]);
  if v_clash is not null then
    raise exception '''%'' 품목이 이미 쓰는 이름이에요.', v_clash using errcode = 'P0001';
  end if;
  update medipeople.stock_items i
    set aliases = i.aliases || v_alias, updated_name = medipeople_private.my_name()
    where i.id = p_item;
  insert into medipeople.stock_item_log (item_id, action, before, after, actor, actor_name)
    values (p_item, '다른 이름', jsonb_build_object('aliases', v_old.aliases), jsonb_build_object('aliases', v_old.aliases || v_alias), (select auth.uid()), medipeople_private.my_name());
end
$$;

revoke all on function
  medipeople.stock_item_save(uuid, jsonb),
  medipeople.stock_tx_add(jsonb),
  medipeople.stock_tx_cancel(uuid, text),
  medipeople.stock_count_start(text),
  medipeople.stock_count_save(uuid, jsonb),
  medipeople.stock_count_recheck(uuid, boolean),
  medipeople.stock_count_confirm(uuid),
  medipeople.stock_count_cancel(uuid, text),
  medipeople.stock_item_check(uuid, numeric, text),
  medipeople.stock_order_mark(jsonb),
  medipeople.stock_order_close(uuid, text),
  medipeople.stock_item_alias_add(uuid, text)
  from public, anon;
grant execute on function
  medipeople.stock_item_save(uuid, jsonb),
  medipeople.stock_tx_add(jsonb),
  medipeople.stock_tx_cancel(uuid, text),
  medipeople.stock_count_start(text),
  medipeople.stock_count_save(uuid, jsonb),
  medipeople.stock_count_recheck(uuid, boolean),
  medipeople.stock_count_confirm(uuid),
  medipeople.stock_count_cancel(uuid, text),
  medipeople.stock_item_check(uuid, numeric, text),
  medipeople.stock_order_mark(jsonb),
  medipeople.stock_order_close(uuid, text),
  medipeople.stock_item_alias_add(uuid, text)
  to authenticated;

-- ---------------------------------------------------------------------------
-- 병원 설정의 재고 규정 지킴 장치
-- ---------------------------------------------------------------------------

-- 단가와 재고 금액을 보는 사람(stock.cost_viewer)은 대표원장만 바꾼다. 총괄실장이 자기를 빼고 '대표원장만'으로 바꾸거나 되돌리지 못하게 한다.
--   설치 도구(로그인한 사람 없이 관리 키로 부르는 길)는 막지 않는다.
create or replace function medipeople_private.hospital_settings_stock_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
    and coalesce(new.data -> 'stock' ->> 'cost_viewer', 'admin') is distinct from coalesce(old.data -> 'stock' ->> 'cost_viewer', 'admin')
    and medipeople_private.my_role() is distinct from 'owner' then
    raise exception '단가와 재고 금액을 보는 사람은 대표원장만 바꿀 수 있어요.' using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function medipeople_private.hospital_settings_stock_guard() from public, anon, authenticated;

drop trigger if exists hospital_settings_stock_guard on medipeople.hospital_settings;
create trigger hospital_settings_stock_guard before update on medipeople.hospital_settings
  for each row execute function medipeople_private.hospital_settings_stock_guard();

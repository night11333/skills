-- 재고관리 스킬 2: 시술별 재료와 진료 목록으로 빼기
-- 매출 기능 없이 쓰는 시술 목록(stock_treatments)과 시술 1건에 쓰는 재료(treatment_materials)를 만든다.
-- 진료 목록 파일에서 센 시술 건수 × 재료로 '시술 사용' 줄을 넣는 함수(stock_usage_add)도 여기 있다. 계산은 화면(src/domain/usageImport.ts)이 하고,
--   이 함수는 권한, 날짜, 실사 잠금, 같은 날짜를 두 번 빼는지를 본다.
-- 권한: 시술과 재료는 직원 이상이 읽고, 실장·팀장 이상이 넣고 고친다. 진료 목록으로 빼기는 재고를 적는 사람이 한다.
-- 시술은 지우지 않고 '쓰지 않음'(active)으로 둔다. 재료를 고쳐도 이미 뺀 재고 기록은 바뀌지 않는다.

create table medipeople.stock_treatments (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 60),
  -- 같은 시술인지 볼 때 쓰는 열쇠: 띄어쓰기와 대소문자를 뺀 이름
  name_key text generated always as (medipeople_private.stock_name_key(name)) stored,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_name text,
  constraint stock_treatments_name_key_key unique (name_key),
  constraint stock_treatments_no_patient_info_check check (not medipeople_private.has_patient_info(name))
);
comment on table medipeople.stock_treatments is '재고에서 쓰는 시술 목록. 진료 목록의 진료 항목과 이름(띄어쓰기·대소문자 무시)으로 맞춘다. 매출의 시술·가격표와 따로 둔다. 지우지 않고 active를 끈다.';

create table medipeople.treatment_materials (
  id uuid primary key default gen_random_uuid(),
  treatment_id uuid not null,
  item_id uuid not null,
  qty numeric(12, 3) not null check (qty > 0),
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  updated_name text,
  constraint treatment_materials_treatment_id_fkey foreign key (treatment_id) references medipeople.stock_treatments (id),
  constraint treatment_materials_item_id_fkey foreign key (item_id) references medipeople.stock_items (id),
  constraint treatment_materials_pair_key unique (treatment_id, item_id)
);
create index treatment_materials_item_idx on medipeople.treatment_materials (item_id);
comment on table medipeople.treatment_materials is '시술 1건에 쓰는 재료와 수량. 진료 목록으로 뺄 때 건수를 곱한다. 뺀 재료는 지우지 않고 active를 끈다.';

alter table medipeople.stock_treatments enable row level security;
alter table medipeople.treatment_materials enable row level security;
revoke all on medipeople.stock_treatments, medipeople.treatment_materials from anon, authenticated;
grant select on medipeople.stock_treatments, medipeople.treatment_materials to authenticated;

create policy stock_treatments_read on medipeople.stock_treatments
  for select to authenticated
  using ((select medipeople_private.at_least('staff')));

create policy treatment_materials_read on medipeople.treatment_materials
  for select to authenticated
  using ((select medipeople_private.at_least('staff')));

create trigger stock_treatments_touch before update on medipeople.stock_treatments for each row execute function medipeople_private.touch();
create trigger treatment_materials_touch before update on medipeople.treatment_materials for each row execute function medipeople_private.touch();

-- ---------------------------------------------------------------------------
-- 안에서만 쓰는 함수
-- ---------------------------------------------------------------------------

-- 시술 하나의 재료를 p_lines로 바꾼다. p_lines에 없는 재료는 끄고, 있는 재료는 켜고 수량을 맞춘다.
--   p_lines: [{ item_id, qty }]. 같은 품목을 두 번 넣지 못하고, 수량은 0보다 크다. 쓰지 않는 품목은 넣지 못한다.
create or replace function medipeople_private.treatment_lines_set(p_treatment uuid, p_lines jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_item uuid;
  v_qty numeric;
  v_seen uuid[] := '{}';
  v_name text;
  v_active boolean;
begin
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    raise exception '재료를 확인해 주세요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_lines) > 100 then
    raise exception '시술 하나에 재료는 100개까지 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  for v_row in select * from jsonb_array_elements(p_lines) loop
    begin
      v_item := nullif(v_row ->> 'item_id', '')::uuid;
    exception when others then
      v_item := null;
    end;
    select i.name, i.active into v_name, v_active from medipeople.stock_items i where i.id = v_item;
    if not found then
      raise exception '재료의 품목을 골라 주세요.' using errcode = 'P0001';
    end if;
    if not v_active then
      raise exception '쓰지 않는 품목이에요(%).', v_name using errcode = 'P0001';
    end if;
    if v_item = any (v_seen) then
      raise exception '같은 품목을 두 번 넣었어요(%).', v_name using errcode = 'P0001';
    end if;
    v_seen := v_seen || v_item;
    v_qty := medipeople_private.stock_num(v_row, 'qty');
    if v_qty is null or v_qty <= 0 then
      raise exception '1건당 수량은 0보다 큰 숫자로 넣어 주세요(%).', v_name using errcode = 'P0001';
    end if;
    insert into medipeople.treatment_materials (treatment_id, item_id, qty, active, updated_by, updated_name)
      values (p_treatment, v_item, v_qty, true, (select auth.uid()), medipeople_private.my_name())
      on conflict (treatment_id, item_id) do update
        set qty = excluded.qty, active = true, updated_by = excluded.updated_by, updated_name = excluded.updated_name
        where medipeople.treatment_materials.qty is distinct from excluded.qty or not medipeople.treatment_materials.active;
  end loop;
  update medipeople.treatment_materials m
    set active = false, updated_by = (select auth.uid()), updated_name = medipeople_private.my_name()
    where m.treatment_id = p_treatment and m.active and not (m.item_id = any (v_seen));
end
$$;

-- 시술 이름을 확인해 넣거나 고친다. 같은 이름(띄어쓰기·대소문자 무시)이 다른 시술에 있으면 거절한다.
create or replace function medipeople_private.treatment_upsert(p_id uuid, p_name text, p_active boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if v_name = '' or length(v_name) > 60 then
    raise exception '시술 이름은 1자에서 60자까지 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  if medipeople_private.has_patient_info(v_name) then
    raise exception '전화번호나 주민등록번호 모양의 글자가 있어요.' using errcode = 'P0001';
  end if;
  if exists (select 1 from medipeople.stock_treatments t where t.name_key = medipeople_private.stock_name_key(v_name) and t.id is distinct from p_id) then
    raise exception '같은 이름의 시술이 이미 있어요(%). 띄어쓰기와 대소문자는 가리지 않아요.', v_name using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into medipeople.stock_treatments (name, active, updated_by, updated_name)
      values (v_name, coalesce(p_active, true), (select auth.uid()), medipeople_private.my_name())
      returning id into v_id;
    return v_id;
  end if;
  update medipeople.stock_treatments t
    set name = v_name, active = coalesce(p_active, t.active), updated_by = (select auth.uid()), updated_name = medipeople_private.my_name()
    where t.id = p_id
    returning id into v_id;
  if v_id is null then
    raise exception '시술을 찾지 못했어요.' using errcode = 'P0001';
  end if;
  return v_id;
end
$$;

revoke all on function medipeople_private.treatment_lines_set(uuid, jsonb), medipeople_private.treatment_upsert(uuid, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 화면이 부르는 함수
-- ---------------------------------------------------------------------------

-- 시술 하나를 넣거나 고친다(이름, 쓰는지, 1건에 쓰는 재료). 실장·팀장 이상만 한다.
create or replace function medipeople.stock_treatment_save(p_id uuid, p_name text, p_active boolean, p_lines jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not medipeople_private.at_least('manager') then
    raise exception '시술별 재료는 실장·팀장 이상만 넣고 고칠 수 있어요.' using errcode = '42501';
  end if;
  v_id := medipeople_private.treatment_upsert(p_id, p_name, p_active);
  perform medipeople_private.treatment_lines_set(v_id, coalesce(p_lines, '[]'::jsonb));
  return v_id;
end
$$;

-- 시술별 재료표 파일을 한꺼번에 넣는다. 실장·팀장 이상만 한다. 한 시술이라도 틀리면 하나도 넣지 않는다.
--   p_rows: [{ name, lines: [{ item_id, qty }] }]. 이름이 같은 시술(띄어쓰기·대소문자 무시)이 있으면 그 시술을 켜고 재료를 파일 내용으로 바꾼다.
--   돌려주는 값: 넣거나 고친 시술 수
create or replace function medipeople.stock_treatments_import(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_name text;
  v_id uuid;
  v_keys text[] := '{}';
  v_count integer := 0;
begin
  if not medipeople_private.at_least('manager') then
    raise exception '시술별 재료는 실장·팀장 이상만 넣을 수 있어요.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception '넣을 시술이 없어요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception '한 번에 시술 500개까지 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_name := btrim(coalesce(v_row ->> 'name', ''));
    if medipeople_private.stock_name_key(v_name) = any (v_keys) then
      raise exception '파일에 같은 시술이 두 번 있어요(%).', v_name using errcode = 'P0001';
    end if;
    v_keys := v_keys || medipeople_private.stock_name_key(v_name);
    if jsonb_typeof(v_row -> 'lines') is distinct from 'array' or jsonb_array_length(v_row -> 'lines') = 0 then
      raise exception '재료가 없는 시술이에요(%).', v_name using errcode = 'P0001';
    end if;
    select t.id into v_id from medipeople.stock_treatments t where t.name_key = medipeople_private.stock_name_key(v_name);
    if v_id is null then
      v_id := medipeople_private.treatment_upsert(null, v_name, true);
    else
      update medipeople.stock_treatments t set active = true, updated_by = (select auth.uid()), updated_name = medipeople_private.my_name()
        where t.id = v_id and not t.active;
    end if;
    perform medipeople_private.treatment_lines_set(v_id, v_row -> 'lines');
    v_id := null;
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;

-- 진료 목록으로 뺀 재료를 '시술 사용' 기록으로 넣는다. 재고를 적는 사람이 한다.
--   p_date: 진료일. 오늘보다 뒤면 거절한다. 실사를 확정한 날보다 앞 날짜면 거절한다.
--   p_rows: [{ item_id, qty }]. 품목마다 한 줄(시술별 재료 × 건수를 화면이 더한 값).
--   p_memo: 모든 줄에 같이 적는 메모(예: '진료 목록 (2027-01-15)').
--   p_again: 같은 날짜에 진료 목록으로 뺀 줄(취소하지 않은 것)이 이미 있으면, p_again이 true일 때만 넣는다.
--     화면이 '이미 뺀 날짜예요'라고 한 번 더 묻고, 사람이 넣겠다고 했을 때 true로 보낸다. 실수로 두 번 빼는 것을 막는다.
--   돌려주는 값: 넣은 줄 수
create or replace function medipeople.stock_usage_add(p_date date, p_rows jsonb, p_memo text default null, p_again boolean default false)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_memo text := nullif(btrim(coalesce(p_memo, '')), '');
  v_row jsonb;
  v_item uuid;
  v_qty numeric;
  v_name text;
  v_active boolean;
  v_lock date;
  v_seen uuid[] := '{}';
  v_count integer := 0;
begin
  if not medipeople_private.can_stock_write() then
    raise exception '재고 기록을 넣을 권한이 없어요.' using errcode = '42501';
  end if;
  if p_date is null then
    raise exception '진료일을 골라 주세요.' using errcode = 'P0001';
  end if;
  if p_date > v_today then
    raise exception '오늘보다 뒤의 날짜에는 기록을 넣을 수 없어요.' using errcode = 'P0001';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception '뺄 재료가 없어요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 500 then
    raise exception '한 번에 500줄까지 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  if medipeople_private.has_patient_info(v_memo) then
    raise exception '전화번호나 주민등록번호 모양의 글자가 있어요. 재고 기록에는 환자의 이름과 연락처를 적지 않아요.' using errcode = 'P0001';
  end if;
  -- 같은 날짜를 묻지 않고 두 번 빼지 않는다. 두 사람이 함께 눌러도 한 번만 들어가게 날짜로 잠근다.
  perform pg_advisory_xact_lock(hashtext('medipeople.stock_usage_add'), (p_date - date '2000-01-01'));
  if not coalesce(p_again, false)
    and exists (select 1 from medipeople.stock_tx t where t.tx_date = p_date and t.source = '진료 목록' and t.status = '정상') then
    raise exception '%의 진료 목록은 이미 뺐어요. 한 번 더 빼려면 다시 묻는 창에서 넣겠다고 골라 주세요. 잘못 뺐으면 [입고·출고 기록]에서 앞의 줄을 취소해 주세요.', to_char(p_date, 'YYYY-MM-DD') using errcode = 'P0001';
  end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    begin
      v_item := nullif(v_row ->> 'item_id', '')::uuid;
    exception when others then
      v_item := null;
    end;
    select i.name, i.active into v_name, v_active from medipeople.stock_items i where i.id = v_item;
    if not found then
      raise exception '품목을 찾지 못했어요.' using errcode = 'P0001';
    end if;
    if not v_active then
      raise exception '쓰지 않는 품목이에요(%). 품목 관리에서 다시 켜거나 시술별 재료에서 빼 주세요.', v_name using errcode = 'P0001';
    end if;
    if v_item = any (v_seen) then
      raise exception '같은 품목이 두 줄 있어요(%).', v_name using errcode = 'P0001';
    end if;
    v_seen := v_seen || v_item;
    v_qty := medipeople_private.stock_num(v_row, 'qty');
    if v_qty is null or v_qty <= 0 then
      raise exception '뺄 수량은 0보다 큰 숫자로 넣어 주세요(%).', v_name using errcode = 'P0001';
    end if;
    v_lock := medipeople_private.stock_locked_until(v_item);
    if v_lock is not null and p_date < v_lock then
      raise exception '%에 실사를 확정한 품목이에요(%). 그보다 앞 날짜의 기록은 넣을 수 없어요.', to_char(v_lock, 'YYYY-MM-DD'), v_name using errcode = '42501';
    end if;
    insert into medipeople.stock_tx (tx_date, item_id, kind, qty, memo, source, created_by, created_name)
      values (p_date, v_item, '시술 사용', v_qty, v_memo, '진료 목록', (select auth.uid()), medipeople_private.my_name());
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;

revoke all on function
  medipeople.stock_treatment_save(uuid, text, boolean, jsonb),
  medipeople.stock_treatments_import(jsonb),
  medipeople.stock_usage_add(date, jsonb, text, boolean)
  from public, anon;
grant execute on function
  medipeople.stock_treatment_save(uuid, text, boolean, jsonb),
  medipeople.stock_treatments_import(jsonb),
  medipeople.stock_usage_add(date, jsonb, text, boolean)
  to authenticated;

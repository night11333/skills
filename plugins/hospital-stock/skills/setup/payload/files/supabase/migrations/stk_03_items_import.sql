-- 재고관리 스킬 3: 품목 엑셀로 한꺼번에 넣기
-- 재고 대장 파일의 줄을 품목으로 넣고, '지금 있는 수량'은 오늘 날짜의 입고 한 줄로 넣는다(메모 '처음 재고').
-- 화면(src/domain/stockImport.ts의 checkItemRows)이 줄마다 먼저 확인하고, 여기서는 품목 넣기(stock_item_save)와 입고 넣기(stock_tx_add)를 그대로 부른다.
-- 한 줄이라도 틀리면 한 줄도 넣지 않는다. 실장·팀장 이상만 한다.

-- p_rows: [{ line, name, category, aliases, code, spec, unit, min_qty, target_qty, order_unit, vendor_name, location, controlled, base_cost, now_qty, expiry_date }]
-- 돌려주는 값: 넣은 품목 수
create or replace function medipeople.stock_items_import(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_row jsonb;
  v_line text;
  v_id uuid;
  v_qty numeric;
  v_count integer := 0;
begin
  if not medipeople_private.at_least('manager') then
    raise exception '품목은 실장·팀장 이상만 넣을 수 있어요.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception '넣을 줄이 없어요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception '한 번에 1,000줄까지 넣을 수 있어요.' using errcode = 'P0001';
  end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_line := coalesce(v_row ->> 'line', (v_count + 1)::text);
    begin
      v_id := medipeople.stock_item_save(null, v_row - 'line' - 'now_qty' - 'expiry_date' - 'active');
      v_qty := medipeople_private.stock_num(v_row, 'now_qty');
      if v_qty is not null and v_qty < 0 then
        raise exception '지금 있는 수량은 0 이상으로 넣어 주세요.' using errcode = 'P0001';
      end if;
      if coalesce(v_qty, 0) > 0 then
        perform medipeople.stock_tx_add(jsonb_build_array(jsonb_build_object(
          'tx_date', v_today, 'item_id', v_id, 'kind', '입고', 'qty', v_qty,
          'expiry_date', nullif(v_row ->> 'expiry_date', ''), 'memo', '처음 재고')));
      elsif nullif(v_row ->> 'expiry_date', '') is not null then
        raise exception '유효기간은 지금 있는 수량과 함께 적어 주세요.' using errcode = 'P0001';
      end if;
    exception when others then
      raise exception '%번째 줄: %', v_line, sqlerrm using errcode = sqlstate;
    end;
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;

revoke all on function medipeople.stock_items_import(jsonb) from public, anon;
grant execute on function medipeople.stock_items_import(jsonb) to authenticated;

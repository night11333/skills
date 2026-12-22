-- 근태관리 스킬: 직원 명부 엑셀 가져오기(완성본 ⑪ '실제 자료 가져오기'의 직원 명부만 뗀 것).
--   총괄실장 이상만 한다. 새 직원만 넣고, 한 줄이라도 틀리면 한 줄도 넣지 않는다.
--   넣은 뒤 고치는 일은 직원 명부 화면(employee_save)이 한다.
--   완성본과 다른 점: 가져오기 기록(data_log)은 남기지 않는다(그 표는 ⑪에서 만든다).

create or replace function medipeople_private.import_check(p_rows jsonb)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not medipeople_private.at_least('admin') then
    raise exception '실제 자료는 총괄실장 이상만 가져올 수 있어요.' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception '넣을 줄이 없어요.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception '한 번에 1,000줄까지 넣을 수 있어요. 파일을 나눠 주세요.' using errcode = 'P0001';
  end if;
end
$$;

-- 직원 명부. 새 직원만 넣는다. used_leave(이번 연차 기간에 이미 쓴 일수)가 있으면 기준 날짜(base_date, 없으면 오늘)의 '연차 조정' 한 줄로 뺀다.
--   p_rows: [{ line, name, emp_no, dept, position, job, hire_date, work_days[], work_start, work_end, break_min, used_leave, base_date }]
create or replace function medipeople.import_employees(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_row jsonb;
  v_id uuid;
  v_used numeric;
  v_count integer := 0;
  v_leave integer := 0;
begin
  perform medipeople_private.import_check(p_rows);
  for v_row in select * from jsonb_array_elements(p_rows) loop
    begin
      if exists (select 1 from medipeople.employees e where e.name = btrim(v_row ->> 'name') and e.hire_date = (v_row ->> 'hire_date')::date) then
        raise exception '이름과 입사일이 같은 직원이 이미 있어요.' using errcode = 'P0001';
      end if;
      if nullif(btrim(coalesce(v_row ->> 'dept', '')), '') is not null and exists (
        select 1 from medipeople.hospital_settings s where s.id = 1 and jsonb_typeof(s.data -> 'departments') = 'array' and not (s.data -> 'departments' ? btrim(v_row ->> 'dept'))) then
        raise exception '병원 설정에 없는 부서예요.' using errcode = 'P0001';
      end if;
      if nullif(btrim(coalesce(v_row ->> 'job', '')), '') is not null and exists (
        select 1 from medipeople.hospital_settings s where s.id = 1 and jsonb_typeof(s.data -> 'jobs') = 'array' and not (s.data -> 'jobs' ? btrim(v_row ->> 'job'))) then
        raise exception '병원 설정에 없는 직종이에요.' using errcode = 'P0001';
      end if;
      if nullif(v_row ->> 'base_date', '')::date > v_today then
        raise exception '기준 날짜는 오늘까지만 고를 수 있어요.' using errcode = 'P0001';
      end if;
      insert into medipeople.employees (name, emp_no, dept, position, job, hire_date, work_days, work_start, work_end, break_min)
        values (btrim(v_row ->> 'name'), nullif(btrim(coalesce(v_row ->> 'emp_no', '')), ''), nullif(btrim(coalesce(v_row ->> 'dept', '')), ''),
          nullif(btrim(coalesce(v_row ->> 'position', '')), ''), nullif(btrim(coalesce(v_row ->> 'job', '')), ''), (v_row ->> 'hire_date')::date,
          array(select jsonb_array_elements_text(v_row -> 'work_days')), nullif(v_row ->> 'work_start', '')::time, nullif(v_row ->> 'work_end', '')::time,
          coalesce((v_row ->> 'break_min')::integer, 60))
        returning id into v_id;
      v_used := nullif(v_row ->> 'used_leave', '')::numeric;
      if coalesce(v_used, 0) < 0 then
        raise exception '이미 쓴 연차는 0 이상으로 넣어 주세요.' using errcode = 'P0001';
      end if;
      if coalesce(v_used, 0) > 0 then
        perform medipeople.leave_grant_add(v_id, coalesce(nullif(v_row ->> 'base_date', '')::date, v_today), '연차 조정', -v_used, '운영을 시작하기 전에 이미 쓴 연차');
        v_leave := v_leave + 1;
      end if;
      v_count := v_count + 1;
    exception
      when unique_violation then
        raise exception '%번째 줄: 같은 사번의 직원이 이미 있어요. 한 줄도 넣지 않았어요.', v_row ->> 'line' using errcode = 'P0001';
      when raise_exception then
        raise exception '%번째 줄: % 한 줄도 넣지 않았어요.', v_row ->> 'line', sqlerrm using errcode = 'P0001';
      when others then
        raise exception '%번째 줄의 값을 확인해 주세요. 한 줄도 넣지 않았어요.', v_row ->> 'line' using errcode = 'P0001';
    end;
  end loop;
  return v_count;
end
$$;

revoke all on function medipeople_private.import_check(jsonb) from public, anon, authenticated;
revoke all on function medipeople.import_employees(jsonb) from public, anon;
grant execute on function medipeople.import_employees(jsonb) to authenticated;

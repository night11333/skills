-- ② 출퇴근에 더한 칸: 출퇴근을 찍지 않는 직원 (2026-12-08 사용자 요청)
-- 대표원장처럼 출퇴근을 찍지 않는 사람을 '오늘 출퇴근'과 결근 집계에서 뺀다.
-- 이 칸이 켜진 직원은 기록이 없는 날을 '미출근'이나 '결근(확인 전)'으로 보지 않는다. 찍은 날이 있으면 그 기록은 그대로 보인다.
-- 읽고 고치는 권한은 직원 표의 규칙을 그대로 따른다(고치기는 총괄실장 이상).

alter table medipeople.employees
  add column clock_exempt boolean not null default false;

comment on column medipeople.employees.clock_exempt is '출퇴근을 찍지 않는 직원. 켜면 기록이 없는 날을 미출근·결근으로 보지 않는다.';

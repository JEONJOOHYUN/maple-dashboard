-- 옛 표 5개에서 서버 전용 키(service_role)의 안 쓰는 권한을 뺍니다.
-- 왜: 013 부터 만든 표는 서버가 실제로 쓰는 동작만 권한을 줬는데, 그 전에 만든 표 5개에는 Supabase 기본값
--     (읽기 · 넣기 · 고치기 · 지우기 · 비우기(truncate) · 참조 · 트리거 전부)이 그대로 남아 있었습니다.
--     서버 전용 키는 서버에만 있지만, 표마다 권한 틀이 달라 어느 표가 무엇을 허용하는지 한눈에 안 보였습니다.
-- 무엇(표 → 남기는 권한, 그 권한을 쓰는 곳):
--   · nexon_accounts   읽기 · 넣기 · 고치기 · 지우기 — 키 등록 · 교체 · 삭제(app/me/actions.ts), 숙제 · 수익 조회
--   · item_dict        읽기 · 넣기 · 고치기 — 브라우저가 알려 준 아이템 저장(lib/enhance/dict-server.ts),
--                      관리자 반영(site_values_apply: 줄 잠금 for update 에 고치기 권한이 필요). 지우기는 코드에 없음
--   · rate_counters    읽기 · 넣기 · 고치기 — counter_hit(넣거나 있으면 더하고 값을 돌려줌). 지우기는 코드에 없음
--   · sunday_cron_runs 넣기 — Cron 실행 기록 한 줄(lib/sunday/store.ts logRun). 서버는 읽지 않음(기록은 대시보드에서 봄)
--   · sunday_weeks     읽기 · 넣기 · 고치기 — Cron 이 읽은 주 저장 · 검토 중인 줄 바꾸기(lib/sunday/store.ts)
-- 그대로 두는 것: 방문자 · 로그인 회원 권한(item_dict 와 nexon_accounts 의 칸 단위 읽기, sunday_weeks 읽기)과
--   RLS 정책, 탈퇴 때 같이 지워지는 규칙(cascade 는 표 권한과 상관없이 동작).
-- 필요한 권한을 한순간도 빼지 않도록 "전부 빼고 다시 주기" 대신 안 쓰는 것만 뺍니다. 여러 번 실행해도 안전합니다.

revoke truncate, references, trigger on public.nexon_accounts from service_role;
grant select, insert, update, delete on public.nexon_accounts to service_role;

revoke delete, truncate, references, trigger on public.item_dict from service_role;
grant select, insert, update on public.item_dict to service_role;

revoke delete, truncate, references, trigger on public.rate_counters from service_role;
grant select, insert, update on public.rate_counters to service_role;

revoke select, update, delete, truncate, references, trigger on public.sunday_cron_runs from service_role;
grant insert on public.sunday_cron_runs to service_role;

revoke delete, truncate, references, trigger on public.sunday_weeks from service_role;
grant select, insert, update on public.sunday_weeks to service_role;

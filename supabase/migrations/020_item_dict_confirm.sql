-- 공용 아이템 사전(item_dict): 방문자 한 명이 올린 줄은 두 번째 주소가 같은 레벨을 알려 주거나 관리자가 확인한 뒤에만
-- 다른 방문자에게 나갑니다.
-- 왜: 지금까지는 아무 방문자나 틀린 레벨을 먼저 올리면 그 값이 모두에게 쓰였습니다(먼저 들어온 레벨이 남는 규칙).
--     방문자 한 명이 일부러 틀린 값을 심을 수 있어, 서로 다른 두 주소가 같은 레벨을 알려 준 줄만 믿습니다.
-- 무엇(열 추가):
--   · first_by   처음 알려 준 방문자 주소의 짧은 표시(서버 비밀값을 섞은 해시 앞 32자리 — 횟수 제한 lib/rate-limit.ts 의 tag 와 같은 것,
--                비밀값 없이는 주소로 되돌릴 수 없음).
--                IP 원문은 넣지 않습니다. 관리자가 넣은 줄과 이 마이그레이션 전 줄은 '' 입니다.
--   · confirmed  두 번째 주소가 같은 레벨(그림이 다르지 않게)을 알려 준 줄. 서버 코드(lib/enhance/dict-server.ts)가
--                조건을 건 한 번의 update 로 바꿔, 보고가 동시에 와도 안전합니다. 다른 레벨은 덮어쓰지 않습니다.
--   관리자의 "확인함"(checked_at)도 확인으로 칩니다 — 확인 전 줄은 관리자 화면의 "확인 전" 보기에 나옵니다.
-- 이미 있는 줄은 확인된 것으로 둡니다(아래 update, 이 파일에서만): 그동안 모두가 써 왔고, 관리자가 사전을 훑어
--   가짜 줄을 지우고 틀린 줄을 바로잡았습니다(2026-11-25). 새 규칙은 앞으로 들어오는 줄부터입니다.
-- 읽기 정책: 방문자 키(anon · authenticated)로는 막지 않았고 확인된(또는 관리자가 확인한) 줄만 읽힙니다.
--   방문자 키의 칸 권한은 015 그대로(name · level · icon · part · spare_eok) — first_by · confirmed 는 보이지 않습니다.
-- 권한: 서버 전용 키(service_role)는 019 의 표 단위 읽기 · 넣기 · 고치기가 새 열에도 그대로 닿아 더 줄 것이 없습니다.
--   site_values_apply() 는 새 열을 건드리지 않습니다(관리자가 넣은 줄은 기본값 '' · false, checked_at 이 있어 나감).
-- 색인: Supabase 점검이 알려 준, 색인 없는 외래 키 4개(관리자 · 회원이 탈퇴할 때 지우는 쪽에서 찾는 칸).
-- 여러 번 실행해도 안전합니다.

alter table public.item_dict
  add column if not exists first_by text not null default '' check (char_length(first_by) <= 64),
  add column if not exists confirmed boolean not null default false;

-- 이 마이그레이션 전부터 있던 줄은 확인된 것으로(위 설명). first_by = '' 조건: 나중에 이 파일을 다시 실행해도
-- 새 서버 코드가 넣은 확인 전 줄(first_by 가 있음)은 여기서 확인되지 않습니다.
update public.item_dict
set confirmed = true
where confirmed = false
  and first_by = '';

drop policy if exists "Anyone can read the item dictionary" on public.item_dict;
create policy "Anyone can read the item dictionary" on public.item_dict
  for select to anon, authenticated using (not blocked and (confirmed or checked_at is not null));

create index if not exists item_dict_checked_by_idx on public.item_dict (checked_by);
create index if not exists site_admins_added_by_idx on public.site_admins (added_by);
create index if not exists site_value_changes_by_idx on public.site_value_changes ("by");
create index if not exists site_values_updated_by_idx on public.site_values (updated_by);

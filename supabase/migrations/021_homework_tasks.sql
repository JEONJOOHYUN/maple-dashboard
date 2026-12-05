-- 숙제 직접 고르기(homework_settings.tasks): 회원이 게임 스케줄러 등록과 다르게 고른 숙제를 계정에 둡니다.
-- 왜: 숙제 현황은 게임 스케줄러에 등록한 숙제만 보여 줬습니다. 등록하지 않은 숙제도 세고 싶거나, 등록했지만
--     세고 싶지 않은 숙제가 있어서 사이트에서 직접 고르게 합니다. 게임 스케줄러는 바꾸지 않습니다.
-- 무엇: 한 칸(jsonb 객체). 키 = 캐릭터 id(ocid) 또는 "a:" + 넥슨 계정 식별값(nexon_accounts.ouid_hash —
--       계정 숙제(몬스터파크 · 에픽 던전 등)는 계정 단위라서). 값 = 그 캐릭터(계정)에서 게임과 다르게 고른 것만:
--       { "daily|<숙제 이름>": true/false, "bossWeekly|<보스 이름>": "hard" 또는 "" … } (lib/homework/picks.ts).
--       게임과 같아진 것은 지웁니다 → 손대지 않은 숙제는 게임에서 등록을 바꾸면 그대로 따라갑니다.
-- 크기: 회원 한 줄이 64KB 를 넘지 않게(캐릭터 36명 + 계정 몇 개를 다 바꿔도 20KB 안쪽). 키 · 값 모양은 서버가
--       저장 전에 검사합니다(숙제 목록에 있는 이름 · 난이도만).
-- 누가 쓰나: 서버(app/homework/actions.ts → lib/homework/server.ts)만, 회원 id 를 조건으로. 권한은 018 그대로
--           (서버 전용 키에 select · insert · update — 표 단위 권한이라 새 칸에도 적용됩니다).
-- 여러 번 실행해도 안전합니다.

alter table public.homework_settings add column if not exists tasks jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'homework_settings_tasks_shape') then
    alter table public.homework_settings add constraint homework_settings_tasks_shape check (
      jsonb_typeof(tasks) = 'object'
      and octet_length(tasks::text) <= 65536
      and not jsonb_path_exists(tasks, 'strict $.* ? (@.type() != "object")')
    );
  end if;
end $$;

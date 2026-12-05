// Every homework row the picker lists, in the order of the in-game scheduler's edit windows (DAILY / WEEKLY / BOSS
// CONTENTS EDIT, read off the game on 2026-12-06), with who shares it and the level it opens at. NEXON's answer has
// none of the three (its boss `list_order_no` is not the game's order), so they live here: a row the answer has and
// this list does not is still listed, after these. Names are NEXON's `content_name`; levels from the same screens.
import type { BossCycle, ContentList } from "./picks.ts";

/** Who one clear counts for: the world, the whole NEXON account, or the character alone. */
export type Scope = "world" | "account" | "character";
export type CatalogRow = { name: string; scope: Scope; level: number };
export type CatalogBoss = { name: string; level: number; diffs: string[] };
export type ContentSection = { title: string; rows: CatalogRow[] };
export type BossSection = { cycle: BossCycle; title: string; rows: CatalogBoss[] };

const rows = (scope: Scope, list: [string, number][], prefix = ""): CatalogRow[] => list.map(([name, level]) => ({ name: prefix + name, scope, level }));
const bosses = (list: [string, number, string][]): CatalogBoss[] => list.map(([name, level, diffs]) => ({ name, level, diffs: diffs.split(" ") }));

export const CONTENT_SECTIONS: Record<ContentList, ContentSection[]> = {
  daily: [
    { title: "컨텐츠", rows: rows("world", [["몬스터파크", 105]]) },
    {
      title: "일일 퀘스트",
      rows: rows(
        "character",
        [
          ["소멸의 여로 조사", 200],
          ["츄츄 아일랜드 최고의 요리", 210],
          ["레헬른의 평온한 밤", 220],
          ["아르카나의 평온한 바람", 225],
          ["모라스의 안정을 위해", 230],
          ["에스페라 연구 명령", 235],
          ["문브릿지 조사", 245],
          ["고통의 미궁 조사", 250],
          ["리멘 조사", 255],
          ["세르니움 조사", 260],
          ["호텔 아르크스 주변 청소", 265],
          ["오디움 일대 탐사", 270],
          ["도원경 오염 정화", 275],
          ["아르테리아 잔당 처치", 280],
          ["카르시온 복구 지원", 285],
          ["탈라하트 고대신의 힘 조사", 290],
          ["기어드락 크로노스의 잔재 수집", 295],
        ],
        "[일일 퀘스트] "
      ),
    },
  ],
  weekly: [
    {
      title: "컨텐츠",
      rows: [
        ...rows("account", [
          ["에픽 던전 : 하이마운틴", 260],
          ["에픽 던전 : 앵글러 컴퍼니", 270],
          ["에픽 던전 : 악몽선경", 280],
          ["에픽 던전 : 아우룸 레기스", 290],
        ]),
        ...rows("character", [
          ["에르다 스펙트럼", 200],
          ["배고픈 무토", 210],
          ["미드나잇 체이서", 220],
          ["스피릿 세이비어", 225],
          ["엔하임 디펜스", 230],
          ["프로텍트 에스페라", 235],
          ["무릉도장", 105],
          ["[길드] 주간 미션 포인트", 101],
          ["[길드] 지하 수로", 101],
          ["[길드] 플래그 레이스", 101],
        ]),
      ],
    },
    {
      title: "주간 퀘스트",
      rows: [
        ...rows(
          "character",
          [
            ["성실한 조사에 대한 보답", 200],
            ["크리티아스 주간 임무", 160],
            ["타락한 세계수 주간 임무", 190],
            ["타락한 세계수 정화에 대한 보답", 190],
            ["헤이븐 주간 임무", 190],
            ["꾸준한 의뢰에 대한 보답", 190],
          ],
          "[주간 퀘스트] "
        ),
        ...rows("world", [
          ["[메이플 유니온] 주간 드래곤 퇴치", 60],
          ["[메이플 유니온] PC방 주간 드래곤 퇴치", 60],
          ["[몬스터파크] 익스트림 몬스터파커에 도전해보겠나?", 260],
        ]),
      ],
    },
  ],
};

export const BOSS_SECTIONS: BossSection[] = [
  {
    cycle: "bossDaily",
    title: "일간",
    rows: bosses([
      ["자쿰", 50, "easy normal"],
      ["매그너스", 115, "easy normal"],
      ["힐라", 85, "normal hard"],
      ["카웅", 180, "normal"],
      ["파풀라투스", 115, "easy normal"],
      ["피에르", 125, "normal"],
      ["반반", 125, "normal"],
      ["블러디퀸", 125, "normal"],
      ["벨룸", 125, "normal"],
      ["반 레온", 125, "easy normal hard"],
      ["혼테일", 130, "easy normal chaos"],
      ["아카이럼", 140, "easy normal"],
      ["핑크빈", 140, "normal chaos"],
      ["시그너스", 165, "normal"],
    ]),
  },
  {
    cycle: "bossWeekly",
    title: "주간",
    rows: bosses([
      ["자쿰", 90, "chaos"],
      ["매그너스", 175, "hard"],
      ["파풀라투스", 190, "chaos"],
      ["피에르", 180, "chaos"],
      ["반반", 180, "chaos"],
      ["블러디퀸", 180, "chaos"],
      ["벨룸", 180, "chaos"],
      ["스우", 190, "normal hard extreme"],
      ["데미안", 190, "normal hard"],
      ["가디언 엔젤 슬라임", 210, "normal chaos"],
      ["루시드", 220, "easy normal hard"],
      ["윌", 235, "easy normal hard"],
      ["더스크", 245, "normal chaos"],
      ["진 힐라", 250, "normal hard"],
      ["듄켈", 255, "normal hard"],
      ["선택받은 세렌", 260, "normal hard extreme"],
      ["감시자 칼로스", 265, "easy normal chaos extreme"],
      ["최초의 대적자", 270, "easy normal hard extreme"],
      ["카링", 275, "easy normal hard extreme"],
      ["찬란한 흉성", 280, "normal hard"],
      ["벨로나", 280, "easy normal hard"],
      ["림보", 285, "normal hard extreme"],
      ["발드릭스", 290, "normal hard extreme"],
      ["유피테르", 295, "normal hard"],
    ]),
  },
  { cycle: "bossMonthly", title: "월간", rows: bosses([["검은 마법사", 255, "hard extreme"]]) },
];

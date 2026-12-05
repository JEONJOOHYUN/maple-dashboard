import Image from "next/image";
import bossArt from "@/public/home/boss-art.webp";
import { Badge } from "@/components/ui/badge";
import { MyWeekLines } from "./my-week-lines";
import { Lines, amount, homeworkLines } from "./my-week-rows";
import { WeekTabs } from "./week-tabs";

/** What a visitor who is not signed in sees: made-up numbers, and the badge says so. A member sees their own (MyWeekLines). */
const SAMPLE_HOMEWORK = homeworkLines({ today: 0, week: 5, bosses: 12, behind: false });
const SAMPLE_MONEY = [
  { label: "사냥 수익", value: amount("+12.7", "억") },
  { label: "보스 수익", value: amount("+134", "억") },
];

/**
 * "이번 주 내 메이플" on the home page (user, 2026-11-22: the feel of the first design — the newest boss's picture
 * behind the week's numbers). The picture takes the right four fifths of the tile and fades out to the left, where
 * the lines are; the tile is dark in both themes, since the picture is.
 * The picture is cut from a capture of the in-game boss window: C:/dev/_work/maple/boss-art/crop.mjs makes
 * public/home/boss-art.webp, and a new boss only replaces that file and the name below.
 */
const BOSS_NAME = "벨로나";

export function MyWeek() {
  return (
    <section
      aria-label="이번 주 내 메이플"
      className="dark relative flex min-h-[248px] min-w-0 flex-[5_1_320px] flex-col justify-between gap-4 overflow-hidden rounded-[1rem] border border-transparent bg-[oklch(0.2_0.03_25)] p-4 text-foreground shadow-tile sm:p-6"
    >
      <Image
        src={bossArt}
        alt={`최신 보스 ${BOSS_NAME}`}
        sizes="(min-width: 1024px) 480px, 100vw"
        className="absolute inset-y-0 right-0 h-full w-[80%] [mask-image:linear-gradient(90deg,transparent,#000_38%)] object-cover object-[60%_18%]"
      />
      <div aria-hidden="true" className="absolute inset-0 bg-linear-to-r from-[oklch(0.17_0.03_25_/_0.94)] via-[oklch(0.17_0.03_25_/_0.72)] via-45% to-transparent to-80%" />
      <div className="relative flex min-h-7 items-center gap-2">
        <h2 className="text-[15px] font-bold whitespace-nowrap">이번 주 내 메이플</h2>
        <Badge variant="secondary" className="when-guest h-[18px] bg-black/45 px-[7px] text-[10px] font-medium whitespace-nowrap text-muted-foreground">
          예시 숫자
        </Badge>
      </div>
      <div className="when-member relative">
        <MyWeekLines />
      </div>
      {/* Made-up numbers: the tabs work, the lines are marked as an example by the badge above. */}
      <div className="when-guest relative">
        <WeekTabs homework={<Lines lines={SAMPLE_HOMEWORK} />} money={<Lines lines={SAMPLE_MONEY} />} />
      </div>
      <p className="when-guest relative text-xs text-muted-foreground">로그인하면 내 숫자로 바뀜</p>
      <p className="when-member relative text-xs text-muted-foreground">이번 주 · 목 ~ 수</p>
    </section>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Board } from "@/components/income/board";
import { Message } from "@/components/message";
import { PageHeader } from "@/components/page-header";
import { getMember } from "@/lib/auth/server";
import { memberIncome } from "@/lib/income/server";

export const metadata: Metadata = { title: "내 수익" };

/**
 * A member's hunting records and boss money by day. Only the database is read here; NEXON is asked for the boss
 * clears after the page is open (components/income/board.tsx), so the page never waits for it.
 */
export default async function IncomePage() {
  const member = await getMember();
  if (!member) redirect("/login?next=/income");
  const data = await memberIncome(member.id);
  if (!data)
    return (
      <div className="flex flex-col gap-2">
        <PageHeader title="내 수익" />
        <Message title="기록을 못 불러옴" sub="잠시 뒤 새로 고침" />
      </div>
    );
  return <Board data={data} />;
}

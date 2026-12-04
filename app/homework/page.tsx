import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Board } from "@/components/homework/board";
import { SettlePick } from "@/components/homework/settle-pick";
import { getMember } from "@/lib/auth/server";
import { PICK_COOKIE } from "@/lib/homework/pick";
import { memberBoard } from "@/lib/homework/server";

export const metadata: Metadata = { title: "숙제 현황" };

/**
 * NEXON is asked for each character on show, a few a second: ./loading.tsx shows meanwhile. That is the only
 * boundary on purpose: React keeps a fallback up for 300ms once it is shown, so a second one inside the page made
 * an answer that was already here (it is kept for five minutes) wait that long again.
 */
export default async function HomeworkPage() {
  const member = await getMember();
  if (!member) redirect("/login?next=/homework");
  const [data, store] = await Promise.all([memberBoard(member.id), cookies()]);
  return (
    <>
      <Board data={data} />
      {data && (!data.settled || store.has(PICK_COOKIE)) && <SettlePick />}
    </>
  );
}
